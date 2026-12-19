import mongoose from "mongoose";
import Order from "../../modules/orders/order.model.js";
import asyncHandler from "../../utils/asyncHandler.js";
import sendResponse from "../../utils/sendResponse.js";
import { assertValidObjectId } from "../../utils/validateObjectId.js";
import { cleanQuery, paginationMeta } from "../../utils/listingQuery.js";
import {
  historyEntry,
  throwOrderUpdateError,
} from "../../utils/orderHelpers.js";
import { notifyOrderShipped } from "../../services/notification.service.js";
import {
  ORDER_STATUS,
  PAYMENT_STATUS,
  PAID_STATES,
  OPEN_REFUND_STATES,
} from "../../constants/order.js";
import { salesQuerySchema } from "../../validators/order.validator.js";

export const listMySales = asyncHandler(async (req, res) => {
  const { status, paymentStatus, page, limit } = salesQuerySchema.parse(
    cleanQuery(req.query),
  );
  const sellerId = req.user.id;

  // Unpaid or cancelled-before-payment orders are not sales
  const base = { sellerId, paymentStatus: { $in: PAID_STATES } };
  const filter = { ...base };
  if (status) filter.status = status;
  if (paymentStatus) filter.paymentStatus = paymentStatus;

  const [orders, total, countRows] = await Promise.all([
    Order.find(filter)
      .select("-__v -statusHistory")
      .populate("buyerId", "name email phone profileImage")
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Order.countDocuments(filter),
    Order.aggregate([
      {
        $match: {
          sellerId: new mongoose.Types.ObjectId(sellerId),
          paymentStatus: { $in: PAID_STATES },
        },
      },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
  ]);

  const counts = Object.fromEntries(
    Object.values(ORDER_STATUS).map((s) => [s, 0]),
  );
  for (const row of countRows) counts[row._id] = row.count;

  return sendResponse(res, {
    message: "Your sales fetched",
    data: {
      orders,
      counts,
      pendingShipments: counts[ORDER_STATUS.CONFIRMED],
    },
    meta: paginationMeta(page, limit, total),
  });
});

export const markShipped = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "order id");

  // sellerId in the filter = a seller can only touch orders for their own listings
  const order = await Order.findOneAndUpdate(
    {
      _id: id,
      sellerId: req.user.id,
      status: ORDER_STATUS.CONFIRMED,
      paymentStatus: PAYMENT_STATUS.PAID,
      "refundRequest.status": { $nin: OPEN_REFUND_STATES },
    },
    {
      $set: { status: ORDER_STATUS.SHIPPED },
      $push: { statusHistory: historyEntry(ORDER_STATUS.SHIPPED) },
    },
    { returnDocument: "after" },
  )
    .select("-__v")
    .lean();

  if (!order) {
    await throwOrderUpdateError(id, {
      userId: req.user.id,
      party: "seller",
      action: "marked as shipped",
      checkRefund: true,
    });
  }

  await notifyOrderShipped(order);

  return sendResponse(res, {
    message: "Order marked as shipped",
    data: { order },
  });
});
