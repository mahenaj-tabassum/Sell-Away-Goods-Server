import mongoose from "mongoose";
import { PAYMENT_STATUS } from "../constants/order.js";

// Months are bucketed in Bangladesh time, like the date filters in orderHelpers.js
export const TIMEZONE = "Asia/Dhaka";
const BD_OFFSET_MS = 6 * 60 * 60 * 1000; // UTC+6, no daylight saving

// aggregate() does not cast strings, so ids must be ObjectIds
export const toObjectId = (id) => new mongoose.Types.ObjectId(String(id));

// ["2026-01", ..., "2026-12"] ending with the current month
export const monthKeys = (months = 12) => {
  const now = new Date(Date.now() + BD_OFFSET_MS);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();

  return Array.from({ length: months }, (_, i) => {
    const d = new Date(Date.UTC(year, month - (months - 1 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
};

// First instant of the oldest month in the trend window
export const trendStartDate = (keys) =>
  new Date(`${keys[0]}-01T00:00:00.000+06:00`);

// Aggregation expression: "$createdAt" -> "2026-12"
export const monthOf = (field) => ({
  $dateToString: { format: "%Y-%m", date: field, timezone: TIMEZONE },
});

// Money still kept by the platform: paid orders only (refunded ones are not revenue)
const IS_PAID = { $eq: ["$paymentStatus", PAYMENT_STATUS.PAID] };
export const paidAmount = { $cond: [IS_PAID, "$amount", 0] };
export const paidCount = { $cond: [IS_PAID, 1, 0] };
export const refundedAmount = {
  $cond: [{ $eq: ["$paymentStatus", PAYMENT_STATUS.REFUNDED] }, "$amount", 0],
};

// [{ _id: "paid", count: 3 }] -> { pending: 0, paid: 3, ... } (unknown keys are ignored)
export const toCountMap = (rows, keys) => {
  const map = Object.fromEntries(keys.map((key) => [key, 0]));
  for (const row of rows) {
    if (Object.hasOwn(map, row._id)) map[row._id] = row.count;
  }
  return map;
};

// One row per month, zero-filled, merging several aggregation results by month key
export const mergeMonths = (keys, defaults, ...rowSets) => {
  const maps = rowSets.map((rows) => new Map(rows.map((r) => [r._id, r])));
  return keys.map((month) => {
    const merged = { month, ...defaults };
    for (const map of maps) {
      const row = map.get(month);
      if (row) {
        const { _id, ...values } = row;
        Object.assign(merged, values);
      }
    }
    return merged;
  });
};

// Removes floating-point noise from summed prices
export const money = (value) => Math.round((value ?? 0) * 100) / 100;
