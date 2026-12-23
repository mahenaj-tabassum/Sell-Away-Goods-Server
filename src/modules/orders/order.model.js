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
    deliveredBy: { type: String, enum: ["buyer", "seller"] },
    cancelReason: { type: String, trim: true, maxlength: 500 },
    // Refund workflow (one request per order)
    refundRequest: {
      status: {
        type: String,
        enum: ["requested", "processing", "approved", "rejected"],
      },
      reason: { type: String, trim: true, maxlength: 500 },
      requestedAt: { type: Date },
      // Set while the gateway refund is in flight (the atomic "claim")
      processingAt: { type: Date },
      processedBy: { type: Schema.Types.ObjectId, ref: "User" },
      gatewayRefundId: { type: String, trim: true },
      resolvedAt: { type: Date },
      resolvedBy: { type: Schema.Types.ObjectId, ref: "User" },
      adminNote: { type: String, trim: true, maxlength: 500 },
    },
    // Notification flags (false = the person has not seen it yet)
    sellerNewOrderSeen: { type: Boolean, default: true },
    buyerPaymentSeen: { type: Boolean, default: true },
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

orderSchema.index({ "refundRequest.status": 1, createdAt: -1 });

// A buyer can only have ONE open (pending) order per listing
orderSchema.index(
  { buyerId: 1, listingId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "pending" },
    name: "unique_open_order_per_buyer_listing",
  },
);

export default mongoose.model("Order", orderSchema);
