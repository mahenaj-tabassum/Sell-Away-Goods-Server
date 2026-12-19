import mongoose from "mongoose";

const { Schema } = mongoose;

const listingSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, required: true, trim: true },
    images: {
      type: [String],
      validate: {
        validator: (arr) => arr.length >= 1 && arr.length <= 8,
        message: "A listing needs between 1 and 8 images",
      },
    },
    price: { type: Number, required: true, min: 0 },
    categoryId: {
      type: Schema.Types.ObjectId,
      ref: "Category",
      required: true,
    },
    condition: {
      type: String,
      enum: ["new", "like-new", "used", "refurbished"],
      required: true,
    },
    location: { type: String, required: true, trim: true },
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    // approved = visible on the public marketplace
    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "sold", "active"],
      default: "pending",
    },
    isFeatured: { type: Boolean, default: false },
    views: { type: Number, default: 0, min: 0 },
    // Soft delete: keeps history safe when a listing already has orders
    isDeleted: { type: Boolean, default: false },

    // Moderation
    rejectionReason: { type: String, trim: true, maxlength: 500 },
    removalReason: { type: String, trim: true, maxlength: 500 },
    removedByAdmin: { type: Boolean, default: false },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
    reviewedAt: { type: Date },
    // false = admin has decided but the seller has not seen it yet
    decisionSeen: { type: Boolean, default: true },
  },
  { timestamps: true, collection: "listings" },
);

// Search by title and description
listingSchema.index(
  { title: "text", description: "text" },
  { weights: { title: 5, description: 1 } },
);

// Public marketplace queries: filter + sort
listingSchema.index({ status: 1, isDeleted: 1, categoryId: 1, price: 1 });
listingSchema.index({ status: 1, isDeleted: 1, createdAt: -1 });
listingSchema.index({ status: 1, isDeleted: 1, views: -1 });
listingSchema.index({ status: 1, condition: 1 });
listingSchema.index({ status: 1, location: 1 });
listingSchema.index({ isFeatured: 1, status: 1 });

// Seller dashboard
listingSchema.index({ sellerId: 1, status: 1, createdAt: -1 });

export default mongoose.model("Listing", listingSchema);
