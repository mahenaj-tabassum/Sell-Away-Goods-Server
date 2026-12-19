import mongoose from "mongoose";

const { Schema } = mongoose;

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    emailVerified: { type: Boolean, default: false }, // managed by Better Auth
    profileImage: { type: String, default: null },
    phone: { type: String, trim: true },
    address: { type: String, trim: true },
    role: {
      type: String,
      enum: ["admin", "user", "seller"],
      default: "user",
    },
    // Only relevant when role = seller
    sellerStatus: {
      type: String,
      enum: ["pending", "approved", "rejected"],
    },
    businessName: { type: String, trim: true },
    businessDescription: { type: String, trim: true },
    isBanned: { type: Boolean, default: false },
    wishlist: [{ type: Schema.Types.ObjectId, ref: "Listing" }],
  },
  { timestamps: true, collection: "users" },
);

// Admin filters (sellers by status, users by role)
userSchema.index({ role: 1, sellerStatus: 1 });
userSchema.index({ name: 1 });
userSchema.index({ createdAt: -1 });
// buildPublicFilter() looks up banned users on every public listing request
userSchema.index({ isBanned: 1 });

export default mongoose.model("User", userSchema);
