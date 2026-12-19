import mongoose from "mongoose";
import Listing from "../../modules/listings/listing.model.js";
import Category from "../../modules/categories/category.model.js";
import Order from "../../modules/orders/order.model.js";
import ApiError from "../../utils/ApiError.js";
import asyncHandler from "../../utils/asyncHandler.js";
import sendResponse from "../../utils/sendResponse.js";
import { assertValidObjectId } from "../../utils/validateObjectId.js";
import { assertOwner } from "../../utils/ownership.js";
import {
  escapeRegex,
  paginationMeta,
  SORTS,
} from "../../utils/listingQuery.js";
import { LISTING_STATUS } from "../../constants/listing.js";
import {
  createListingSchema,
  updateListingSchema,
  updateImagesSchema,
  myListQuerySchema,
} from "../../validators/listing.validator.js";

// Orders in these states mean a delivery is in progress
const IN_PROGRESS_ORDER = ["confirmed", "shipped"];
// Editing these puts the listing back in the moderation queue
const RESUBMIT_STATUSES = [
  LISTING_STATUS.APPROVED,
  LISTING_STATUS.REJECTED,
  LISTING_STATUS.ACTIVE,
];

/* ---------------------------- Helpers ---------------------------- */

const assertCategoryUsable = async (categoryId) => {
  const category = await Category.findById(categoryId)
    .select("isActive")
    .lean();

  if (!category) {
    throw new ApiError(400, "Selected category does not exist", [
      { field: "categoryId", message: "Selected category does not exist" },
    ]);
  }
  if (!category.isActive) {
    throw new ApiError(400, "Selected category is not available", [
      { field: "categoryId", message: "Selected category is not available" },
    ]);
  }
};

const loadOwnListing = async (id, user, { allowDeleted = false } = {}) => {
  assertValidObjectId(id, "listing id");

  const listing = await Listing.findById(id).select("-__v").lean();
  if (!listing || (!allowDeleted && listing.isDeleted)) {
    throw new ApiError(404, "Listing not found");
  }

  // Sellers only; even an admin must use the admin routes for other people's listings
  assertOwner(listing.sellerId, user, { allowAdmin: false });
  return listing;
};

const assertNoDeliveryInProgress = async (listingId) => {
  const busy = await Order.exists({
    listingId,
    status: { $in: IN_PROGRESS_ORDER },
  });
  if (busy) {
    throw new ApiError(
      409,
      "This listing has an order in progress. Finish or cancel the order first",
      null,
      "LISTING_HAS_ACTIVE_ORDER",
    );
  }
};

const applyUpdate = async (req, res, data) => {
  const { id } = req.params;
  const current = await loadOwnListing(id, req.user);

  if (current.status === LISTING_STATUS.SOLD) {
    throw new ApiError(
      409,
      "A sold listing cannot be edited",
      null,
      "LISTING_SOLD",
    );
  }
  await assertNoDeliveryInProgress(id);
  if (data.categoryId) await assertCategoryUsable(data.categoryId);

  const resubmit = RESUBMIT_STATUSES.includes(current.status);
  const update = { $set: { ...data } };
  if (resubmit) {
    update.$set.status = LISTING_STATUS.PENDING;
    update.$set.isFeatured = false;
    update.$set.decisionSeen = true;
    update.$unset = { rejectionReason: 1 };
  }

  const listing = await Listing.findOneAndUpdate(
    {
      _id: id,
      sellerId: req.user.id,
      isDeleted: { $ne: true },
      status: { $ne: LISTING_STATUS.SOLD },
    },
    update,
    { returnDocument: "after", runValidators: true },
  )
    .select("-__v")
    .lean();

  if (!listing) {
    throw new ApiError(409, "The listing changed while updating. Try again");
  }

  return sendResponse(res, {
    message: resubmit
      ? "Listing updated and sent for admin re-approval"
      : "Listing updated successfully",
    data: { listing },
  });
};

/* ----------------------------- Handlers ----------------------------- */

export const createListing = asyncHandler(async (req, res) => {
  const data = createListingSchema.parse(req.body ?? {});
  await assertCategoryUsable(data.categoryId);

  // Guard against double clicks: same seller, title and price within a minute
  const duplicate = await Listing.exists({
    sellerId: req.user.id,
    title: data.title,
    price: data.price,
    isDeleted: { $ne: true },
    createdAt: { $gte: new Date(Date.now() - 60_000) },
  });
  if (duplicate) {
    throw new ApiError(
      409,
      "You just posted an identical listing. Please wait a minute before posting it again",
      null,
      "DUPLICATE_LISTING",
    );
  }

  // Seller and status always come from the server, never from the request
  const listing = await Listing.create({
    ...data,
    sellerId: req.user.id,
    status: LISTING_STATUS.PENDING,
  });

  return sendResponse(res, {
    statusCode: 201,
    message: "Listing created and sent for admin approval",
    data: { listing },
  });
});

export const listMyListings = asyncHandler(async (req, res) => {
  const { status, search, sort, page, limit } = myListQuerySchema.parse(
    req.query,
  );
  const sellerId = req.user.id;

  const filter = {
    sellerId,
    // Admin-removed listings stay visible so the seller can see why
    $or: [{ isDeleted: { $ne: true } }, { removedByAdmin: true }],
  };
  if (status) filter.status = status;
  if (search) filter.title = new RegExp(escapeRegex(search), "i");

  const [listings, total, countRows, unseenDecisions] = await Promise.all([
    Listing.find(filter)
      .select("-__v")
      .populate("categoryId", "name slug")
      .sort(SORTS[sort])
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Listing.countDocuments(filter),
    Listing.aggregate([
      {
        $match: {
          sellerId: new mongoose.Types.ObjectId(sellerId),
          isDeleted: { $ne: true },
        },
      },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Listing.countDocuments({ sellerId, decisionSeen: false }),
  ]);

  const counts = { pending: 0, approved: 0, rejected: 0, sold: 0, active: 0 };
  for (const row of countRows) counts[row._id] = row.count;

  return sendResponse(res, {
    message: "Your listings fetched",
    data: { listings, counts, unseenDecisions },
    meta: paginationMeta(page, limit, total),
  });
});

export const getMyListing = asyncHandler(async (req, res) => {
  const listing = await loadOwnListing(req.params.id, req.user, {
    allowDeleted: true,
  });
  const category = await Category.findById(listing.categoryId)
    .select("name slug")
    .lean();

  return sendResponse(res, {
    message: "Listing fetched",
    data: { listing: { ...listing, category } },
  });
});

export const markDecisionsSeen = asyncHandler(async (req, res) => {
  await Listing.updateMany(
    { sellerId: req.user.id, decisionSeen: false },
    { $set: { decisionSeen: true } },
    { timestamps: false },
  );
  return sendResponse(res, { message: "Notifications marked as seen" });
});

export const updateListing = asyncHandler(async (req, res) => {
  const data = updateListingSchema.parse(req.body ?? {});
  return applyUpdate(req, res, data);
});

export const updateListingImages = asyncHandler(async (req, res) => {
  const data = updateImagesSchema.parse(req.body ?? {});
  return applyUpdate(req, res, data);
});

export const deleteListing = asyncHandler(async (req, res) => {
  const { id } = req.params;
  await loadOwnListing(id, req.user);
  await assertNoDeliveryInProgress(id);

  // Soft delete: the document stays, so orders and reviews keep their history
  const result = await Listing.updateOne(
    { _id: id, sellerId: req.user.id, isDeleted: { $ne: true } },
    { $set: { isDeleted: true, isFeatured: false } },
  );
  if (result.modifiedCount === 0) throw new ApiError(404, "Listing not found");

  return sendResponse(res, { message: "Listing deleted successfully" });
});
