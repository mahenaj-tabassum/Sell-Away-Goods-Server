import { z } from "zod";
import { NOTIFICATION_TYPE } from "../constants/notification.js";

export const notificationListQuerySchema = z.object({
  unread: z.enum(["true", "false"]).optional(), // true = only unread, false = only read
  type: z.enum(Object.values(NOTIFICATION_TYPE)).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(15),
});
