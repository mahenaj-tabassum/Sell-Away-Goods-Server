import { z } from "zod";
import {
  ORDER_STATUS,
  PAYMENT_STATUS,
  REFUND_STATUS,
} from "../constants/order.js";

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid id");
const page = z.coerce.number().int().min(1).default(1);
const limit = z.coerce.number().int().min(1).max(50).default(10);

const orderStatus = z.enum(Object.values(ORDER_STATUS));
const paymentStatus = z.enum(Object.values(PAYMENT_STATUS));

const shippingAddress = z.object({
  fullName: z
    .string({ error: "Full name is required" })
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(80, "Full name is too long"),
  phone: z
    .string({ error: "Phone number is required" })
    .trim()
    .regex(/^\+?[0-9][0-9\s-]{6,17}$/, "Enter a valid phone number"),
  address: z
    .string({ error: "Address is required" })
    .trim()
    .min(5, "Address must be at least 5 characters")
    .max(200, "Address is too long"),
  city: z
    .string({ error: "City is required" })
    .trim()
    .min(2, "City must be at least 2 characters")
    .max(60, "City is too long"),
  postalCode: z.string().trim().max(12, "Postal code is too long").optional(),
});

// Unknown keys (amount, status, sellerId ...) are dropped automatically
export const createOrderSchema = z.object({
  listingId: objectId,
  shippingAddress,
});

export const cancelOrderSchema = z.object({
  reason: z.string().trim().max(500, "Reason is too long").optional(),
});

export const refundRequestSchema = z.object({
  reason: z
    .string({ error: "A reason is required" })
    .trim()
    .min(10, "Please explain the reason (at least 10 characters)")
    .max(500, "Reason is too long"),
});

export const approveRefundSchema = z.object({
  adminNote: z.string().trim().max(500, "Note is too long").optional(),
});

export const rejectRefundSchema = z.object({
  adminNote: z
    .string({ error: "A reason is required" })
    .trim()
    .min(5, "Please give a reason (at least 5 characters)")
    .max(500, "Reason is too long"),
});

export const myOrdersQuerySchema = z.object({
  status: orderStatus.optional(),
  paymentStatus: paymentStatus.optional(),
  page,
  limit,
});

// Sellers only see paid or refunded orders
export const salesQuerySchema = z.object({
  status: orderStatus.optional(),
  paymentStatus: z
    .enum([PAYMENT_STATUS.PAID, PAYMENT_STATUS.REFUNDED])
    .optional(),
  page,
  limit,
});

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD")
  .refine((value) => !Number.isNaN(Date.parse(value)), "Invalid date");

export const adminOrdersQuerySchema = z
  .object({
    search: z.string().trim().max(100).optional(), // order id or user name/email
    status: orderStatus.optional(),
    paymentStatus: paymentStatus.optional(),
    refund: z.enum(Object.values(REFUND_STATUS)).optional(),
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
