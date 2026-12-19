import mongoose from "mongoose";
import Listing from "../../modules/listings/listing.model.js";
import User from "../../modules/users/user.model.js";
import ApiError from "../../utils/ApiError.js";
import asyncHandler from "../../utils/asyncHandler.js";
import sendResponse from "../../utils/sendResponse.js";
import { assertValidObjectId } from "../../utils/validateObjectId.js";
import {
  escapeRegex,
  paginationMeta,
  SORTS,
} from "../../utils/listingQuery.js";
import {
  notifyListingDecision,
  notifyListingRemoved,
} from "../../services/notification.service.js";
import { LISTING_STATUS } from "../../constants/listing.js";
import {
  adminListQuerySchema,
  reasonSchema,
} from "../../validators/listing.validator.js";

const NOT_DELETED = { $ne: true };

const loadForError = async (id) => {
  const listing = await Listing.findById(id)
    .select("status isDeleted isFeatured")
    .lean();
  if (!listing) throw new ApiError(404, "Listing not found");
  return listing;
};

/* ------------------------------ Read ------------------------------ */

export const listAdminListings = asyncHandler(async (req, res) => {
  const {
    status,
    search,
    categoryId,
    sellerId,
    isFeatured,
    isDeleted,
    sort,
    page,
    limit,
  } = adminListQuerySchema.parse(req.query);

  // isFeatured and isDeleted are already real booleans (or undefined) here,
  // because the validator converts the query strings
  const filter = { isDeleted: isDeleted ? true : NOT_DELETED };
  if (status) filter.status = status;
  if (categoryId) filter.categoryId = categoryId;
  if (sellerId) filter.sellerId = sellerId;
  if (isFeatured !== undefined) filter.isFeatured = isFeatured;

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    const sellerIds = await User.find({
      $or: [{ name: regex }, { email: regex }],
    }).distinct("_id");
    filter.$or = [{ title: regex }, { sellerId: { $in: sellerIds } }];
  }

  const [listings, total, countRows] = await Promise.all([
    Listing.find(filter)
      .select("-description -__v")
      .populate("categoryId", "name slug")
      .populate("sellerId", "name email profileImage businessName")
      .sort(SORTS[sort])
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Listing.countDocuments(filter),
    Listing.aggregate([
      { $match: { isDeleted: NOT_DELETED } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
  ]);

  const counts = { pending: 0, approved: 0, rejected: 0, sold: 0, active: 0 };
  for (const row of countRows) counts[row._id] = row.count;

  return sendResponse(res, {
    message: "Listings fetched",
    data: { listings, counts },
    meta: paginationMeta(page, limit, total),
  });
});

export const getAdminListing = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "listing id");

  const listing = await Listing.findById(id)
    .select("-__v")
    .populate("categoryId", "name slug isActive")
    .populate(
      "sellerId",
      "name email phone profileImage businessName sellerStatus isBanned",
    )
    .populate("reviewedBy", "name email")
    .lean();
  if (!listing) throw new ApiError(404, "Listing not found");

  return sendResponse(res, { message: "Listing fetched", data: { listing } });
});

/* ---------------------------- Moderation ---------------------------- */

export const approveListing = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "listing id");

  const listing = await Listing.findOneAndUpdate(
    {
      _id: id,
      isDeleted: NOT_DELETED,
      status: { $in: [LISTING_STATUS.PENDING, LISTING_STATUS.REJECTED] },
    },
    {
      $set: {
        status: LISTING_STATUS.APPROVED,
        reviewedBy: req.user.id,
        reviewedAt: new Date(),
        decisionSeen: false,
      },
      $unset: { rejectionReason: 1 },
    },
    { returnDocument: "after" },
  )
    .select("-__v")
    .lean();

  if (!listing) {
    const current = await loadForError(id);
    throw new ApiError(
      409,
      current.isDeleted
        ? "This listing was removed"
        : `A ${current.status} listing cannot be approved`,
      null,
      "INVALID_LISTING_STATE",
    );
  }

  await notifyListingDecision(listing, true);

  return sendResponse(res, {
    message: "Listing approved. It is now public",
    data: { listing },
  });
});

export const rejectListing = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "listing id");
  const { reason } = reasonSchema.parse(req.body ?? {});

  const listing = await Listing.findOneAndUpdate(
    {
      _id: id,
      isDeleted: NOT_DELETED,
      status: { $in: [LISTING_STATUS.PENDING, LISTING_STATUS.APPROVED] },
    },
    {
      $set: {
        status: LISTING_STATUS.REJECTED,
        rejectionReason: reason,
        isFeatured: false,
        reviewedBy: req.user.id,
        reviewedAt: new Date(),
        decisionSeen: false,
      },
    },
    { returnDocument: "after" },
  )
    .select("-__v")
    .lean();

  if (!listing) {
    const current = await loadForError(id);
    throw new ApiError(
      409,
      current.isDeleted
        ? "This listing was removed"
        : `A ${current.status} listing cannot be rejected`,
      null,
      "INVALID_LISTING_STATE",
    );
  }

  await notifyListingDecision(listing, false);

  return sendResponse(res, { message: "Listing rejected", data: { listing } });
});

export const featureListing = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "listing id");

  const listing = await Listing.findOneAndUpdate(
    {
      _id: id,
      isDeleted: NOT_DELETED,
      status: LISTING_STATUS.APPROVED,
      isFeatured: { $ne: true },
    },
    { $set: { isFeatured: true } },
    { returnDocument: "after", timestamps: false },
  )
    .select("-__v")
    .lean();

  if (!listing) {
    const current = await loadForError(id);
    let message = "Listing is already featured";
    if (current.isDeleted) message = "This listing was removed";
    else if (current.status !== LISTING_STATUS.APPROVED) {
      message = "Only approved listings can be featured";
    }
    throw new ApiError(409, message, null, "INVALID_LISTING_STATE");
  }

  return sendResponse(res, {
    message: "Listing is now featured",
    data: { listing },
  });
});

export const unfeatureListing = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "listing id");

  const listing = await Listing.findOneAndUpdate(
    { _id: id, isFeatured: true },
    { $set: { isFeatured: false } },
    { returnDocument: "after", timestamps: false },
  )
    .select("-__v")
    .lean();

  if (!listing) {
    await loadForError(id);
    throw new ApiError(
      409,
      "Listing is not featured",
      null,
      "INVALID_LISTING_STATE",
    );
  }

  return sendResponse(res, {
    message: "Listing removed from featured",
    data: { listing },
  });
});

// Takes an inappropriate listing off the marketplace. Orders are not touched.
export const removeListing = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "listing id");
  const { reason } = reasonSchema.parse(req.body ?? {});

  const listing = await Listing.findOneAndUpdate(
    { _id: id, isDeleted: NOT_DELETED },
    {
      $set: {
        isDeleted: true,
        removedByAdmin: true,
        removalReason: reason,
        isFeatured: false,
        reviewedBy: req.user.id,
        reviewedAt: new Date(),
        decisionSeen: false,
      },
    },
    { returnDocument: "after" },
  )
    .select("-__v")
    .lean();

  if (!listing) {
    await loadForError(id);
    throw new ApiError(409, "This listing was already removed");
  }

  await notifyListingRemoved(listing);

  return sendResponse(res, {
    message: "Listing removed from the marketplace",
    data: { listing },
  });
});
