import { z } from "zod";

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid id");

export const analyticsQuerySchema = z.object({
  months: z.coerce.number().int().min(3).max(24).default(12),
});

export const sellerIdParamSchema = z.object({ sellerId: objectId });
