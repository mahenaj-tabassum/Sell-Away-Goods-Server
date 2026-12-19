export const ORDER_STATUS = Object.freeze({
  PENDING: "pending",
  CONFIRMED: "confirmed",
  SHIPPED: "shipped",
  DELIVERED: "delivered",
  CANCELLED: "cancelled",
  REFUNDED: "refunded",
});

export const PAYMENT_STATUS = Object.freeze({
  UNPAID: "unpaid",
  PAID: "paid",
  FAILED: "failed",
  REFUNDED: "refunded",
});

export const REFUND_STATUS = Object.freeze({
  REQUESTED: "requested",
  // An admin approved it and the gateway refund is in flight
  PROCESSING: "processing",
  APPROVED: "approved",
  REJECTED: "rejected",
});

// While a refund is open, nobody may ship or mark the order delivered
export const OPEN_REFUND_STATES = Object.freeze([
  REFUND_STATUS.REQUESTED,
  REFUND_STATUS.PROCESSING,
]);

// Payment states that mean "money was taken at some point"
export const PAID_STATES = Object.freeze([
  PAYMENT_STATUS.PAID,
  PAYMENT_STATUS.REFUNDED,
]);

export const CURRENCY = (process.env.STRIPE_CURRENCY || "bdt").toUpperCase();
