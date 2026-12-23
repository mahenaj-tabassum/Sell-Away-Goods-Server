import Order from "../../modules/orders/order.model.js";
import User from "../../modules/users/user.model.js";
import Listing from "../../modules/listings/listing.model.js";
import Payment from "../../modules/payments/payment.model.js";
import Review from "../../modules/reviews/review.model.js";
import ApiError from "../../utils/ApiError.js";
import asyncHandler from "../../utils/asyncHandler.js";
import sendResponse from "../../utils/sendResponse.js";
import { assertValidObjectId } from "../../utils/validateObjectId.js";
import { assertOrderParticipant, isSameId } from "../../utils/ownership.js";
import { renderReceiptPdf } from "../../services/receipt.service.js";
import { ROLES } from "../../constants/roles.js";
import {
  ORDER_STATUS,
  PAYMENT_STATUS,
  PAID_STATES,
  OPEN_REFUND_STATES,
  REFUND_STATUS,
  CURRENCY,
} from "../../constants/order.js";

const pick = (doc, keys) =>
  doc ? Object.fromEntries(keys.map((key) => [key, doc[key]])) : null;

const getViewerRole = (order, user) => {
  if (user.role === ROLES.ADMIN) return "admin";
  return isSameId(order.buyerId, user.id) ? "buyer" : "seller";
};

const hasOpenRefund = (order) =>
  OPEN_REFUND_STATES.includes(order.refundRequest?.status);

// Tells the frontend which buttons to show
const computeActions = (order, role, reviewed) => ({
  canCancel:
    role === "buyer" &&
    order.status === ORDER_STATUS.PENDING &&
    order.paymentStatus !== PAYMENT_STATUS.PAID,

  canRequestRefund:
    role === "buyer" &&
    order.paymentStatus === PAYMENT_STATUS.PAID &&
    ([ORDER_STATUS.CONFIRMED, ORDER_STATUS.SHIPPED].includes(order.status) ||
      (order.status === ORDER_STATUS.DELIVERED &&
        order.deliveredBy === "seller")) &&
    !order.refundRequest?.status,

  canMarkShipped:
    role === "seller" &&
    order.status === ORDER_STATUS.CONFIRMED &&
    order.paymentStatus === PAYMENT_STATUS.PAID &&
    !hasOpenRefund(order),

  canMarkDelivered:
    (role === "buyer" || role === "seller") &&
    order.status === ORDER_STATUS.SHIPPED &&
    !hasOpenRefund(order),

  canReview:
    role === "buyer" && order.status === ORDER_STATUS.DELIVERED && !reviewed,

  canDownloadReceipt:
    role !== "seller" && PAID_STATES.includes(order.paymentStatus),

  // "processing" can be retried by an admin if the gateway call was interrupted
  canResolveRefund: role === "admin" && hasOpenRefund(order),

  refundInProgress: order.refundRequest?.status === REFUND_STATUS.PROCESSING,
});

const loadOrderForViewer = async (id, user) => {
  assertValidObjectId(id, "order id");

  const order = await Order.findById(id).select("-__v").lean();

  if (!order) throw new ApiError(404, "Order not found");

  // Buyer of this order, seller of this order, or admin. Nobody else.
  assertOrderParticipant(order, user);

  const role = getViewerRole(order, user);

  // Sellers only see orders once money was taken
  if (role === "seller" && !PAID_STATES.includes(order.paymentStatus)) {
    throw new ApiError(404, "Order not found");
  }

  return { order, role };
};

export const getOrderDetails = asyncHandler(async (req, res) => {
  const { order: raw, role } = await loadOrderForViewer(
    req.params.id,
    req.user,
  );

  const [buyer, seller, listing, payment, reviewed] = await Promise.all([
    User.findById(raw.buyerId).select("name email phone profileImage").lean(),

    User.findById(raw.sellerId)
      .select("name email phone profileImage businessName")
      .lean(),

    Listing.findById(raw.listingId)
      .select("title images location status condition isDeleted")
      .lean(),

    Payment.findOne({ orderId: raw._id })
      .sort({ createdAt: -1 })
      .select("transactionId method status amount createdAt")
      .lean(),

    Review.exists({ orderId: raw._id }),
  ]);

  const { statusHistory, ...order } = raw;

  return sendResponse(res, {
    message: "Order fetched",
    data: {
      viewerRole: role,
      order,
      timeline: statusHistory ?? [],

      // Each side only sees what it needs about the other
      buyer:
        role === "buyer"
          ? null
          : pick(buyer, ["_id", "name", "email", "phone", "profileImage"]),

      seller:
        role === "seller"
          ? null
          : role === "admin"
            ? pick(seller, [
                "_id",
                "name",
                "email",
                "phone",
                "profileImage",
                "businessName",
              ])
            : pick(seller, ["_id", "name", "profileImage", "businessName"]),

      // Handle deleted or unavailable listings using the order snapshot
      listing: {
        _id: raw.listingId,
        title: raw.listingSnapshot?.title ?? listing?.title ?? "Listing",
        images:
          listing && !listing.isDeleted
            ? listing.images
            : [raw.listingSnapshot?.image].filter(Boolean),
        location: listing?.location,
        status: listing?.status,
        condition: listing?.condition,
      },

      payment: pick(payment, [
        "transactionId",
        "method",
        "status",
        "amount",
        "createdAt",
      ]),

      actions: computeActions(order, role, Boolean(reviewed)),
    },
  });
});

/**
 * GET /orders/:id/receipt            -> JSON receipt data
 * GET /orders/:id/receipt?format=pdf -> downloadable PDF
 */
export const getOrderReceipt = asyncHandler(async (req, res) => {
  const { order, role } = await loadOrderForViewer(req.params.id, req.user);

  if (role === "seller") {
    throw new ApiError(
      403,
      "Receipts are only available to the buyer",
      null,
      "FORBIDDEN_ROLE",
    );
  }

  if (!PAID_STATES.includes(order.paymentStatus)) {
    throw new ApiError(
      409,
      "A receipt is available after the payment is completed",
      null,
      "RECEIPT_NOT_AVAILABLE",
    );
  }

  const [buyer, seller, payment] = await Promise.all([
    User.findById(order.buyerId).select("name email phone").lean(),

    User.findById(order.sellerId).select("name businessName").lean(),

    Payment.findOne({
      orderId: order._id,
      status: { $in: PAID_STATES },
    })
      .sort({ createdAt: -1 })
      .select("transactionId method status createdAt")
      .lean(),
  ]);

  const receipt = {
    receiptNo: `SAG-${String(order._id).slice(-8).toUpperCase()}`,
    orderId: order._id,
    orderDate: order.createdAt,
    paidAt: payment?.createdAt ?? null,
    buyer,
    seller,
    item: order.listingSnapshot,
    amount: order.amount,
    currency: CURRENCY,
    paymentMethod: payment?.method ?? null,
    transactionId: payment?.transactionId ?? null,
    paymentStatus: order.paymentStatus,
    orderStatus: order.status,
    shippingAddress: order.shippingAddress,
  };

  if (req.query.format === "pdf") {
    const pdf = await renderReceiptPdf(receipt);

    res.set({
      "Content-Type": "application/pdf",
      "Content-Length": String(pdf.length),
      "Content-Disposition": `attachment; filename="receipt-${receipt.receiptNo}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });

    return res.end(pdf);
  }

  return sendResponse(res, {
    message: "Receipt fetched",
    data: { receipt },
  });
});
