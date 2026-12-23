import Category from "../modules/categories/category.model.js";
import User from "../modules/users/user.model.js";
import { LISTING_STATUS } from "../constants/listing.js";
const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

export const escapeRegex = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const SORTS = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  price_asc: { price: 1, _id: 1 },
  price_desc: { price: -1, _id: -1 },
  views: { views: -1, _id: -1 },
};

// Only safe fields are exposed publicly (no seller email or phone)
export const PUBLIC_SELECT =
  "title description images price categoryId condition location sellerId isFeatured views status createdAt";

export const PUBLIC_POPULATE = [
  { path: "categoryId", select: "name slug" },
  { path: "sellerId", select: "name profileImage businessName" },
];

export const paginationMeta = (page, limit, total) => {
  const totalPages = Math.ceil(total / limit);
  return {
    page,
    limit,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
  };
};

// What "visible on the marketplace" means: approved, not deleted,
// category is active and the seller is not banned
export const buildPublicFilter = async ({ categoryId } = {}) => {
  const [activeCategoryIds, bannedSellerIds] = await Promise.all([
    Category.find({ isActive: true }).distinct("_id"),
    User.find({ isBanned: true }).distinct("_id"),
  ]);

  const allowedCategories = categoryId
    ? activeCategoryIds.filter((id) => String(id) === categoryId)
    : activeCategoryIds;

  return {
    status: LISTING_STATUS.APPROVED,
    isDeleted: { $ne: true },
    categoryId: { $in: allowedCategories },
    sellerId: { $nin: bannedSellerIds },
  };
};

// Removes empty query values (?search=&location=) so a blank filter form is ignored
export const cleanQuery = (query) =>
  Object.fromEntries(Object.entries(query).filter(([, value]) => value !== ""));

// Turns ?category=<slug or id> (or ?categoryId=) into an id.
// undefined = no category filter, null = unknown or inactive category slug
export const resolveCategoryId = async ({ category, categoryId }) => {
  if (categoryId) return categoryId;
  if (!category) return undefined;
  if (OBJECT_ID_REGEX.test(category)) return category;

  const found = await Category.findOne({
    slug: category.toLowerCase(),
    isActive: true,
  })
    .select("_id")
    .lean();

  return found ? String(found._id) : null;
};

// Search, price range, condition and location filters (all run inside MongoDB)
export const buildSearchFilter = ({
  search,
  minPrice,
  maxPrice,
  condition,
  location,
}) => {
  const filter = {};

  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.price = {};
    if (minPrice !== undefined) filter.price.$gte = minPrice;
    if (maxPrice !== undefined) filter.price.$lte = maxPrice;
  }

  if (condition?.length) {
    filter.condition =
      condition.length === 1 ? condition[0] : { $in: condition };
  }

  if (location) {
    filter.location = new RegExp(escapeRegex(location), "i");
  }

  if (search) {
    // Every word must appear in the title or the description
    const terms = [...new Set(search.split(/\s+/).filter(Boolean))].slice(0, 5);
    filter.$and = terms.map((term) => {
      const regex = new RegExp(escapeRegex(term), "i");
      return { $or: [{ title: regex }, { description: regex }] };
    });
  }

  return filter;
};
