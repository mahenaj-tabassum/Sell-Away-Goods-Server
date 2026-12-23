import mongoose from "mongoose";
import Order from "../../modules/orders/order.model.js";
import Listing from "../../modules/listings/listing.model.js";
import ApiError from "../../utils/ApiError.js";
import asyncHandler from "../../utils/asyncHandler.js";
import sendResponse from "../../utils/sendResponse.js";
import { assertValidObjectId } from "../../utils/validateObjectId.js";
import { isSameId } from "../../utils/ownership.js";
import {
  buildPublicFilter,
  cleanQuery,
  paginationMeta,
} from "../../utils/listingQuery.js";
import {
  historyEntry,
  throwOrderUpdateError,
} from "../../utils/orderHelpers.js";
import {
  notifyOrderDelivered,
  notifyRefundRequested,
} from "../../services/notification.service.js";
import {
  ORDER_STATUS,
  PAYMENT_STATUS,
  REFUND_STATUS,
  OPEN_REFUND_STATES,
} from "../../constants/order.js";
import {
  createOrderSchema,
  cancelOrderSchema,
  refundRequestSchema,
  myOrdersQuerySchema,
} from "../../validators/order.validator.js";

const emptyCounts = () =>
  Object.fromEntries(Object.values(ORDER_STATUS).map((s) => [s, 0]));

export const createOrder = asyncHandler(async (req, res) => {
  const { listingId, shippingAddress } = createOrderSchema.parse(
    req.body ?? {},
  );
  const buyerId = req.user.id;

  // Only listings visible on the marketplace can be bought
  const listing = await Listing.findOne({
    ...(await buildPublicFilter()),
    _id: listingId,
  })
    .select("title images price sellerId")
    .lean();

  if (!listing) {
    throw new ApiError(
      404,
      "This listing is not available for purchase",
      null,
      "LISTING_UNAVAILABLE",
    );
  }

  if (isSameId(listing.sellerId, buyerId)) {
    throw new ApiError(
      403,
      "You cannot buy your own listing",
      null,
      "CANNOT_BUY_OWN_LISTING",
    );
  }

  const alreadySold = await Order.exists({
    listingId,
    paymentStatus: PAYMENT_STATUS.PAID,
  });

  if (alreadySold) {
    throw new ApiError(
      409,
      "This item has already been sold",
      null,
      "LISTING_ALREADY_SOLD",
    );
  }

  // Amount and snapshot always come from the database, never from the request
  const priceData = {
    amount: listing.price,
    shippingAddress,
    listingSnapshot: {
      title: listing.title,
      image: listing.images[0],
      price: listing.price,
    },
  };

  // Buy Now pressed twice: reuse the buyer's open order instead of making another
  const existing = await Order.findOneAndUpdate(
    {
      buyerId,
      listingId,
      status: ORDER_STATUS.PENDING,
      paymentStatus: { $in: [PAYMENT_STATUS.UNPAID, PAYMENT_STATUS.FAILED] },
    },
    { $set: priceData },
    { returnDocument: "after", runValidators: true },
  )
    .select("-__v")
    .lean();

  if (existing) {
    return sendResponse(res, {
      message:
        "You already have an open order for this listing. Details updated",
      data: { order: existing },
    });
  }

  try {
    const order = await Order.create({
      buyerId,
      sellerId: listing.sellerId,
      listingId,
      ...priceData,
      status: ORDER_STATUS.PENDING,
      paymentStatus: PAYMENT_STATUS.UNPAID,
      statusHistory: [historyEntry(ORDER_STATUS.PENDING)],
    });

    return sendResponse(res, {
      statusCode: 201,
      message: "Order created. Continue to payment",
      data: { order },
    });
  } catch (err) {
    // Two identical requests arrived together; the unique index let only one in
    if (err.code === 11000) {
      throw new ApiError(
        409,
        "You already have an open order for this listing. Please try again",
        null,
        "ORDER_ALREADY_OPEN",
      );
    }

    throw err;
  }
});

export const listMyOrders = asyncHandler(async (req, res) => {
  const { status, paymentStatus, page, limit } = myOrdersQuerySchema.parse(
    cleanQuery(req.query),
  );
  const buyerId = req.user.id;

  const filter = { buyerId };
  if (status) filter.status = status;
  if (paymentStatus) filter.paymentStatus = paymentStatus;

  const [orders, total, countRows] = await Promise.all([
    Order.find(filter)
      .select("-__v -statusHistory")
      .populate("sellerId", "name businessName profileImage")
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),

    Order.countDocuments(filter),

    Order.aggregate([
      { $match: { buyerId: new mongoose.Types.ObjectId(buyerId) } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
  ]);

  const counts = emptyCounts();
  for (const row of countRows) counts[row._id] = row.count;

  return sendResponse(res, {
    message: "Your orders fetched",
    data: { orders, counts },
    meta: paginationMeta(page, limit, total),
  });
});

export const cancelOrder = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "order id");
  const { reason } = cancelOrderSchema.parse(req.body ?? {});

  const $set = { status: ORDER_STATUS.CANCELLED };
  if (reason) $set.cancelReason = reason;

  // Only the buyer, only while pending and not paid
  const order = await Order.findOneAndUpdate(
    {
      _id: id,
      buyerId: req.user.id,
      status: ORDER_STATUS.PENDING,
      paymentStatus: { $ne: PAYMENT_STATUS.PAID },
    },
    { $set, $push: { statusHistory: historyEntry(ORDER_STATUS.CANCELLED) } },
    { returnDocument: "after" },
  )
    .select("-__v")
    .lean();

  if (!order) {
    await throwOrderUpdateError(id, {
      userId: req.user.id,
      party: "buyer",
      action: "cancelled",
    });
  }

  return sendResponse(res, { message: "Order cancelled", data: { order } });
});

export const markDelivered = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "order id");
  const userId = req.user.id;

  // Identify whether the logged-in user is this order's seller or buyer
  const existing = await Order.findById(id).select("sellerId").lean();

  const actor =
    existing && isSameId(existing.sellerId, userId) ? "seller" : "buyer";

  const order = await Order.findOneAndUpdate(
    {
      _id: id,
      [`${actor}Id`]: userId,
      status: ORDER_STATUS.SHIPPED,
      paymentStatus: PAYMENT_STATUS.PAID,
      "refundRequest.status": { $nin: OPEN_REFUND_STATES },
    },
    {
      $set: {
        status: ORDER_STATUS.DELIVERED,
        deliveredBy: actor,
      },
      $push: {
        statusHistory: historyEntry(ORDER_STATUS.DELIVERED),
      },
    },
    { returnDocument: "after" },
  )
    .select("-__v")
    .lean();

  if (!order) {
    await throwOrderUpdateError(id, {
      userId,
      party: actor,
      action: "marked as delivered",
      checkRefund: true,
    });
  }

  await notifyOrderDelivered(order);

  return sendResponse(res, {
    message: "Order marked as delivered",
    data: { order },
  });
});

export const requestRefund = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "order id");
  const { reason } = refundRequestSchema.parse(req.body ?? {});

  const order = await Order.findOneAndUpdate(
    {
      _id: id,
      buyerId: req.user.id,
      paymentStatus: PAYMENT_STATUS.PAID,

      $or: [
        {
          status: {
            $in: [ORDER_STATUS.CONFIRMED, ORDER_STATUS.SHIPPED],
          },
        },
        {
          status: ORDER_STATUS.DELIVERED,
          deliveredBy: "seller",
        },
      ],

      // One request per order
      "refundRequest.status": { $exists: false },
    },
    {
      $set: {
        "refundRequest.status": REFUND_STATUS.REQUESTED,
        "refundRequest.reason": reason,
        "refundRequest.requestedAt": new Date(),
      },
      $push: { statusHistory: historyEntry("refund_requested") },
    },
    { returnDocument: "after" },
  )
    .select("-__v")
    .lean();

  if (!order) {
    const existing = await Order.findById(id)
      .select("buyerId refundRequest")
      .lean();

    if (existing && isSameId(existing.buyerId, req.user.id)) {
      if (existing.refundRequest?.status) {
        throw new ApiError(
          409,
          `A refund request was already submitted (${existing.refundRequest.status})`,
          null,
          "REFUND_ALREADY_REQUESTED",
        );
      }
    }

    await throwOrderUpdateError(id, {
      userId: req.user.id,
      party: "buyer",
      action: "refunded",
    });
  }

  await notifyRefundRequested(order);

  return sendResponse(res, {
    message: "Refund request sent. An admin will review it",
    data: { order },
  });
});
