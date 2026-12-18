import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";

import routes from "./routes/index.js";
import { apiLimiter } from "./middleware/rateLimiter.js";
import notFound from "./middleware/notFound.js";
import errorHandler from "./middleware/errorHandler.js";
import ApiError from "./utils/ApiError.js";

const app = express();

// Needed behind proxies (Vercel, Render, Railway) so rate limiting sees the real IP
app.set("trust proxy", 1);

// Security headers
app.use(helmet());

// CORS: allow only the configured frontend origin(s)
const allowedOrigins = (process.env.CLIENT_URL || "")
  .split(",")
  .map((origin) => origin.trim().replace(/\/$/, ""))
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow non-browser tools (Postman, curl, server-to-server) with no Origin header
      if (!origin || allowedOrigins.includes(origin))
        return callback(null, true);
      return callback(
        new ApiError(403, `CORS blocked: ${origin} is not allowed`),
      );
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

// NOTE (Phase: Payments): the Stripe webhook route must be mounted here with
// express.raw({ type: 'application/json' }) BEFORE express.json() below.

// Body parsing
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

// Request logging
if (process.env.NODE_ENV !== "test") {
  app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));
}

// Rate limiting for all API routes
app.use("/api", apiLimiter);

// Root route
app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Sell Away Goods API is running",
    version: "v1",
  });
});

// API routes
app.use("/api/v1", routes);

// 404 + centralized error handling (must be last)
app.use(notFound);
app.use(errorHandler);

export default app;
