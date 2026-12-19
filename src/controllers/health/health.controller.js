import mongoose from "mongoose";
import sendResponse from "../../utils/sendResponse.js";

const DB_STATES = ["disconnected", "connected", "connecting", "disconnecting"];

export const getHealth = (req, res) => {
  const dbState = DB_STATES[mongoose.connection.readyState] || "unknown";
  const isHealthy = mongoose.connection.readyState === 1;

  return sendResponse(res, {
    statusCode: isHealthy ? 200 : 503,
    message: isHealthy ? "Service is healthy" : "Service is degraded",
    data: {
      status: isHealthy ? "ok" : "degraded",
      database: dbState,
      timestamp: new Date().toISOString(),
      // Internals only in development
      ...(process.env.NODE_ENV === "development" && {
        uptime: `${Math.floor(process.uptime())}s`,
        environment: process.env.NODE_ENV,
      }),
    },
  });
};
