import { z } from "zod";
import { SELLER_STATUS } from "../constants/roles.js";

// Only the fields listed here are accepted. Anything else
// (userId, status, reviewedBy ...) is dropped automatically.
export const submitApplicationSchema = z.object({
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
  // The reference returned by POST /uploads/document (checked against the database)
  nidOrDocument: z
    .string({ error: "Upload your NID or document first" })
    .trim()
    .min(1, "Upload your NID or document first")
    .max(500, "Document reference is too long"),
});

export const listApplicationsQuerySchema = z.object({
  status: z.enum(Object.values(SELLER_STATUS)).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export const rejectApplicationSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, "Please give a reason (at least 5 characters)")
    .max(500, "Reason is too long"),
});
