import mongoose from "mongoose";

const { Schema } = mongoose;

const paymentSchema = new Schema(
  {
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true },
    transactionId: { type: String, required: true, unique: true, trim: true },
    amount: { type: Number, required: true, min: 0 },
    method: { type: String, default: "stripe", trim: true },
    status: {
      type: String,
      enum: ["pending", "paid", "failed", "refunded"],
      default: "pending",
    },
    // Stripe Checkout Session id, used to find the payment from the webhook/callback
    gatewaySessionId: { type: String, trim: true },
    gatewayResponse: { type: Schema.Types.Mixed },
  },
  { timestamps: true, collection: "payments" },
);

paymentSchema.index({ orderId: 1, createdAt: -1 });
paymentSchema.index({ status: 1, createdAt: -1 });
paymentSchema.index({ gatewaySessionId: 1 }, { unique: true, sparse: true });

// An order can only have ONE successful payment
paymentSchema.index(
  { orderId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "paid" },
    name: "unique_paid_payment_per_order",
  },
);

export default mongoose.model("Payment", paymentSchema);
