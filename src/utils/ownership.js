import ApiError from "./ApiError.js";
import { ROLES } from "../constants/roles.js";

export const isSameId = (a, b) =>
  a != null && b != null && String(a) === String(b);

const forbidden = () =>
  new ApiError(
    403,
    "You do not have access to this resource",
    null,
    "FORBIDDEN_NOT_OWNER",
  );

// Use for resources with a single owner (a seller's listing, a buyer's review)
export const assertOwner = (ownerId, user, { allowAdmin = true } = {}) => {
  if (allowAdmin && user.role === ROLES.ADMIN) return;
  if (!isSameId(ownerId, user.id)) throw forbidden();
};

// Use for orders: only the buyer, the seller of that order, or admin
export const assertOrderParticipant = (order, user) => {
  if (user.role === ROLES.ADMIN) return;
  if (isSameId(order.buyerId, user.id) || isSameId(order.sellerId, user.id)) {
    return;
  }
  throw forbidden();
};
