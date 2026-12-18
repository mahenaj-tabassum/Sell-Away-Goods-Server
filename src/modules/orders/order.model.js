import mongoose from "mongoose";

const { Schema } = mongoose;

const orderSchema = new Schema(
  {
    buyerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    listingId: { type: Schema.Types.ObjectId, ref: "Listing", required: true },
    amount: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: [
        "pending",
        "confirmed",
        "shipped",
        "delivered",
        "cancelled",
        "refunded",
      ],
      default: "pending",
    },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "paid", "failed", "refunded"],
      default: "unpaid",
    },
    shippingAddress: {
      fullName: { type: String, required: true, trim: true },
      phone: { type: String, required: true, trim: true },
      address: { type: String, required: true, trim: true },
      city: { type: String, required: true, trim: true },
      postalCode: { type: String, trim: true },
    },
    // Copy of listing info at purchase time, so history survives listing edits/deletes
    listingSnapshot: {
      title: String,
      image: String,
      price: Number,
    },
    // Used for the order timeline in the dashboard
    statusHistory: [
      {
        status: String,
        at: { type: Date, default: Date.now },
        _id: false,
      },
    ],
  },
  { timestamps: true, collection: "orders" },
);

orderSchema.index({ buyerId: 1, createdAt: -1 });
orderSchema.index({ sellerId: 1, status: 1, createdAt: -1 });
orderSchema.index({ listingId: 1 });
orderSchema.index({ status: 1, paymentStatus: 1, createdAt: -1 });

// One listing can only have ONE paid order at a time (blocks double selling)
orderSchema.index(
  { listingId: 1 },
  {
    unique: true,
    partialFilterExpression: { paymentStatus: "paid" },
    name: "unique_paid_order_per_listing",
  },
);

export default mongoose.model("Order", orderSchema);
