import Order from "../modules/orders/order.model.js";
import ApiError from "./ApiError.js";
import { isSameId } from "./ownership.js";
import { OPEN_REFUND_STATES } from "../constants/order.js";

export const historyEntry = (status) => ({ status, at: new Date() });

export const ORDER_SORTS = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  amount_desc: { amount: -1, _id: -1 },
  amount_asc: { amount: 1, _id: 1 },
};

// Day boundaries use Bangladesh time (UTC+6)
export const buildDateRange = (from, to) => {
  if (!from && !to) return undefined;
  const range = {};
  if (from) range.$gte = new Date(`${from}T00:00:00.000+06:00`);
  if (to) range.$lte = new Date(`${to}T23:59:59.999+06:00`);
  return range;
};

// Called when a conditional update matched nothing: finds out why and throws
export const throwOrderUpdateError = async (
  id,
  { userId, party, action, checkRefund = false },
) => {
  const order = await Order.findById(id)
    .select("buyerId sellerId status paymentStatus refundRequest")
    .lean();
  if (!order) throw new ApiError(404, "Order not found");

  if (party && !isSameId(order[`${party}Id`], userId)) {
    throw new ApiError(
      403,
      "You do not have access to this resource",
      null,
      "FORBIDDEN_NOT_OWNER",
    );
  }

  if (checkRefund && OPEN_REFUND_STATES.includes(order.refundRequest?.status)) {
    throw new ApiError(
      409,
      "A refund request is pending for this order",
      null,
      "REFUND_PENDING",
    );
  }

  throw new ApiError(
    409,
    `This order cannot be ${action} right now (status: ${order.status}, payment: ${order.paymentStatus})`,
    null,
    "INVALID_ORDER_STATE",
  );
};
