import Category from "../../modules/categories/category.model.js";
import Listing from "../../modules/listings/listing.model.js";
import ApiError from "../../utils/ApiError.js";
import asyncHandler from "../../utils/asyncHandler.js";
import sendResponse from "../../utils/sendResponse.js";
import { assertValidObjectId } from "../../utils/validateObjectId.js";
import { slugify } from "../../utils/slugify.js";
import {
  createCategorySchema,
  updateCategorySchema,
  listPublicCategoriesQuerySchema,
  listAdminCategoriesQuerySchema,
} from "../../validators/category.validator.js";

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
// "/categories/admin" is a real route, so a category can never use this slug
const RESERVED_SLUGS = new Set(["admin"]);
// Public pages only count listings that are visible on the marketplace
const PUBLIC_LISTING_MATCH = { status: "approved", isDeleted: { $ne: true } };

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/* ---------------------------- Helpers ---------------------------- */

const getListingCounts = async (categoryIds, extraMatch = {}) => {
  if (categoryIds.length === 0) return new Map();

  const rows = await Listing.aggregate([
    { $match: { categoryId: { $in: categoryIds }, ...extraMatch } },
    { $group: { _id: "$categoryId", count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((row) => [String(row._id), row.count]));
};

const attachCounts = (categories, counts) =>
  categories.map((category) => ({
    ...category,
    listingsCount: counts.get(String(category._id)) ?? 0,
  }));

const generateUniqueSlug = async (name, excludeId = null) => {
  const base = slugify(name);
  let slug = base;
  let suffix = 2;

  while (
    RESERVED_SLUGS.has(slug) ||
    (await Category.exists({
      slug,
      ...(excludeId && { _id: { $ne: excludeId } }),
    }))
  ) {
    slug = `${base}-${suffix++}`;
  }
  return slug;
};

const assertNameAvailable = async (name, excludeId = null) => {
  // Same collation as the unique index, so "Books" and "books" collide
  const taken = await Category.exists({
    name,
    ...(excludeId && { _id: { $ne: excludeId } }),
  }).collation({ locale: "en", strength: 2 });

  if (taken) {
    throw new ApiError(
      409,
      "A category with this name already exists",
      null,
      "CATEGORY_EXISTS",
    );
  }
};

// Two requests racing past the check are caught by the unique index
const rethrowDuplicate = (err) => {
  if (err.code === 11000) {
    throw new ApiError(
      409,
      "A category with this name already exists",
      null,
      "CATEGORY_EXISTS",
    );
  }
  throw err;
};

/* ------------------------------ Public ------------------------------ */

export const listPublicCategories = asyncHandler(async (req, res) => {
  const { search } = listPublicCategoriesQuerySchema.parse(req.query);

  const filter = { isActive: true };
  if (search) filter.name = new RegExp(escapeRegex(search), "i");

  const categories = await Category.find(filter)
    .select("-__v")
    .sort({ name: 1 })
    .lean();

  const counts = await getListingCounts(
    categories.map((c) => c._id),
    PUBLIC_LISTING_MATCH,
  );

  return sendResponse(res, {
    message: "Categories fetched",
    data: { categories: attachCounts(categories, counts) },
  });
});

export const getCategory = asyncHandler(async (req, res) => {
  const { idOrSlug } = req.params;
  const isId = OBJECT_ID_REGEX.test(idOrSlug);

  const category = await Category.findOne({
    ...(isId ? { _id: idOrSlug } : { slug: idOrSlug.toLowerCase() }),
    isActive: true,
  })
    .select("-__v")
    .lean();

  if (!category) throw new ApiError(404, "Category not found");

  const counts = await getListingCounts([category._id], PUBLIC_LISTING_MATCH);

  return sendResponse(res, {
    message: "Category fetched",
    data: { category: attachCounts([category], counts)[0] },
  });
});

/* ------------------------------ Admin ------------------------------ */

export const listAdminCategories = asyncHandler(async (req, res) => {
  const { search, isActive, page, limit } =
    listAdminCategoriesQuerySchema.parse(req.query);

  const filter = {};
  if (isActive) filter.isActive = isActive === "true";
  if (search) filter.name = new RegExp(escapeRegex(search), "i");

  const [categories, total] = await Promise.all([
    Category.find(filter)
      .select("-__v")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Category.countDocuments(filter),
  ]);

  // Every attached listing counts here (the same rule that blocks deletion)
  const counts = await getListingCounts(categories.map((c) => c._id));

  return sendResponse(res, {
    message: "Categories fetched",
    data: { categories: attachCounts(categories, counts) },
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
});

export const createCategory = asyncHandler(async (req, res) => {
  const data = createCategorySchema.parse(req.body ?? {});

  await assertNameAvailable(data.name);
  const slug = await generateUniqueSlug(data.name);

  try {
    const category = await Category.create({ ...data, slug });
    return sendResponse(res, {
      statusCode: 201,
      message: "Category created successfully",
      data: { category },
    });
  } catch (err) {
    rethrowDuplicate(err);
  }
});

export const updateCategory = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "category id");

  const data = updateCategorySchema.parse(req.body ?? {});

  const existing = await Category.findById(id).select("name").lean();
  if (!existing) throw new ApiError(404, "Category not found");

  const update = { ...data };
  if (data.name && data.name !== existing.name) {
    await assertNameAvailable(data.name, id);
    update.slug = await generateUniqueSlug(data.name, id);
  }

  try {
    const category = await Category.findByIdAndUpdate(
      id,
      { $set: update },
      { returnDocument: "after", runValidators: true },
    )
      .select("-__v")
      .lean();

    return sendResponse(res, {
      message: "Category updated successfully",
      data: { category },
    });
  } catch (err) {
    rethrowDuplicate(err);
  }
});

const setActiveState = (shouldBeActive) =>
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    assertValidObjectId(id, "category id");

    const existing = await Category.findById(id).select("isActive").lean();
    if (!existing) throw new ApiError(404, "Category not found");

    if (existing.isActive === shouldBeActive) {
      throw new ApiError(
        409,
        shouldBeActive
          ? "Category is already active"
          : "Category is already inactive",
      );
    }

    const category = await Category.findByIdAndUpdate(
      id,
      { $set: { isActive: shouldBeActive } },
      { returnDocument: "after" },
    )
      .select("-__v")
      .lean();

    return sendResponse(res, {
      message: shouldBeActive
        ? "Category activated successfully"
        : "Category deactivated successfully",
      data: { category },
    });
  });

export const activateCategory = setActiveState(true);
export const deactivateCategory = setActiveState(false);

export const deleteCategory = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "category id");

  const category = await Category.findById(id).select("name").lean();
  if (!category) throw new ApiError(404, "Category not found");

  // Counts every listing, including soft-deleted ones that still point here
  const listingsCount = await Listing.countDocuments({ categoryId: id });
  if (listingsCount > 0) {
    throw new ApiError(
      409,
      `Cannot delete "${category.name}": ${listingsCount} listing(s) are attached. Deactivate the category instead`,
      null,
      "CATEGORY_HAS_LISTINGS",
    );
  }

  await Category.deleteOne({ _id: id });

  return sendResponse(res, { message: "Category deleted successfully" });
});
