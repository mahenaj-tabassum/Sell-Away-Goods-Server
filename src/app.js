import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";

import routes from "./routes/index.js";
import { apiLimiter } from "./middleware/rateLimiter.js";
import { sanitizeInput } from "./middleware/sanitizeInput.js";
import notFound from "./middleware/notFound.js";
import errorHandler from "./middleware/errorHandler.js";
import ApiError from "./utils/ApiError.js";
import { handleWebhook } from "./controllers/payments/payment.webhook.controller.js";

const app = express();

app.disable("x-powered-by");
// Needed behind a proxy (Render, Railway, Vercel) so rate limiting sees the real IP
app.set("trust proxy", 1);

// Security headers
app.use(helmet());

// CORS: only the configured frontend origin(s)
const allowedOrigins = (process.env.CLIENT_URL || "")
  .split(",")
  .map((origin) => origin.trim().replace(/\/$/, ""))
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // No Origin header = Postman, curl, Stripe server-to-server
      if (!origin || allowedOrigins.includes(origin))
        return callback(null, true);
      return callback(
        new ApiError(403, `CORS blocked: ${origin} is not allowed`),
      );
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 600,
  }),
);

// Request logging
if (process.env.NODE_ENV !== "test") {
  app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));
}

// Stripe webhook needs the raw body to verify the signature
app.post(
  "/api/v1/payments/webhook",
  express.raw({ type: "application/json" }),
  handleWebhook,
);

// Rate limit BEFORE parsing bodies, so floods are cheap to reject
app.use("/api", apiLimiter);

// Images are uploaded as multipart files and stored as URLs, so JSON stays small
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: false, limit: "10kb" }));

// API responses can contain private data: never cache them
app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

app.use("/api", sanitizeInput);

app.get("/", (req, res) => {
  res.json({ success: true, message: "Sell Away Goods API is running" });
});

app.use("/api/v1", routes);

// 404 + centralized error handling (must be last)
app.use(notFound);
app.use(errorHandler);

export default app;
