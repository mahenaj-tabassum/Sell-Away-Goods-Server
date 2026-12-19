import { z } from "zod";

const name = z
  .string()
  .trim()
  .min(2, "Category name must be at least 2 characters")
  .max(50, "Category name is too long");

const description = z.string().trim().max(500, "Description is too long");

const image = z
  .url({
    protocol: /^https?$/,
    message: "Image must be a valid http(s) URL",
  })
  .max(500, "Image URL is too long");

// Unknown keys (slug, _id, createdAt ...) are dropped automatically
export const createCategorySchema = z.object({
  name,
  description: description.optional(),
  image: image.nullable().optional(),
  isActive: z.boolean().optional(),
});

export const updateCategorySchema = z
  .object({
    name,
    description,
    image: image.nullable(),
    isActive: z.boolean(),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one valid field to update",
  });

export const listPublicCategoriesQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
});

export const listAdminCategoriesQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  isActive: z.enum(["true", "false"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});
