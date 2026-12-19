import mongoose from "mongoose";

const { Schema } = mongoose;

// Private files (NID / business documents). Never served publicly.
const documentSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    originalName: { type: String, trim: true, maxlength: 120 },
    mimeType: {
      type: String,
      required: true,
      enum: ["image/webp", "application/pdf"],
    },
    size: { type: Number, required: true, min: 0 },
    // Excluded from normal queries, so lists never load the file bytes
    data: { type: Buffer, required: true, select: false },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: "documents",
  },
);

documentSchema.index({ userId: 1, createdAt: -1 });

export default mongoose.model("Document", documentSchema);
