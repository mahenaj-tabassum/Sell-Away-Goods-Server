import { z } from "zod";
import { CONDITIONS, LISTING_STATUS } from "../constants/listing.js";
import { imageUrl } from "./common.js";

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid id");

const images = z
  .array(imageUrl, { error: "Images must be a list of URLs" })
  .min(1, "At least 1 image is required")
  .max(8, "A listing can have at most 8 images")
  .refine((list) => new Set(list).size === list.length, {
    message: "Duplicate images are not allowed",
  });

// Float-safe check: 1.005 * 100 = 100.49999..., so compare with a tolerance
const hasAtMostTwoDecimals = (value) =>
  Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;

const price = z
  .number({ error: "Price must be a number" })
  .positive("Price must be greater than 0")
  .max(10_000_000, "Price is too high")
  .refine(hasAtMostTwoDecimals, {
    message: "Price can have at most 2 decimal places",
  });

// Unknown keys (status, sellerId, views, isFeatured ...) are dropped automatically
export const createListingSchema = z.object({
  title: z
    .string({ error: "Title is required" })
    .trim()
    .min(5, "Title must be at least 5 characters")
    .max(150, "Title is too long"),
  description: z
    .string({ error: "Description is required" })
    .trim()
    .min(20, "Description must be at least 20 characters")
    .max(5000, "Description is too long"),
  price,
  categoryId: objectId,
  condition: z.enum(CONDITIONS, {
    error: `Condition must be one of: ${CONDITIONS.join(", ")}`,
  }),
  location: z
    .string({ error: "Location is required" })
    .trim()
    .min(2, "Location must be at least 2 characters")
    .max(100, "Location is too long"),
  images,
});

export const updateListingSchema = createListingSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one valid field to update",
  });

export const updateImagesSchema = z.object({ images });

const reason = z
  .string({ error: "A reason is required" })
  .trim()
  .min(5, "Please give a reason (at least 5 characters)")
  .max(500, "Reason is too long");

export const reasonSchema = z.object({ reason });

/* ----------------------- Query helpers ----------------------- */

const page = z.coerce.number().int().min(1).default(1);
const limit = (fallback) =>
  z.coerce.number().int().min(1).max(50).default(fallback);
const sort = z
  .enum(["newest", "oldest", "price_asc", "price_desc", "views"])
  .default("newest");
const status = z.enum(Object.values(LISTING_STATUS));

// Search text: empty string becomes undefined so it is ignored
const searchText = z
  .string()
  .trim()
  .max(100, "Search text is too long")
  .transform((value) => value || undefined)
  .optional();

// "true" / "false" query strings -> real booleans
const booleanString = z.enum(["true", "false"]).transform((v) => v === "true");

// "new,used" -> ["new", "used"], each value is checked against the allowed list
const conditionFilter = z
  .string()
  .transform((value) =>
    value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
  )
  .pipe(
    z
      .array(
        z.enum(CONDITIONS, {
          error: `Condition must be one of: ${CONDITIONS.join(", ")}`,
        }),
      )
      .min(1, "Provide at least one condition"),
  );

const priceFilter = z.coerce
  .number({ error: "Price filter must be a number" })
  .min(0, "Price cannot be negative")
  .max(10_000_000, "Price is too high");

export const publicListQuerySchema = z
  .object({
    search: searchText,
    category: z.string().trim().max(100).optional(), // slug or id
    categoryId: objectId.optional(),
    minPrice: priceFilter.optional(),
    maxPrice: priceFilter.optional(),
    condition: conditionFilter.optional(),
    location: z.string().trim().max(100, "Location is too long").optional(),
    sort,
    page,
    limit: limit(12),
  })
  .refine(
    (q) =>
      q.minPrice === undefined ||
      q.maxPrice === undefined ||
      q.minPrice <= q.maxPrice,
    { message: "minPrice cannot be greater than maxPrice", path: ["minPrice"] },
  )
  .refine((q) => !(q.category && q.categoryId), {
    message: "Use either category or categoryId, not both",
    path: ["category"],
  });

export const featuredQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(20).default(8),
});

export const myListQuerySchema = z.object({
  status: status.optional(),
  search: searchText,
  sort,
  page,
  limit: limit(10),
});

export const adminListQuerySchema = z.object({
  status: status.optional(),
  sellerId: objectId.optional(),
  search: searchText,
  categoryId: objectId.optional(),
  isFeatured: booleanString.optional(),
  isDeleted: booleanString.default(false),
  sort,
  page,
  limit: limit(10),
});
