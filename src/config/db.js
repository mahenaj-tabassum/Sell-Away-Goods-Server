import mongoose from "mongoose";

export const connectDB = async (uri) => {
  mongoose.connection.on("connected", () =>
    console.log("✅ MongoDB connected"),
  );
  mongoose.connection.on("error", (err) => {
    console.error("❌ MongoDB error:", err.message);
  });
  mongoose.connection.on("disconnected", () => {
    console.warn("⚠️  MongoDB disconnected");
  });

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
  });

  // Build all indexes before the server starts accepting requests
  await Promise.all(
    mongoose.modelNames().map((name) => mongoose.model(name).init()),
  );
  console.log("✅ Database indexes ready");
};
