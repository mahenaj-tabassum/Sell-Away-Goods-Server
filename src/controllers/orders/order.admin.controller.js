import Order from "../../modules/orders/order.model.js";
import Payment from "../../modules/payments/payment.model.js";
import User from "../../modules/users/user.model.js";
import ApiError from "../../utils/ApiError.js";
import asyncHandler from "../../utils/asyncHandler.js";
import sendResponse from "../../utils/sendResponse.js";
import {
  refundStripePayment,
  releaseRefundClaim,
  completeRefund,
  isRefundSettled,
} from "../../services/payment.service.js";
import { notifyRefundDecision } from "../../services/notification.service.js";
import { assertValidObjectId } from "../../utils/validateObjectId.js";
import {
  cleanQuery,
  escapeRegex,
  paginationMeta,
} from "../../utils/listingQuery.js";
import {
  ORDER_SORTS,
  buildDateRange,
  historyEntry,
  throwOrderUpdateError,
} from "../../utils/orderHelpers.js";
import {
  ORDER_STATUS,
  PAYMENT_STATUS,
  REFUND_STATUS,
  OPEN_REFUND_STATES,
} from "../../constants/order.js";
import {
  adminOrdersQuerySchema,
  approveRefundSchema,
  rejectRefundSchema,
} from "../../validators/order.validator.js";

// A claim older than this is treated as abandoned (the server died mid-refund)
const STALE_CLAIM_MS = 2 * 60 * 1000;

export const listAdminOrders = asyncHandler(async (req, res) => {
  const {
    search,
    status,
    paymentStatus,
    refund,
    dateFrom,
    dateTo,
    sort,
    page,
    limit,
  } = adminOrdersQuerySchema.parse(cleanQuery(req.query));

  const filter = {};
  if (status) filter.status = status;
  if (paymentStatus) filter.paymentStatus = paymentStatus;
  if (refund) filter["refundRequest.status"] = refund;

  const range = buildDateRange(dateFrom, dateTo);
  if (range) filter.createdAt = range;

  if (search) {
    const or = [];

    // Order id: full id, or the last few characters shown in the UI
    if (/^[0-9a-f]{4,24}$/i.test(search)) {
      or.push({
        $expr: {
          $regexMatch: {
            input: { $toString: "$_id" },
            regex: search.toLowerCase(),
          },
        },
      });
    }

    // Buyer or seller by name / email
    const regex = new RegExp(escapeRegex(search), "i");
    const userIds = await User.find({
      $or: [{ name: regex }, { email: regex }],
    }).distinct("_id");
    if (userIds.length > 0) {
      or.push({ buyerId: { $in: userIds } }, { sellerId: { $in: userIds } });
    }

    filter.$or = or.length > 0 ? or : [{ _id: null }]; // null = match nothing
  }

  const [orders, total, countRows, pendingRefunds] = await Promise.all([
    Order.find(filter)
      .select("-__v -statusHistory")
      .populate("buyerId", "name email profileImage")
      .populate("sellerId", "name email businessName")
      .sort(ORDER_SORTS[sort])
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Order.countDocuments(filter),
    Order.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    Order.countDocuments({
      "refundRequest.status": { $in: OPEN_REFUND_STATES },
    }),
  ]);

  const counts = Object.fromEntries(
    Object.values(ORDER_STATUS).map((s) => [s, 0]),
  );
  for (const row of countRows) counts[row._id] = row.count;

  return sendResponse(res, {
    message: "Orders fetched",
    data: { orders, counts, pendingRefundRequests: pendingRefunds },
    meta: paginationMeta(page, limit, total),
  });
});

/**
 * Refund flow:
 * 1. A valid paid Payment record must exist (otherwise nothing is touched)
 * 2. The order is atomically claimed: requested -> processing
 * 3. The gateway refund is requested (idempotent; failures release the claim)
 * 4. Only a SETTLED refund marks the order refunded. A pending refund stays
 *    "processing" and is finished by the Stripe webhook.
 */
export const approveRefund = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "order id");
  const { adminNote } = approveRefundSchema.parse(req.body ?? {});

  const exists = await Order.exists({ _id: id });
  if (!exists) throw new ApiError(404, "Order not found");

  const payment = await Payment.findOne({
    orderId: id,
    status: PAYMENT_STATUS.PAID,
  }).lean();
  if (!payment) {
    throw new ApiError(
      409,
      "This order has no paid payment record, so the refund cannot be processed. Investigate it in the payment gateway first",
      null,
      "NO_PAYMENT_RECORD",
    );
  }

  const claim = await Order.findOneAndUpdate(
    {
      _id: id,
      paymentStatus: PAYMENT_STATUS.PAID,
      status: { $in: [ORDER_STATUS.CONFIRMED, ORDER_STATUS.SHIPPED] },
      $or: [
        { "refundRequest.status": REFUND_STATUS.REQUESTED },
        {
          "refundRequest.status": REFUND_STATUS.PROCESSING,
          "refundRequest.processingAt": {
            $lt: new Date(Date.now() - STALE_CLAIM_MS),
          },
        },
      ],
    },
    {
      $set: {
        "refundRequest.status": REFUND_STATUS.PROCESSING,
        "refundRequest.processingAt": new Date(),
        "refundRequest.processedBy": req.user.id,
        ...(adminNote && { "refundRequest.adminNote": adminNote }),
      },
    },
    { returnDocument: "after" },
  )
    .select("_id")
    .lean();
  if (!claim) await throwOrderUpdateError(id, { action: "refunded" });

  let gatewayRefund;
  try {
    gatewayRefund = await refundStripePayment(payment);
  } catch (err) {
    await releaseRefundClaim(id, "gateway_error");
    throw err;
  }

  // Not final yet (pending / requires_action): the webhook finishes it
  if (!isRefundSettled(gatewayRefund.status)) {
    await Promise.all([
      Payment.updateOne(
        { _id: payment._id },
        { $set: { "gatewayResponse.refund": gatewayRefund } },
      ),
      Order.updateOne(
        { _id: id },
        { $set: { "refundRequest.gatewayRefundId": gatewayRefund.id } },
      ),
    ]);
    return sendResponse(res, {
      statusCode: 202,
      message:
        "Refund sent to the payment gateway. It will complete automatically once the gateway confirms it",
      data: { refund: gatewayRefund },
    });
  }

  const order = await completeRefund({ orderId: id, gatewayRefund });
  if (!order) {
    // The webhook completed it first
    const current = await Order.findById(id)
      .select("-__v -statusHistory")
      .lean();
    return sendResponse(res, {
      message: "Refund was already completed",
      data: { order: current, refund: gatewayRefund },
    });
  }

  return sendResponse(res, {
    message: "Refund approved and the money was returned to the buyer",
    data: { order, refund: gatewayRefund },
  });
});

export const rejectRefund = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "order id");
  const { adminNote } = rejectRefundSchema.parse(req.body ?? {});

  // Only a still-open "requested" refund can be rejected (not one already in flight)
  const order = await Order.findOneAndUpdate(
    { _id: id, "refundRequest.status": REFUND_STATUS.REQUESTED },
    {
      $set: {
        "refundRequest.status": REFUND_STATUS.REJECTED,
        "refundRequest.adminNote": adminNote,
        "refundRequest.resolvedAt": new Date(),
        "refundRequest.resolvedBy": req.user.id,
      },
      $push: { statusHistory: historyEntry("refund_rejected") },
    },
    { returnDocument: "after" },
  )
    .select("-__v")
    .lean();

  if (!order) {
    const existing = await Order.findById(id)
      .select("refundRequest.status")
      .lean();
    if (!existing) throw new ApiError(404, "Order not found");
    if (existing.refundRequest?.status === REFUND_STATUS.PROCESSING) {
      throw new ApiError(
        409,
        "This refund is already being processed by the payment gateway",
        null,
        "REFUND_PROCESSING",
      );
    }
    throw new ApiError(
      409,
      "This order has no pending refund request",
      null,
      "NO_PENDING_REFUND",
    );
  }

  await notifyRefundDecision(order, false);

  return sendResponse(res, {
    message: "Refund request rejected",
    data: { order },
  });
});
