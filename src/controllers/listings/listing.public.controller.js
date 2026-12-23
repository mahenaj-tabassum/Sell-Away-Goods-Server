import Listing from "../../modules/listings/listing.model.js";
import Category from "../../modules/categories/category.model.js";
import ApiError from "../../utils/ApiError.js";
import asyncHandler from "../../utils/asyncHandler.js";
import sendResponse from "../../utils/sendResponse.js";
import { assertValidObjectId } from "../../utils/validateObjectId.js";
import {
  buildPublicFilter,
  buildSearchFilter,
  cleanQuery,
  resolveCategoryId,
  paginationMeta,
  PUBLIC_SELECT,
  PUBLIC_POPULATE,
  SORTS,
} from "../../utils/listingQuery.js";
import {
  publicListQuerySchema,
  featuredQuerySchema,
} from "../../validators/listing.validator.js";

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

const fetchPage = async (filter, sort, page, limit) => {
  const [listings, total] = await Promise.all([
    Listing.find(filter)
      .select(PUBLIC_SELECT)
      .populate(PUBLIC_POPULATE)
      .sort(SORTS[sort])
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Listing.countDocuments(filter),
  ]);
  return { listings, meta: paginationMeta(page, limit, total) };
};

export const listPublicListings = asyncHandler(async (req, res) => {
  const query = publicListQuerySchema.parse(cleanQuery(req.query));
  const { sort, page, limit } = query;

  const categoryId = await resolveCategoryId(query);

  // Unknown or inactive category slug: nothing can match
  if (categoryId === null) {
    return sendResponse(res, {
      message: "Listings fetched",
      data: { listings: [] },
      meta: paginationMeta(page, limit, 0),
    });
  }

  const filter = {
    ...(await buildPublicFilter({ categoryId })),
    ...buildSearchFilter(query),
  };
  const { listings, meta } = await fetchPage(filter, sort, page, limit);

  return sendResponse(res, {
    message: "Listings fetched",
    data: { listings },
    meta,
  });
});

export const getFeaturedListings = asyncHandler(async (req, res) => {
  const { limit } = featuredQuerySchema.parse(req.query);

  const filter = { ...(await buildPublicFilter()), isFeatured: true };
  const listings = await Listing.find(filter)
    .select(PUBLIC_SELECT)
    .populate(PUBLIC_POPULATE)
    .sort(SORTS.newest)
    .limit(limit)
    .lean();

  return sendResponse(res, {
    message: "Featured listings fetched",
    data: { listings },
  });
});

export const listByCategory = asyncHandler(async (req, res) => {
  const { idOrSlug } = req.params;
  // The category comes from the URL, so ?category= / ?categoryId= are ignored here
  const query = publicListQuerySchema.parse(cleanQuery(req.query));
  const { sort, page, limit } = query;

  const category = await Category.findOne({
    ...(OBJECT_ID_REGEX.test(idOrSlug)
      ? { _id: idOrSlug }
      : { slug: idOrSlug.toLowerCase() }),
    isActive: true,
  })
    .select("name slug description image")
    .lean();
  if (!category) throw new ApiError(404, "Category not found");

  const filter = {
    ...(await buildPublicFilter({ categoryId: String(category._id) })),
    ...buildSearchFilter(query),
  };
  const { listings, meta } = await fetchPage(filter, sort, page, limit);

  return sendResponse(res, {
    message: "Listings fetched",
    data: { category, listings },
    meta,
  });
});

export const getPublicListing = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "listing id");

  const filter = await buildPublicFilter();

  // Atomic: finds the listing and increases views in one step.
  // timestamps:false keeps "updatedAt" unchanged by view counts.
  const listing = await Listing.findOneAndUpdate(
    {
      ...filter,
      _id: id,
      status: { $in: ["approved", "sold"] },
    },
    { $inc: { views: 1 } },
    { returnDocument: "after", timestamps: false },
  )
    .select(PUBLIC_SELECT)
    .populate(PUBLIC_POPULATE)
    .lean();

  if (!listing) throw new ApiError(404, "Listing not found");

  return sendResponse(res, {
    message: "Listing fetched",
    data: { listing },
  });
});
