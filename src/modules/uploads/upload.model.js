import mongoose from "mongoose";

const { Schema } = mongoose;

// One record per image sent to the image host (kept for audit and cleanup)
const uploadSchema = new Schema(
  {
    // null = uploaded during registration, before the account existed
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    purpose: { type: String, enum: ["listing", "profile"], required: true },
    provider: { type: String, default: "imgbb" },
    providerId: { type: String },
    url: { type: String, required: true },
    thumbUrl: { type: String },
    deleteUrl: { type: String }, // never sent to clients
    mimeType: { type: String, required: true },
    size: { type: Number, required: true, min: 0 },
    width: { type: Number },
    height: { type: Number },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "uploads" },
);

uploadSchema.index({ userId: 1, createdAt: -1 });
uploadSchema.index({ url: 1 });

export default mongoose.model("Upload", uploadSchema);
