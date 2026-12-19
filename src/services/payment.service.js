import mongoose from "mongoose";
import Payment from "../modules/payments/payment.model.js";
import Order from "../modules/orders/order.model.js";
import Listing from "../modules/listings/listing.model.js";
import ApiError from "../utils/ApiError.js";
import { historyEntry } from "../utils/orderHelpers.js";
import { getStripe, getCurrency, toMinorUnits } from "../config/stripe.js";
import {
  notifyPaymentConfirmed,
  notifyAutoRefund,
  notifyRefundDecision,
} from "./notification.service.js";
import {
  ORDER_STATUS,
  PAYMENT_STATUS,
  REFUND_STATUS,
} from "../constants/order.js";
import { LISTING_STATUS } from "../constants/listing.js";

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

// Thrown inside the transaction when money was taken but the order can no longer be fulfilled
class PaymentConflictError extends Error {}

const intentIdOf = (session) =>
  typeof session.payment_intent === "string"
    ? session.payment_intent
    : (session.payment_intent?.id ?? null);

export const summarizeSession = (session) => ({
  sessionId: session.id,
  paymentIntentId: intentIdOf(session),
  paymentStatus: session.payment_status,
  amountTotal: session.amount_total,
  currency: session.currency,
  paymentMethodTypes: session.payment_method_types,
  customerEmail:
    session.customer_details?.email ?? session.customer_email ?? null,
  verifiedAt: new Date(),
});

/* ------------------------- Failure helpers ------------------------- */

export const markPaymentFailed = async (filter, reason) =>
  Payment.findOneAndUpdate(
    { ...filter, status: PAYMENT_STATUS.PENDING },
    {
      $set: {
        status: PAYMENT_STATUS.FAILED,
        "gatewayResponse.failure": { reason, at: new Date() },
      },
    },
    { returnDocument: "after" },
  ).lean();

// Session expired or an async payment failed
export const failSession = async (
  sessionId,
  reason,
  { markOrderFailed = true } = {},
) => {
  const payment = await markPaymentFailed(
    { gatewaySessionId: sessionId },
    reason,
  );
  if (payment && markOrderFailed) {
    await Order.updateOne(
      {
        _id: payment.orderId,
        status: ORDER_STATUS.PENDING,
        paymentStatus: PAYMENT_STATUS.UNPAID,
      },
      { $set: { paymentStatus: PAYMENT_STATUS.FAILED } },
    );
  }
  return payment;
};

// A card was declined. The buyer can retry on the same Stripe page, so only note it.
export const recordPaymentError = async (transactionId, error) => {
  if (!transactionId) return;
  await Payment.updateOne(
    { transactionId, status: PAYMENT_STATUS.PENDING },
    {
      $set: {
        "gatewayResponse.lastError": {
          code: error?.code ?? null,
          declineCode: error?.decline_code ?? null,
          message: error?.message ?? null,
          at: new Date(),
        },
      },
    },
  );
};

/* ------------------------- Success handling ------------------------- */

const findPaymentForSession = async (session) => {
  const bySession = await Payment.findOne({
    gatewaySessionId: session.id,
  }).lean();
  if (bySession) return bySession;

  // Rare: the server stopped before the session id was saved. Metadata links it back.
  const metaId = session.metadata?.paymentId;
  if (metaId && OBJECT_ID_REGEX.test(metaId)) {
    return Payment.findOne({
      _id: metaId,
      $or: [
        { gatewaySessionId: { $exists: false } },
        { gatewaySessionId: null },
      ],
    }).lean();
  }
  return null;
};

// Money was taken but the item/order cannot be fulfilled: give it back automatically
const refundUnfulfillable = async (payment, session, reason) => {
  try {
    const refund = await getStripe().refunds.create(
      {
        payment_intent: intentIdOf(session),
        reason: "requested_by_customer",
        metadata: {
          paymentId: String(payment._id),
          orderId: String(payment.orderId),
          auto: "true",
        },
      },
      { idempotencyKey: `auto-refund-${payment._id}` },
    );

    await Payment.updateOne(
      {
        _id: payment._id,
        status: { $in: [PAYMENT_STATUS.PENDING, PAYMENT_STATUS.FAILED] },
      },
      {
        $set: {
          status: PAYMENT_STATUS.REFUNDED,
          gatewaySessionId: session.id,
          gatewayResponse: {
            ...summarizeSession(session),
            autoRefund: { refundId: refund.id, reason, at: new Date() },
          },
        },
      },
    );

    console.warn(
      `⚠️  Auto-refunded payment ${payment.transactionId}: ${reason}`,
    );

    // Never throws, so it cannot be mistaken for a failed refund by the catch below
    await notifyAutoRefund(payment.orderId);

    return { outcome: "REFUNDED", reason, payment };
  } catch (err) {
    console.error("🚨 AUTO-REFUND FAILED. Refund this manually in Stripe:", {
      transactionId: payment.transactionId,
      paymentIntent: intentIdOf(session),
      reason,
      error: err.message,
    });
    await Payment.updateOne(
      { _id: payment._id },
      {
        $set: {
          "gatewayResponse.needsManualRefund": { reason, at: new Date() },
        },
      },
    );
    // Thrown so Stripe retries the webhook
    throw new ApiError(
      502,
      "Payment was received but could not be completed",
      null,
      "AUTO_REFUND_FAILED",
    );
  }
};

/**
 * The ONLY place where a payment becomes "paid".
 * Safe to call any number of times, from the callback and the webhook together.
 */
export const finalizePaidSession = async (session) => {
  if (session.payment_status !== "paid") return { outcome: "NOT_PAID" };

  const payment = await findPaymentForSession(session);
  if (!payment) {
    console.error("❌ Paid session with no payment record:", session.id);
    return { outcome: "UNKNOWN_SESSION" };
  }

  if (payment.status === PAYMENT_STATUS.PAID) {
    return { outcome: "ALREADY_PROCESSED", payment };
  }
  if (payment.status === PAYMENT_STATUS.REFUNDED) {
    return { outcome: "REFUNDED", payment };
  }

  // Compare with OUR records. The redirect and the session data are not trusted blindly.
  const valid =
    session.amount_total === toMinorUnits(payment.amount, session.currency) &&
    session.currency === getCurrency() &&
    String(session.metadata?.orderId) === String(payment.orderId) &&
    String(session.metadata?.paymentId) === String(payment._id);

  if (!valid) {
    console.error("🚨 Payment verification mismatch:", {
      transactionId: payment.transactionId,
      sessionAmount: session.amount_total,
      expectedAmount: toMinorUnits(payment.amount, session.currency),
      sessionCurrency: session.currency,
    });
    return { outcome: "VERIFICATION_FAILED", payment };
  }

  try {
    const result = await mongoose.connection.transaction(async (dbSession) => {
      // 1. Only the first caller moves the payment to paid
      const paid = await Payment.findOneAndUpdate(
        {
          _id: payment._id,
          status: { $in: [PAYMENT_STATUS.PENDING, PAYMENT_STATUS.FAILED] },
        },
        {
          $set: {
            status: PAYMENT_STATUS.PAID,
            gatewaySessionId: session.id,
            gatewayResponse: summarizeSession(session),
          },
        },
        { session: dbSession, returnDocument: "after" },
      ).lean();
      if (!paid) return { outcome: "ALREADY_PROCESSED" };

      // 2. The order must still be waiting for this payment
      const order = await Order.findOneAndUpdate(
        {
          _id: payment.orderId,
          status: ORDER_STATUS.PENDING,
          paymentStatus: { $ne: PAYMENT_STATUS.PAID },
        },
        {
          $set: {
            status: ORDER_STATUS.CONFIRMED,
            paymentStatus: PAYMENT_STATUS.PAID,
            sellerNewOrderSeen: false,
            buyerPaymentSeen: false,
          },
          $push: { statusHistory: historyEntry(ORDER_STATUS.CONFIRMED) },
        },
        { session: dbSession, returnDocument: "after" },
      ).lean();
      if (!order) {
        throw new PaymentConflictError("The order is no longer payable");
      }

      // 3. The item must still be for sale (also protected by the unique paid-order index)
      const listing = await Listing.findOneAndUpdate(
        {
          _id: order.listingId,
          status: { $in: [LISTING_STATUS.APPROVED, LISTING_STATUS.ACTIVE] },
          isDeleted: { $ne: true },
        },
        { $set: { status: LISTING_STATUS.SOLD, isFeatured: false } },
        { session: dbSession },
      );
      if (!listing) {
        throw new PaymentConflictError("The listing is no longer available");
      }

      // 4. Other buyers' open orders for this item are closed
      // (their ids are read first, so they can be told about it after the commit)
      const closedBuyerIds = await Order.distinct("buyerId", {
        listingId: order.listingId,
        _id: { $ne: order._id },
        status: ORDER_STATUS.PENDING,
      }).session(dbSession);

      await Order.updateMany(
        {
          listingId: order.listingId,
          _id: { $ne: order._id },
          status: ORDER_STATUS.PENDING,
        },
        {
          $set: {
            status: ORDER_STATUS.CANCELLED,
            cancelReason: "This item was sold to another buyer",
          },
          $push: { statusHistory: historyEntry(ORDER_STATUS.CANCELLED) },
        },
        { session: dbSession },
      );

      return { outcome: "PAID", payment: paid, order, closedBuyerIds };
    });

    // After the commit, so a transaction retry can never send these twice.
    // Only the first caller gets "PAID", so the callback and webhook cannot both notify.
    if (result.outcome === "PAID") {
      await notifyPaymentConfirmed(result.order, result.closedBuyerIds);
    }

    return result;
  } catch (err) {
    // E11000 = a unique "paid" index blocked a second successful payment
    if (err instanceof PaymentConflictError || err.code === 11000) {
      const reason =
        err instanceof PaymentConflictError
          ? err.message
          : "Another successful payment already exists for this item or order";
      return refundUnfulfillable(payment, session, reason);
    }
    throw err;
  }
};

/* ----------------------------- Refunds ----------------------------- */

const summarizeRefund = (refund) => ({
  id: refund.id,
  status: refund.status, // succeeded | pending | requires_action | failed | canceled
  amount: refund.amount,
  currency: refund.currency,
  at: new Date(),
});

// Only these mean the money is really back with the buyer
export const isRefundSettled = (status) =>
  ["succeeded", "already_refunded"].includes(status);

/**
 * Real refund at the gateway. Idempotent twice over:
 * 1. an existing refund for the payment intent is reused (Stripe idempotency keys expire after 24h)
 * 2. the idempotency key covers the case where the first call timed out
 * Returns the gateway status. "pending" / "requires_action" are NOT final.
 */
export const refundStripePayment = async (payment) => {
  const paymentIntentId = payment.gatewayResponse?.paymentIntentId;
  if (!paymentIntentId) {
    throw new ApiError(
      409,
      "This payment has no gateway reference, so it cannot be refunded automatically",
      null,
      "NO_GATEWAY_REFERENCE",
    );
  }

  const stripe = getStripe();
  try {
    const existing = await stripe.refunds.list({
      payment_intent: paymentIntentId,
      limit: 10,
    });
    const reusable = existing.data.find((r) =>
      ["succeeded", "pending", "requires_action"].includes(r.status),
    );
    if (reusable) return summarizeRefund(reusable);

    const refund = await stripe.refunds.create(
      {
        payment_intent: paymentIntentId,
        reason: "requested_by_customer",
        metadata: {
          paymentId: String(payment._id),
          orderId: String(payment.orderId),
        },
      },
      { idempotencyKey: `refund-${payment._id}` },
    );

    if (["failed", "canceled"].includes(refund.status)) {
      throw new Error(`Refund ${refund.status}`);
    }
    return summarizeRefund(refund);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    // Already refunded (for example from the Stripe dashboard): treat as done
    if (err.code === "charge_already_refunded") {
      return { id: null, status: "already_refunded", at: new Date() };
    }
    console.error("❌ Stripe refund failed:", err.message);
    throw new ApiError(
      502,
      "The payment gateway could not process the refund. Nothing was changed",
      null,
      "REFUND_GATEWAY_ERROR",
    );
  }
};

// Puts a claimed refund back in the admin's queue (gateway failed or was cancelled)
export const releaseRefundClaim = async (orderId, reason) =>
  Order.updateOne(
    { _id: orderId, "refundRequest.status": REFUND_STATUS.PROCESSING },
    {
      $set: { "refundRequest.status": REFUND_STATUS.REQUESTED },
      $unset: {
        "refundRequest.processingAt": 1,
        "refundRequest.processedBy": 1,
        "refundRequest.gatewayRefundId": 1,
      },
      $push: { statusHistory: historyEntry(`refund_${reason}`) },
    },
  );

/**
 * The ONLY place where an order becomes "refunded".
 * Needs a claimed order (refundRequest.status = processing) and a settled gateway refund.
 * Returns the updated order, or null if someone else already completed it.
 */
export const completeRefund = async ({ orderId, gatewayRefund }) => {
  const claimed = await Order.findById(orderId)
    .select("refundRequest.processedBy")
    .lean();

  const order = await mongoose.connection.transaction(async (session) => {
    const $set = {
      status: ORDER_STATUS.REFUNDED,
      paymentStatus: PAYMENT_STATUS.REFUNDED,
      "refundRequest.status": REFUND_STATUS.APPROVED,
      "refundRequest.resolvedAt": new Date(),
    };
    if (claimed?.refundRequest?.processedBy) {
      $set["refundRequest.resolvedBy"] = claimed.refundRequest.processedBy;
    }

    // Conditional update: the callback, the webhook and the admin request cannot all succeed
    const updated = await Order.findOneAndUpdate(
      {
        _id: orderId,
        paymentStatus: PAYMENT_STATUS.PAID,
        status: { $in: [ORDER_STATUS.CONFIRMED, ORDER_STATUS.SHIPPED] },
        "refundRequest.status": REFUND_STATUS.PROCESSING,
      },
      {
        $set,
        $unset: { "refundRequest.processingAt": 1 },
        $push: { statusHistory: historyEntry(ORDER_STATUS.REFUNDED) },
      },
      { session, returnDocument: "after" },
    )
      .select("-__v")
      .lean();
    if (!updated) return null;

    await Payment.updateMany(
      { orderId, status: PAYMENT_STATUS.PAID },
      {
        $set: {
          status: PAYMENT_STATUS.REFUNDED,
          ...(gatewayRefund && { "gatewayResponse.refund": gatewayRefund }),
        },
      },
      { session },
    );

    // The item is for sale again
    await Listing.updateOne(
      { _id: updated.listingId, status: LISTING_STATUS.SOLD },
      { $set: { status: LISTING_STATUS.APPROVED } },
      { session },
    );

    return updated;
  });

  // After the commit, and only for the caller that actually completed it
  if (order) await notifyRefundDecision(order, true);
  return order;
};

/**
 * Called from the webhook when Stripe reports a refund status change.
 * Manual/auto refunds without our paymentId metadata are ignored.
 */
export const reconcileRefund = async (refund) => {
  const paymentId = refund.metadata?.paymentId;
  if (
    !paymentId ||
    !OBJECT_ID_REGEX.test(paymentId) ||
    refund.metadata?.auto === "true"
  ) {
    return { outcome: "IGNORED" };
  }

  const payment = await Payment.findById(paymentId).lean();
  if (!payment) return { outcome: "IGNORED" };

  if (refund.status === "succeeded") {
    const order = await completeRefund({
      orderId: payment.orderId,
      gatewayRefund: summarizeRefund(refund),
    });
    return { outcome: order ? "COMPLETED" : "ALREADY_PROCESSED" };
  }

  if (["failed", "canceled"].includes(refund.status)) {
    await releaseRefundClaim(payment.orderId, `gateway_${refund.status}`);
    return { outcome: "RELEASED" };
  }

  return { outcome: "PENDING" };
};
