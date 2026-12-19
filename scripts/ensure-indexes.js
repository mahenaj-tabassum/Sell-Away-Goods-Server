import "dotenv/config";

import mongoose from "mongoose";

// Register all Mongoose models before creating indexes.
import "../src/modules/models.js";

import { connectDB, ensureIndexes } from "../src/config/db.js";

const run = async () => {
  try {
    if (!process.env.MONGODB_URI) {
      throw new Error("MONGODB_URI is missing");
    }

    await connectDB(process.env.MONGODB_URI, {
      dbName: process.env.DATABASE_NAME,
    });

    await ensureIndexes();

    console.log("🎉 Database index migration completed");
  } catch (error) {
    console.error("❌ Database index migration failed:", error.message);

    process.exitCode = 1;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
};

run();
