import mongoose from "mongoose";
import Payment from "../../modules/payments/payment.model.js";
import Order from "../../modules/orders/order.model.js";
import User from "../../modules/users/user.model.js";
import ApiError from "../../utils/ApiError.js";
import asyncHandler from "../../utils/asyncHandler.js";
import sendResponse from "../../utils/sendResponse.js";
import { assertValidObjectId } from "../../utils/validateObjectId.js";
import { assertOrderParticipant, isSameId } from "../../utils/ownership.js";
import {
  cleanQuery,
  escapeRegex,
  paginationMeta,
} from "../../utils/listingQuery.js";
import { ORDER_SORTS, buildDateRange } from "../../utils/orderHelpers.js";
import { ROLES } from "../../constants/roles.js";
import { PAYMENT_STATUS, PAID_STATES } from "../../constants/order.js";
import {
  buyerHistoryQuerySchema,
  sellerHistoryQuerySchema,
  adminPaymentsQuerySchema,
} from "../../validators/payment.validator.js";

// Gateway details stay private for buyers and sellers
const PUBLIC_PAYMENT_SELECT = "-__v -gatewayResponse -gatewaySessionId";
const ORDER_PREVIEW = "listingSnapshot amount status paymentStatus";

const emptySummary = () => ({
  paid: { total: 0, count: 0 },
  refunded: { total: 0, count: 0 },
});

// Totals for one buyer or seller (starts from orders so the index on buyerId/sellerId is used)
const partySummary = async (field, userId) => {
  const rows = await Order.aggregate([
    { $match: { [field]: new mongoose.Types.ObjectId(userId) } },
    {
      $lookup: {
        from: "payments",
        localField: "_id",
        foreignField: "orderId",
        as: "payment",
      },
    },
    { $unwind: "$payment" },
    { $match: { "payment.status": { $in: PAID_STATES } } },
    {
      $group: {
        _id: "$payment.status",
        total: { $sum: "$payment.amount" },
        count: { $sum: 1 },
      },
    },
  ]);

  const summary = emptySummary();
  for (const row of rows)
    summary[row._id] = { total: row.total, count: row.count };
  return summary;
};

/* ------------------------------ Buyer ------------------------------ */

export const listMyPayments = asyncHandler(async (req, res) => {
  const { status, page, limit } = buyerHistoryQuerySchema.parse(
    cleanQuery(req.query),
  );

  const orderIds = await Order.find({ buyerId: req.user.id }).distinct("_id");
  const filter = { orderId: { $in: orderIds } };
  if (status) filter.status = status;

  const [payments, total, summary] = await Promise.all([
    Payment.find(filter)
      .select(PUBLIC_PAYMENT_SELECT)
      .populate("orderId", ORDER_PREVIEW)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter),
    partySummary("buyerId", req.user.id),
  ]);

  return sendResponse(res, {
    message: "Payment history fetched",
    data: { payments, summary },
    meta: paginationMeta(page, limit, total),
  });
});

/* ------------------------------ Seller ------------------------------ */

export const listMySalePayments = asyncHandler(async (req, res) => {
  const { status, page, limit } = sellerHistoryQuerySchema.parse(
    cleanQuery(req.query),
  );

  const orderIds = await Order.find({ sellerId: req.user.id }).distinct("_id");
  // Sellers only see payments where money was actually taken
  const filter = {
    orderId: { $in: orderIds },
    status: status ?? { $in: PAID_STATES },
  };

  const [payments, total, summary] = await Promise.all([
    Payment.find(filter)
      .select(PUBLIC_PAYMENT_SELECT)
      .populate("orderId", ORDER_PREVIEW)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter),
    partySummary("sellerId", req.user.id),
  ]);

  return sendResponse(res, {
    message: "Sales payments fetched",
    data: { payments, summary },
    meta: paginationMeta(page, limit, total),
  });
});

/* --------------------------- One order --------------------------- */

export const listOrderPayments = asyncHandler(async (req, res) => {
  const { orderId } = req.params;
  assertValidObjectId(orderId, "order id");

  const order = await Order.findById(orderId).select("buyerId sellerId").lean();
  if (!order) throw new ApiError(404, "Order not found");
  assertOrderParticipant(order, req.user);

  const isAdmin = req.user.role === ROLES.ADMIN;
  const isBuyer = isSameId(order.buyerId, req.user.id);

  const filter = { orderId };
  if (!isAdmin && !isBuyer) filter.status = { $in: PAID_STATES }; // seller

  const payments = await Payment.find(filter)
    .select(isAdmin ? "-__v" : PUBLIC_PAYMENT_SELECT)
    .sort({ createdAt: -1 })
    .lean();

  return sendResponse(res, {
    message: "Order payments fetched",
    data: { payments },
  });
});

/* ------------------------------ Admin ------------------------------ */

export const listAdminPayments = asyncHandler(async (req, res) => {
  const { search, status, method, dateFrom, dateTo, sort, page, limit } =
    adminPaymentsQuerySchema.parse(cleanQuery(req.query));

  const filter = {};
  if (status) filter.status = status;
  if (method) filter.method = method;
  const range = buildDateRange(dateFrom, dateTo);
  if (range) filter.createdAt = range;

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    const or = [{ transactionId: regex }];
    if (/^[0-9a-f]{24}$/i.test(search)) or.push({ orderId: search });

    // Buyer or seller by name / email
    const userIds = await User.find({
      $or: [{ name: regex }, { email: regex }],
    }).distinct("_id");
    if (userIds.length > 0) {
      const orderIds = await Order.find({
        $or: [{ buyerId: { $in: userIds } }, { sellerId: { $in: userIds } }],
      }).distinct("_id");
      or.push({ orderId: { $in: orderIds } });
    }
    filter.$or = or;
  }

  const [payments, total, statusRows] = await Promise.all([
    Payment.find(filter)
      .select("-__v")
      .populate({
        path: "orderId",
        select: "buyerId sellerId amount status paymentStatus listingSnapshot",
        populate: [
          { path: "buyerId", select: "name email" },
          { path: "sellerId", select: "name email businessName" },
        ],
      })
      .sort(ORDER_SORTS[sort])
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter),
    // Platform-wide totals (not affected by the filters above)
    Payment.aggregate([
      {
        $group: {
          _id: "$status",
          total: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const byStatus = Object.fromEntries(
    Object.values(PAYMENT_STATUS).map((s) => [s, { total: 0, count: 0 }]),
  );
  for (const row of statusRows)
    byStatus[row._id] = { total: row.total, count: row.count };

  return sendResponse(res, {
    message: "Transactions fetched",
    data: {
      payments,
      summary: {
        revenue: byStatus.paid.total, // money currently kept (paid, not refunded)
        refundedAmount: byStatus.refunded.total,
        byStatus,
      },
    },
    meta: paginationMeta(page, limit, total),
  });
});

/* --------------------------- Notifications --------------------------- */

export const getPaymentNotifications = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const preview = "listingSnapshot amount createdAt";

  const [newSales, newSalesCount, paymentSuccess, paymentSuccessCount] =
    await Promise.all([
      Order.find({ sellerId: userId, sellerNewOrderSeen: false })
        .select(preview)
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
      Order.countDocuments({ sellerId: userId, sellerNewOrderSeen: false }),
      Order.find({ buyerId: userId, buyerPaymentSeen: false })
        .select(preview)
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
      Order.countDocuments({ buyerId: userId, buyerPaymentSeen: false }),
    ]);

  return sendResponse(res, {
    message: "Notifications fetched",
    data: {
      newSales, // seller: "a new order was placed"
      paymentSuccess, // buyer: "your payment was successful"
      unseenCount: newSalesCount + paymentSuccessCount,
    },
  });
});

export const markPaymentNotificationsSeen = asyncHandler(async (req, res) => {
  await Promise.all([
    Order.updateMany(
      { sellerId: req.user.id, sellerNewOrderSeen: false },
      { $set: { sellerNewOrderSeen: true } },
      { timestamps: false },
    ),
    Order.updateMany(
      { buyerId: req.user.id, buyerPaymentSeen: false },
      { $set: { buyerPaymentSeen: true } },
      { timestamps: false },
    ),
  ]);

  return sendResponse(res, { message: "Notifications marked as seen" });
});
