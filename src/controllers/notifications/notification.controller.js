import Notification from "../../modules/notifications/notification.model.js";
import ApiError from "../../utils/ApiError.js";
import asyncHandler from "../../utils/asyncHandler.js";
import sendResponse from "../../utils/sendResponse.js";
import { assertValidObjectId } from "../../utils/validateObjectId.js";
import { cleanQuery, paginationMeta } from "../../utils/listingQuery.js";
import { notificationListQuerySchema } from "../../validators/notification.validator.js";

// userId is part of every database filter, so nobody can reach another user's inbox
const countUnread = (userId) =>
  Notification.countDocuments({ userId, isRead: false });

export const listMyNotifications = asyncHandler(async (req, res) => {
  const { unread, type, page, limit } = notificationListQuerySchema.parse(
    cleanQuery(req.query),
  );

  const filter = { userId: req.user.id };
  if (unread) filter.isRead = unread === "false";
  if (type) filter.type = type;

  const [notifications, total, unreadCount] = await Promise.all([
    Notification.find(filter)
      .select("-__v")
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Notification.countDocuments(filter),
    countUnread(req.user.id),
  ]);

  return sendResponse(res, {
    message: "Notifications fetched",
    data: { notifications, unreadCount },
    meta: paginationMeta(page, limit, total),
  });
});

// Small and cheap: the navbar bell can call this
export const getUnreadCount = asyncHandler(async (req, res) =>
  sendResponse(res, {
    message: "Unread count fetched",
    data: { unreadCount: await countUnread(req.user.id) },
  }),
);

export const markNotificationRead = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "notification id");

  const notification = await Notification.findOneAndUpdate(
    { _id: id, userId: req.user.id },
    { $set: { isRead: true } },
    { returnDocument: "after" },
  )
    .select("-__v")
    .lean();
  if (!notification) throw new ApiError(404, "Notification not found");

  return sendResponse(res, {
    message: "Notification marked as read",
    data: { notification, unreadCount: await countUnread(req.user.id) },
  });
});

export const markAllRead = asyncHandler(async (req, res) => {
  const result = await Notification.updateMany(
    { userId: req.user.id, isRead: false },
    { $set: { isRead: true } },
  );

  return sendResponse(res, {
    message: "All notifications marked as read",
    data: { updated: result.modifiedCount, unreadCount: 0 },
  });
});

export const deleteNotification = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "notification id");

  const result = await Notification.deleteOne({ _id: id, userId: req.user.id });
  if (result.deletedCount === 0) {
    throw new ApiError(404, "Notification not found");
  }

  return sendResponse(res, {
    message: "Notification deleted",
    data: { unreadCount: await countUnread(req.user.id) },
  });
});
