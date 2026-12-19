import { Router } from "express";
import { requireAuth } from "../middleware/authorize.js";
import {
  listMyNotifications,
  getUnreadCount,
  markNotificationRead,
  markAllRead,
  deleteNotification,
} from "../controllers/notifications/notification.controller.js";

const router = Router();

// Every role has an inbox. Fixed paths stay above "/:id" routes.
router.get("/", requireAuth, listMyNotifications);
router.get("/unread-count", requireAuth, getUnreadCount);
router.patch("/read-all", requireAuth, markAllRead);
router.patch("/:id/read", requireAuth, markNotificationRead);
router.delete("/:id", requireAuth, deleteNotification);

export default router;
