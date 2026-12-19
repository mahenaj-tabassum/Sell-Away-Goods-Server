import "dotenv/config";
import "../src/modules/models.js";

import app from "../src/app.js";

import { connectDB } from "../src/config/db.js";
import { validateEnv } from "../src/config/env.js";

let ready;

const init = () => {
  if (!ready) {
    ready = (async () => {
      validateEnv();

      await connectDB(process.env.MONGODB_URI, {
        dbName: process.env.DATABASE_NAME,
      });
    })().catch((err) => {
      ready = undefined;
      throw err;
    });
  }

  return ready;
};

export default async function handler(req, res) {
  try {
    await init();
  } catch (err) {
    console.error("❌ Server initialization failed:", err.message);

    return res.status(500).json({
      success: false,
      message: "Server is not configured correctly",
    });
  }

  return app(req, res);
}
