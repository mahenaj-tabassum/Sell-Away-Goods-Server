import { z } from "zod";

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid id");
const page = z.coerce.number().int().min(1).default(1);
const limit = z.coerce.number().int().min(1).max(50).default(10);
const sort = z
  .enum(["newest", "oldest", "highest", "lowest"])
  .default("newest");
const ratingFilter = z.coerce.number().int().min(1).max(5);

// Unknown keys (reviewerId, sellerId, listingId ...) are dropped automatically.
// They are always taken from the order in the database.
export const createReviewSchema = z.object({
  orderId: objectId,
  rating: z
    .number({ error: "Rating must be a number" })
    .int("Rating must be a whole number")
    .min(1, "Rating must be at least 1")
    .max(5, "Rating cannot be more than 5"),
  comment: z.string().trim().max(1000, "Comment is too long").optional(),
});

// Public lists (seller page, listing page) and "my reviews"
export const reviewListQuerySchema = z.object({
  rating: ratingFilter.optional(),
  sort,
  page,
  limit,
});

export const adminReviewsQuerySchema = z.object({
  search: z.string().trim().max(100).optional(), // comment text, reviewer or seller name/email
  rating: ratingFilter.optional(),
  sellerId: objectId.optional(),
  sort,
  page,
  limit,
});
