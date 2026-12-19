import Review from "../../modules/reviews/review.model.js";
import Order from "../../modules/orders/order.model.js";
import Listing from "../../modules/listings/listing.model.js";
import User from "../../modules/users/user.model.js";
import ApiError from "../../utils/ApiError.js";
import asyncHandler from "../../utils/asyncHandler.js";
import sendResponse from "../../utils/sendResponse.js";
import { assertValidObjectId } from "../../utils/validateObjectId.js";
import { isSameId } from "../../utils/ownership.js";
import {
  cleanQuery,
  escapeRegex,
  paginationMeta,
} from "../../utils/listingQuery.js";
import {
  getRatingSummary,
  getSellerRatingSummary,
  getListingRatingSummary,
} from "../../utils/reviewStats.js";
import { ROLES } from "../../constants/roles.js";
import { ORDER_STATUS } from "../../constants/order.js";
import {
  createReviewSchema,
  reviewListQuerySchema,
  adminReviewsQuerySchema,
} from "../../validators/review.validator.js";

const REVIEW_SORTS = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  highest: { rating: -1, createdAt: -1, _id: -1 },
  lowest: { rating: 1, createdAt: -1, _id: -1 },
};

// Public pages never show the reviewer's email
const REVIEWER_PUBLIC = { path: "reviewerId", select: "name profileImage" };

const fetchPage = async (filter, { sort, page, limit }, populate) => {
  const [reviews, total] = await Promise.all([
    Review.find(filter)
      .select("-__v")
      .populate(populate)
      .sort(REVIEW_SORTS[sort])
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Review.countDocuments(filter),
  ]);
  return { reviews, meta: paginationMeta(page, limit, total) };
};

/* ------------------------------ Create ------------------------------ */

export const createReview = asyncHandler(async (req, res) => {
  const { orderId, rating, comment } = createReviewSchema.parse(req.body ?? {});

  // Seller, listing and reviewer always come from the order, never from the request
  const order = await Order.findById(orderId)
    .select("buyerId sellerId listingId status")
    .lean();
  if (!order) throw new ApiError(404, "Order not found");

  if (!isSameId(order.buyerId, req.user.id)) {
    throw new ApiError(
      403,
      "You can only review your own orders",
      null,
      "FORBIDDEN_NOT_OWNER",
    );
  }

  if (order.status !== ORDER_STATUS.DELIVERED) {
    throw new ApiError(
      409,
      "You can review an order only after it is delivered",
      null,
      "ORDER_NOT_DELIVERED",
    );
  }

  const alreadyReviewed = await Review.exists({ orderId });
  if (alreadyReviewed) {
    throw new ApiError(
      409,
      "You have already reviewed this order",
      null,
      "REVIEW_ALREADY_EXISTS",
    );
  }

  try {
    const review = await Review.create({
      orderId,
      reviewerId: req.user.id,
      sellerId: order.sellerId,
      listingId: order.listingId,
      rating,
      ...(comment && { comment }),
    });

    return sendResponse(res, {
      statusCode: 201,
      message: "Thank you! Your review was submitted",
      data: {
        review,
        sellerRatings: await getSellerRatingSummary(order.sellerId),
      },
    });
  } catch (err) {
    // Two identical requests arrived together; the unique index on orderId let only one in
    if (err.code === 11000) {
      throw new ApiError(
        409,
        "You have already reviewed this order",
        null,
        "REVIEW_ALREADY_EXISTS",
      );
    }
    throw err;
  }
});

/* ------------------------------ Public ------------------------------ */

export const getSellerReviews = asyncHandler(async (req, res) => {
  const { sellerId } = req.params;
  assertValidObjectId(sellerId, "seller id");
  const { rating, ...options } = reviewListQuerySchema.parse(
    cleanQuery(req.query),
  );

  const seller = await User.findOne({ _id: sellerId, role: ROLES.SELLER })
    .select("name profileImage businessName")
    .lean();
  if (!seller) throw new ApiError(404, "Seller not found");

  const filter = { sellerId, ...(rating && { rating }) };

  const [{ reviews, meta }, ratings] = await Promise.all([
    fetchPage(filter, options, [
      REVIEWER_PUBLIC,
      { path: "listingId", select: "title images" },
    ]),
    getSellerRatingSummary(sellerId), // not affected by the rating filter
  ]);

  return sendResponse(res, {
    message: "Seller reviews fetched",
    data: { seller, ratings, reviews },
    meta,
  });
});

export const getListingReviews = asyncHandler(async (req, res) => {
  const { listingId } = req.params;
  assertValidObjectId(listingId, "listing id");
  const { rating, ...options } = reviewListQuerySchema.parse(
    cleanQuery(req.query),
  );

  // Not the public-visibility filter: a sold listing must keep showing its reviews
  const exists = await Listing.exists({ _id: listingId });
  if (!exists) throw new ApiError(404, "Listing not found");

  const filter = { listingId, ...(rating && { rating }) };

  const [{ reviews, meta }, ratings] = await Promise.all([
    fetchPage(filter, options, REVIEWER_PUBLIC),
    getListingRatingSummary(listingId),
  ]);

  return sendResponse(res, {
    message: "Listing reviews fetched",
    data: { ratings, reviews },
    meta,
  });
});

/* ----------------------------- My reviews ----------------------------- */

export const listMyReviews = asyncHandler(async (req, res) => {
  const { rating, ...options } = reviewListQuerySchema.parse(
    cleanQuery(req.query),
  );

  const filter = { reviewerId: req.user.id, ...(rating && { rating }) };

  const { reviews, meta } = await fetchPage(filter, options, [
    { path: "sellerId", select: "name profileImage businessName" },
    { path: "listingId", select: "title images" },
  ]);

  return sendResponse(res, {
    message: "Your reviews fetched",
    data: { reviews },
    meta,
  });
});

/* ------------------------------ Admin ------------------------------ */

export const listAdminReviews = asyncHandler(async (req, res) => {
  const { search, rating, sellerId, ...options } =
    adminReviewsQuerySchema.parse(cleanQuery(req.query));

  const filter = {};
  if (rating) filter.rating = rating;
  if (sellerId) filter.sellerId = sellerId;

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    const userIds = await User.find({
      $or: [{ name: regex }, { email: regex }],
    }).distinct("_id");
    filter.$or = [
      { comment: regex },
      { reviewerId: { $in: userIds } },
      { sellerId: { $in: userIds } },
    ];
  }

  const [{ reviews, meta }, platform] = await Promise.all([
    fetchPage(filter, options, [
      { path: "reviewerId", select: "name email profileImage" },
      { path: "sellerId", select: "name email businessName" },
      { path: "listingId", select: "title" },
    ]),
    getRatingSummary(), // platform-wide, not affected by the filters
  ]);

  return sendResponse(res, {
    message: "Reviews fetched",
    data: { reviews, summary: platform },
    meta,
  });
});

export const deleteReview = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "review id");

  const review = await Review.findByIdAndDelete(id)
    .select("sellerId listingId")
    .lean();
  if (!review) throw new ApiError(404, "Review not found");

  return sendResponse(res, {
    message: "Review removed",
    data: { sellerRatings: await getSellerRatingSummary(review.sellerId) },
  });
});
