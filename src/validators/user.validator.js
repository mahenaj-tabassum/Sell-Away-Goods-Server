import { z } from "zod";
import { ROLES, SELLER_STATUS } from "../constants/roles.js";

const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9][0-9\s-]{6,17}$/, "Enter a valid phone number");

// Every field is optional, but at least one must be sent.
// Unknown keys (role, isBanned, email ...) are dropped automatically.
export const updateProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(60, "Name is too long"),
    // null removes the image
    profileImage: z
      .url({
        protocol: /^https?$/,
        message: "Profile image must be a valid http(s) URL",
      })
      .nullable(),
    phone: z.union([z.literal(""), phone]),
    address: z.string().trim().max(200, "Address is too long"),
    businessName: z
      .string()
      .trim()
      .min(2, "Business name must be at least 2 characters")
      .max(100, "Business name is too long"),
    businessDescription: z
      .string()
      .trim()
      .min(10, "Business description must be at least 10 characters")
      .max(1000, "Business description is too long"),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one valid field to update",
  });

export const listUsersQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  role: z.enum(Object.values(ROLES)).optional(),
  sellerStatus: z.enum(Object.values(SELLER_STATUS)).optional(),
  isBanned: z.enum(["true", "false"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

// Optional business info when an admin promotes a user
export const promoteToSellerSchema = z
  .object({
    businessName: z.string().trim().min(2).max(100),
    businessDescription: z.string().trim().min(10).max(1000),
  })
  .partial();
