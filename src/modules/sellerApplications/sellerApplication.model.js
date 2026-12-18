import mongoose from "mongoose";

const { Schema } = mongoose;

const sellerApplicationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    businessName: { type: String, required: true, trim: true },
    businessDescription: { type: String, required: true, trim: true },
    nidOrDocument: { type: String, required: true }, // uploaded document URL
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
    },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
    reviewedAt: { type: Date },
    rejectionReason: { type: String, trim: true, maxlength: 500 },
    // false = admin has decided but the applicant has not seen it yet
    decisionSeen: { type: Boolean, default: true },
  },
  { timestamps: true, collection: "sellerApplications" },
);

sellerApplicationSchema.index({ userId: 1, createdAt: -1 });
sellerApplicationSchema.index({ status: 1, createdAt: -1 });

// A user can only have ONE pending application at a time
sellerApplicationSchema.index(
  { userId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "pending" },
    name: "unique_pending_application_per_user",
  },
);

export default mongoose.model("SellerApplication", sellerApplicationSchema);
