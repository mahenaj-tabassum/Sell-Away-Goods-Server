import mongoose from "mongoose";

let listenersAttached = false;
let connecting;

const attachListeners = () => {
  if (listenersAttached) return;

  listenersAttached = true;

  mongoose.connection.on("connected", () => {
    console.log("✅ MongoDB connected");
  });

  mongoose.connection.on("error", (err) => {
    console.error("❌ MongoDB error:", err.message);
  });

  mongoose.connection.on("disconnected", () => {
    console.warn("⚠️ MongoDB disconnected");
  });
};

/**
 * Establish MongoDB connection.
 * Safe to call multiple times in serverless environments.
 *
 * Index creation is intentionally NOT performed here.
 * Run the index migration before deploying application traffic.
 */
export const connectDB = async (uri, { dbName } = {}) => {
  if (!uri) {
    throw new Error("MONGODB_URI is required");
  }

  attachListeners();

  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (!connecting) {
    connecting = mongoose
      .connect(uri, {
        serverSelectionTimeoutMS: 10000,
        maxPoolSize: 10,
        ...(dbName?.trim() && {
          dbName: dbName.trim(),
        }),
      })
      .then(() => {
        console.log("✅ MongoDB connection established");
        return mongoose.connection;
      })
      .catch((err) => {
        connecting = undefined;
        throw err;
      });
  }

  return connecting;
};

/**
 * Explicitly create indexes declared in all registered Mongoose models.
 *
 * Model.createIndexes() does not drop existing indexes.
 * Any failure rejects the Promise and fails the migration.
 */
export const ensureIndexes = async () => {
  if (mongoose.connection.readyState !== 1) {
    throw new Error("MongoDB must be connected before creating indexes");
  }

  const modelNames = mongoose.modelNames();

  if (!modelNames.length) {
    throw new Error(
      "No Mongoose models registered. Import models before running migration.",
    );
  }

  console.log(`🔧 Creating indexes for ${modelNames.length} models...`);

  const results = await Promise.all(
    modelNames.map(async (name) => {
      const model = mongoose.model(name);

      console.log(`⏳ Creating indexes: ${name}`);

      await model.createIndexes();

      console.log(`✅ Indexes ready: ${name}`);

      return name;
    }),
  );

  console.log(
    `✅ All indexes created successfully for ${results.length} models`,
  );

  return results;
};
