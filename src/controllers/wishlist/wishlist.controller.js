import User from "../../modules/users/user.model.js";
import Listing from "../../modules/listings/listing.model.js";
import ApiError from "../../utils/ApiError.js";
import asyncHandler from "../../utils/asyncHandler.js";
import sendResponse from "../../utils/sendResponse.js";
import { assertValidObjectId } from "../../utils/validateObjectId.js";
import {
  buildPublicFilter,
  paginationMeta,
  PUBLIC_SELECT,
} from "../../utils/listingQuery.js";
import { LISTING_STATUS } from "../../constants/listing.js";
import { wishlistQuerySchema } from "../../validators/wishlist.validator.js";

const getWishlistIds = async (userId) => {
  const user = await User.findById(userId).select("wishlist").lean();
  return user?.wishlist ?? [];
};

/* ------------------------------ Read ------------------------------ */

export const getWishlist = asyncHandler(async (req, res) => {
  const { page, limit } = wishlistQuerySchema.parse(req.query);

  // Newest saved first
  const ids = [...(await getWishlistIds(req.user.id))].reverse();
  const pageIds = ids.slice((page - 1) * limit, page * limit);

  const found = await Listing.find({ _id: { $in: pageIds } })
    .select(`${PUBLIC_SELECT} status isDeleted`)
    .populate([
      { path: "categoryId", select: "name slug isActive" },
      { path: "sellerId", select: "name profileImage businessName isBanned" },
    ])
    .lean();

  const byId = new Map(found.map((listing) => [String(listing._id), listing]));

  // Listings removed from the database completely are cleaned out of the wishlist
  const missing = pageIds.filter((id) => !byId.has(String(id)));
  if (missing.length > 0) {
    await User.updateOne(
      { _id: req.user.id },
      { $pull: { wishlist: { $in: missing } } },
      { timestamps: false },
    );
  }

  const listings = pageIds
    .map((id) => byId.get(String(id)))
    .filter(Boolean)
    .map(({ isDeleted, categoryId, sellerId, ...listing }) => ({
      ...listing,
      isAvailable:
        listing.status === LISTING_STATUS.APPROVED &&
        !isDeleted &&
        Boolean(categoryId?.isActive) &&
        !sellerId?.isBanned,
      categoryId: categoryId && {
        _id: categoryId._id,
        name: categoryId.name,
        slug: categoryId.slug,
      },
      sellerId: sellerId && {
        _id: sellerId._id,
        name: sellerId.name,
        profileImage: sellerId.profileImage,
        businessName: sellerId.businessName,
      },
    }));

  return sendResponse(res, {
    message: "Wishlist fetched",
    data: { listings },
    meta: paginationMeta(page, limit, ids.length - missing.length),
  });
});

export const getWishlistIdList = asyncHandler(async (req, res) => {
  const ids = (await getWishlistIds(req.user.id)).map(String);

  return sendResponse(res, {
    message: "Wishlist ids fetched",
    data: { ids, count: ids.length },
  });
});

export const checkWishlist = asyncHandler(async (req, res) => {
  const { listingId } = req.params;
  assertValidObjectId(listingId, "listing id");

  const saved = await User.exists({ _id: req.user.id, wishlist: listingId });

  return sendResponse(res, {
    message: "Wishlist status fetched",
    data: { listingId, isSaved: Boolean(saved) },
  });
});

/* ----------------------------- Change ----------------------------- */

export const addToWishlist = asyncHandler(async (req, res) => {
  const { listingId } = req.params;
  assertValidObjectId(listingId, "listing id");

  // Only listings visible on the marketplace can be saved
  const visible = await Listing.exists({
    ...(await buildPublicFilter()),
    _id: listingId,
  });
  if (!visible) throw new ApiError(404, "Listing not found");

  // Atomic: the filter itself rejects a listing that is already saved
  const result = await User.updateOne(
    { _id: req.user.id, wishlist: { $ne: listingId } },
    { $addToSet: { wishlist: listingId } },
    { timestamps: false },
  );

  if (result.modifiedCount === 0) {
    throw new ApiError(
      409,
      "This listing is already in your wishlist",
      null,
      "ALREADY_IN_WISHLIST",
    );
  }

  const count = (await getWishlistIds(req.user.id)).length;

  return sendResponse(res, {
    statusCode: 201,
    message: "Added to wishlist",
    data: { listingId, isSaved: true, count },
  });
});

export const removeFromWishlist = asyncHandler(async (req, res) => {
  const { listingId } = req.params;
  assertValidObjectId(listingId, "listing id");

  // No listing check here: a deleted or sold listing can always be removed
  const result = await User.updateOne(
    { _id: req.user.id, wishlist: listingId },
    { $pull: { wishlist: listingId } },
    { timestamps: false },
  );

  if (result.modifiedCount === 0) {
    throw new ApiError(
      404,
      "This listing is not in your wishlist",
      null,
      "NOT_IN_WISHLIST",
    );
  }

  const count = (await getWishlistIds(req.user.id)).length;

  return sendResponse(res, {
    message: "Removed from wishlist",
    data: { listingId, isSaved: false, count },
  });
});
