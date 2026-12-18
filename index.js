import "dotenv/config";
import "./src/modules/models.js";
import app from "./src/app.js";
import { connectDB } from "./src/config/db.js";

// Fail fast if required environment variables are missing
const REQUIRED_ENV = ["MONGODB_URI", "CLIENT_URL", "BETTER_AUTH_URL"];
const missing = REQUIRED_ENV.filter((key) => !process.env[key]);

if (missing.length > 0) {
  console.error(
    `❌ Missing required environment variables: ${missing.join(", ")}`,
  );
  process.exit(1);
}

const PORT = process.env.PORT || 5000;
let server;

const startServer = async () => {
  await connectDB(process.env.MONGODB_URI);
  server = app.listen(PORT, () => {
    console.log(
      `🚀 Server running in ${process.env.NODE_ENV || "development"} mode on port ${PORT}`,
    );
  });
};

startServer().catch((error) => {
  console.error("❌ Failed to start server:", error.message);
  process.exit(1);
});
