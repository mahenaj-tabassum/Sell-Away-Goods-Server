import { authenticate } from "./authenticate.js";
import { ROLES, SELLER_STATUS } from "../constants/roles.js";
import ApiError from "../utils/ApiError.js";

// Generic role gate. Must run after `authenticate`.
export const authorize =
  (...allowedRoles) =>
  (req, res, next) => {
    if (!req.user) {
      return next(
        new ApiError(401, "Authentication required", null, "NO_TOKEN"),
      );
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new ApiError(
          403,
          "You do not have permission to perform this action",
          null,
          "FORBIDDEN_ROLE",
        ),
      );
    }
    next();
  };

const approvedSellerGate = (req, res, next) => {
  const { role, sellerStatus } = req.user;

  // Admin can manage listings too (assignment permission table)
  if (role === ROLES.ADMIN) return next();

  if (role !== ROLES.SELLER) {
    return next(
      new ApiError(
        403,
        "Only approved sellers can perform this action",
        null,
        "FORBIDDEN_ROLE",
      ),
    );
  }

  if (sellerStatus !== SELLER_STATUS.APPROVED) {
    const message =
      sellerStatus === SELLER_STATUS.REJECTED
        ? "Your seller application was rejected"
        : "Your seller account is pending admin approval";
    return next(new ApiError(403, message, null, "SELLER_NOT_APPROVED"));
  }

  next();
};

// Each export is an array: Express runs authenticate first, then the role check.
export const requireAuth = [authenticate];
export const requireAdmin = [authenticate, authorize(ROLES.ADMIN)];
export const requireUser = [authenticate, authorize(ROLES.USER)];
export const requireBuyer = [
  authenticate,
  authorize(ROLES.USER, ROLES.SELLER, ROLES.ADMIN),
];
export const requireSeller = [
  authenticate,
  authorize(ROLES.SELLER, ROLES.ADMIN),
];
export const requireApprovedSeller = [authenticate, approvedSellerGate];
