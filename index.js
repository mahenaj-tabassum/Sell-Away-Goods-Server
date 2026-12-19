import "dotenv/config";
import mongoose from "mongoose";
import "./src/modules/models.js";
import app from "./src/app.js";
import { connectDB } from "./src/config/db.js";
import { validateEnv } from "./src/config/env.js";

try {
  validateEnv();
} catch {
  process.exit(1);
}

const env = process.env;
const PORT = env.PORT || 5000;
let server;

const startServer = async () => {
  await connectDB(env.MONGODB_URI, {
    dbName: env.DATABASE_NAME,
    waitForIndexes: true,
  });
  server = app.listen(PORT, () => {
    console.log(
      `🚀 Server running in ${env.NODE_ENV || "unset"} mode on port ${PORT}`,
    );
  });
  // Slow or stalled clients cannot hold connections open forever
  server.headersTimeout = 30_000;
  server.requestTimeout = 60_000;
};

const shutdown = (signal) => {
  console.log(`\n${signal} received: shutting down`);
  if (!server) process.exit(1);
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close(async () => {
    await mongoose.connection.close().catch(() => {});
    process.exit(0);
  });
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("unhandledRejection", (reason) => {
  console.error("❌ Unhandled promise rejection:", reason);
});
process.on("uncaughtException", (error) => {
  console.error("❌ Uncaught exception:", error);
  shutdown("uncaughtException");
});

startServer().catch((error) => {
  console.error("❌ Failed to start server:", error.message);
  process.exit(1);
});
