import Notification from "../modules/notifications/notification.model.js";
import Order from "../modules/orders/order.model.js";
import { NOTIFICATION_TYPE as T } from "../constants/notification.js";
import { CURRENCY } from "../constants/order.js";

/* ----------------------------- Helpers ----------------------------- */

const str = (value) => (value == null ? null : String(value));
const clip = (text, max) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;
const money = (amount) =>
  `${CURRENCY} ${Number(amount).toLocaleString("en-US")}`;
const itemTitle = (order) => order.listingSnapshot?.title ?? "your item";
const orderData = (order) => ({
  orderId: str(order._id),
  listingId: str(order.listingId),
});
const buyerOrderLink = (order) => `/dashboard/user/orders/${order._id}`;

/**
 * Core writer. It NEVER throws: a failed notification must not break the
 * payment, approval or status change that triggered it.
 */
export const notify = async (
  userId,
  { type, title, message, link = null, data = null },
) => {
  if (!userId) return null;
  try {
    return await Notification.create({
      userId,
      type,
      title: clip(title, 120),
      message: clip(message, 1000),
      link,
      data,
    });
  } catch (err) {
    console.error(`⚠️  Notification "${type}" failed:`, err.message);
    return null;
  }
};

/* ------------------------- Seller application ------------------------- */

export const notifySellerApplicationDecision = ({
  userId,
  approved,
  reason,
}) =>
  approved
    ? notify(userId, {
        type: T.SELLER_APPLICATION_APPROVED,
        title: "Seller application approved",
        message:
          "Congratulations! Your seller account is approved. You can now create listings and start selling.",
        link: "/dashboard/seller",
      })
    : notify(userId, {
        type: T.SELLER_APPLICATION_REJECTED,
        title: "Seller application rejected",
        message: reason
          ? `Your seller application was not approved. Reason: ${reason}`
          : "Your seller application was not approved.",
        link: "/dashboard/user/become-seller",
      });

/* ------------------------------ Listings ------------------------------ */

export const notifyListingDecision = (listing, approved) =>
  approved
    ? notify(listing.sellerId, {
        type: T.LISTING_APPROVED,
        title: "Listing approved",
        message: `"${listing.title}" is approved and now visible on the marketplace.`,
        link: `/listings/${listing._id}`,
        data: { listingId: str(listing._id) },
      })
    : notify(listing.sellerId, {
        type: T.LISTING_REJECTED,
        title: "Listing rejected",
        message: `"${listing.title}" was rejected.${
          listing.rejectionReason ? ` Reason: ${listing.rejectionReason}` : ""
        } Edit it and it will be reviewed again.`,
        link: `/dashboard/seller/listings/${listing._id}/edit`,
        data: { listingId: str(listing._id) },
      });

export const notifyListingRemoved = (listing) =>
  notify(listing.sellerId, {
    type: T.LISTING_REMOVED,
    title: "Listing removed by admin",
    message: `"${listing.title}" was removed from the marketplace.${
      listing.removalReason ? ` Reason: ${listing.removalReason}` : ""
    }`,
    link: "/dashboard/seller/listings",
    data: { listingId: str(listing._id) },
  });

/* --------------------------- Orders & payments --------------------------- */

// Called once, right after the payment is confirmed server-side
export const notifyPaymentConfirmed = (order, closedBuyerIds = []) =>
  Promise.all([
    notify(order.buyerId, {
      type: T.PAYMENT_SUCCESS,
      title: "Payment successful",
      message: `Your payment of ${money(order.amount)} for "${itemTitle(order)}" was received. The seller will ship it soon.`,
      link: buyerOrderLink(order),
      data: orderData(order),
    }),
    notify(order.sellerId, {
      type: T.ORDER_RECEIVED,
      title: "New order received",
      message: `You have a new paid order for "${itemTitle(order)}" (${money(order.amount)}). Please ship it.`,
      link: "/dashboard/seller/sales",
      data: orderData(order),
    }),
    // Other buyers whose open order was closed because this item sold
    ...closedBuyerIds.map((buyerId) =>
      notify(buyerId, {
        type: T.ORDER_CLOSED,
        title: "Item no longer available",
        message: `"${itemTitle(order)}" was sold to another buyer, so your open order was cancelled.`,
        link: "/dashboard/user/orders",
        data: { listingId: str(order.listingId) },
      }),
    ),
  ]);

export const notifyOrderShipped = (order) =>
  notify(order.buyerId, {
    type: T.ORDER_SHIPPED,
    title: "Your order has been shipped",
    message: `"${itemTitle(order)}" is on its way. Mark it as delivered once you receive it.`,
    link: buyerOrderLink(order),
    data: orderData(order),
  });

export const notifyOrderDelivered = (order) =>
  notify(order.sellerId, {
    type: T.ORDER_DELIVERED,
    title: "Order delivered",
    message: `The buyer confirmed delivery of "${itemTitle(order)}".`,
    link: "/dashboard/seller/sales",
    data: orderData(order),
  });

export const notifyRefundRequested = (order) =>
  notify(order.sellerId, {
    type: T.REFUND_REQUESTED,
    title: "Refund requested",
    message: `The buyer asked for a refund on "${itemTitle(order)}". An admin will review it, so hold the shipment until then.`,
    link: "/dashboard/seller/sales",
    data: orderData(order),
  });

export const notifyRefundDecision = (order, approved) => {
  if (!approved) {
    return notify(order.buyerId, {
      type: T.REFUND_REJECTED,
      title: "Refund request rejected",
      message: `Your refund request for "${itemTitle(order)}" was rejected.${
        order.refundRequest?.adminNote
          ? ` Reason: ${order.refundRequest.adminNote}`
          : ""
      }`,
      link: buyerOrderLink(order),
      data: orderData(order),
    });
  }

  return Promise.all([
    notify(order.buyerId, {
      type: T.REFUND_APPROVED,
      title: "Refund approved",
      message: `Your refund of ${money(order.amount)} for "${itemTitle(order)}" was approved and returned to your payment method.`,
      link: buyerOrderLink(order),
      data: orderData(order),
    }),
    notify(order.sellerId, {
      type: T.REFUND_APPROVED,
      title: "Order refunded",
      message: `The order for "${itemTitle(order)}" was refunded by an admin. Do not ship it.`,
      link: "/dashboard/seller/sales",
      data: orderData(order),
    }),
  ]);
};

// Payment arrived but the item was gone, so it was returned automatically
export const notifyAutoRefund = async (orderId) => {
  try {
    const order = await Order.findById(orderId)
      .select("buyerId amount listingId listingSnapshot")
      .lean();
    if (!order) return null;

    return notify(order.buyerId, {
      type: T.REFUND_AUTO,
      title: "Payment refunded",
      message: `"${itemTitle(order)}" became unavailable while you were paying, so ${money(order.amount)} was refunded automatically.`,
      link: "/dashboard/user/orders",
      data: orderData(order),
    });
  } catch (err) {
    console.error("⚠️  Auto-refund notification failed:", err.message);
    return null;
  }
};

/* ------------------------------- Account ------------------------------- */

const ACCOUNT_COPY = {
  banned: {
    type: T.ACCOUNT_BANNED,
    title: "Account banned",
    message:
      "Your account was banned by an admin. Contact support if you think this is a mistake.",
    link: null,
  },
  unbanned: {
    type: T.ACCOUNT_UNBANNED,
    title: "Account restored",
    message: "Your account was reactivated. You can use Sell Away Goods again.",
    link: "/dashboard",
  },
  promoted: {
    type: T.ACCOUNT_PROMOTED,
    title: "You are now a seller",
    message:
      "An admin promoted your account to seller. You can create listings now.",
    link: "/dashboard/seller",
  },
};

export const notifyAccountStatus = (userId, status) =>
  notify(userId, ACCOUNT_COPY[status]);
