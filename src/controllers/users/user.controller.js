import User from "../../modules/users/user.model.js";
import Order from "../../modules/orders/order.model.js";
import SellerApplication from "../../modules/sellerApplications/sellerApplication.model.js";
import ApiError from "../../utils/ApiError.js";
import asyncHandler from "../../utils/asyncHandler.js";
import sendResponse from "../../utils/sendResponse.js";
import { assertValidObjectId } from "../../utils/validateObjectId.js";
import { notifyAccountStatus } from "../../services/notification.service.js";
import { ROLES, SELLER_STATUS } from "../../constants/roles.js";
import {
  updateProfileSchema,
  listUsersQuerySchema,
  promoteToSellerSchema,
} from "../../validators/user.validator.js";

const SELLER_ONLY_FIELDS = ["businessName", "businessDescription"];

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/* ------------------------- Own profile ------------------------- */

export const getMyProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id).select("-__v").lean();
  if (!user) throw new ApiError(404, "User not found");

  return sendResponse(res, { message: "Profile fetched", data: { user } });
});

export const updateMyProfile = asyncHandler(async (req, res) => {
  const data = updateProfileSchema.parse(req.body ?? {});

  const touchesSellerFields = SELLER_ONLY_FIELDS.some((key) => key in data);
  if (touchesSellerFields && req.user.role !== ROLES.SELLER) {
    throw new ApiError(
      403,
      "Only seller accounts can update business information",
      null,
      "FORBIDDEN_ROLE",
    );
  }

  // The id always comes from the verified token, never from the request
  const user = await User.findByIdAndUpdate(
    req.user.id,
    { $set: data },
    { returnDocument: "after", runValidators: true },
  )
    .select("-__v")
    .lean();

  if (!user) throw new ApiError(404, "User not found");

  return sendResponse(res, {
    message: "Profile updated successfully",
    data: { user },
  });
});

/* --------------------------- Admin --------------------------- */

export const listUsers = asyncHandler(async (req, res) => {
  const { search, role, sellerStatus, isBanned, page, limit } =
    listUsersQuerySchema.parse(req.query);

  const filter = {};
  if (role) filter.role = role;
  if (sellerStatus) filter.sellerStatus = sellerStatus;
  if (isBanned !== undefined) filter.isBanned = isBanned;
  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    filter.$or = [{ name: regex }, { email: regex }];
  }

  const [users, total] = await Promise.all([
    User.find(filter)
      .select("-wishlist -__v")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ]);

  return sendResponse(res, {
    message: "Users fetched",
    data: { users },
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
});

export const getUserById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "user id");

  const [user, orders, ordersCount, latestApplication] = await Promise.all([
    User.findById(id).select("-__v").lean(),
    Order.find({ buyerId: id })
      .sort({ createdAt: -1 })
      .limit(10)
      .select("listingSnapshot amount status paymentStatus createdAt")
      .lean(),
    Order.countDocuments({ buyerId: id }),
    SellerApplication.findOne({ userId: id }).sort({ createdAt: -1 }).lean(),
  ]);

  if (!user) throw new ApiError(404, "User not found");

  return sendResponse(res, {
    message: "User details fetched",
    data: { user, orders, ordersCount, latestApplication },
  });
});

const setBanState = (shouldBan) =>
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    assertValidObjectId(id, "user id");

    if (id === req.user.id) {
      throw new ApiError(
        400,
        "You cannot change the ban status of your own account",
      );
    }

    const target = await User.findById(id).select("role isBanned").lean();
    if (!target) throw new ApiError(404, "User not found");

    if (target.role === ROLES.ADMIN) {
      throw new ApiError(
        403,
        "Admin accounts cannot be banned",
        null,
        "FORBIDDEN_ROLE",
      );
    }

    if (Boolean(target.isBanned) === shouldBan) {
      throw new ApiError(
        409,
        shouldBan ? "User is already banned" : "User is not banned",
      );
    }

    const user = await User.findByIdAndUpdate(
      id,
      { $set: { isBanned: shouldBan } },
      { returnDocument: "after" },
    )
      .select("name email role sellerStatus isBanned")
      .lean();

    await notifyAccountStatus(user._id, shouldBan ? "banned" : "unbanned");

    return sendResponse(res, {
      message: shouldBan
        ? "User banned successfully"
        : "User unbanned successfully",
      data: { user },
    });
  });

export const banUser = setBanState(true);
export const unbanUser = setBanState(false);

export const promoteToSeller = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "user id");

  const business = promoteToSellerSchema.parse(req.body ?? {});

  const target = await User.findById(id)
    .select("role sellerStatus isBanned")
    .lean();
  if (!target) throw new ApiError(404, "User not found");

  if (target.role === ROLES.ADMIN) {
    throw new ApiError(400, "Admin accounts cannot be promoted to seller");
  }
  // Only an APPROVED seller is blocked. A seller who registered with
  // "I want to Sell" but is still pending (or was rejected) can be approved here,
  // so the admin is never stuck when no document was submitted.
  if (
    target.role === ROLES.SELLER &&
    target.sellerStatus === SELLER_STATUS.APPROVED
  ) {
    throw new ApiError(409, "This account is already an approved seller");
  }
  if (target.isBanned) {
    throw new ApiError(400, "Unban this user before promoting");
  }

  const user = await User.findByIdAndUpdate(
    id,
    {
      $set: {
        role: ROLES.SELLER,
        sellerStatus: SELLER_STATUS.APPROVED,
        ...business,
      },
    },
    { returnDocument: "after", runValidators: true },
  )
    .select(
      "name email role sellerStatus businessName businessDescription isBanned",
    )
    .lean();

  // Close any open application so it does not stay "pending" forever
  await SellerApplication.updateMany(
    { userId: id, status: "pending" },
    {
      $set: {
        status: "approved",
        reviewedBy: req.user.id,
        reviewedAt: new Date(),
      },
    },
  );

  await notifyAccountStatus(user._id, "promoted");

  return sendResponse(res, {
    message: "User promoted to seller successfully",
    data: { user },
  });
});
