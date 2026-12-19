import { z } from "zod";
import { PAYMENT_STATUS } from "../constants/order.js";

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid id");
const page = z.coerce.number().int().min(1).default(1);
const limit = z.coerce.number().int().min(1).max(50).default(10);

// Unknown keys (amount, status ...) are dropped: the amount is never read from the request
export const initializePaymentSchema = z.object({ orderId: objectId });

export const successCallbackQuerySchema = z.object({
  session_id: z.string().regex(/^cs_[A-Za-z0-9_]{10,200}$/),
});

export const cancelCallbackQuerySchema = z.object({
  txn: z.string().regex(/^TXN-\d{8}-[0-9A-F]{10}$/),
});

export const buyerHistoryQuerySchema = z.object({
  status: z.enum(Object.values(PAYMENT_STATUS)).optional(),
  page,
  limit,
});

export const sellerHistoryQuerySchema = z.object({
  status: z.enum([PAYMENT_STATUS.PAID, PAYMENT_STATUS.REFUNDED]).optional(),
  page,
  limit,
});

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD")
  .refine((value) => !Number.isNaN(Date.parse(value)), "Invalid date");

export const adminPaymentsQuerySchema = z
  .object({
    search: z.string().trim().max(100).optional(), // transaction id, order id, buyer/seller name or email
    status: z.enum(Object.values(PAYMENT_STATUS)).optional(),
    method: z.string().trim().max(30).optional(),
    dateFrom: dateOnly.optional(),
    dateTo: dateOnly.optional(),
    sort: z
      .enum(["newest", "oldest", "amount_desc", "amount_asc"])
      .default("newest"),
    page,
    limit,
  })
  .refine((q) => !q.dateFrom || !q.dateTo || q.dateFrom <= q.dateTo, {
    message: "dateFrom cannot be after dateTo",
    path: ["dateFrom"],
  });
