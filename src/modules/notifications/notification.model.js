import mongoose from "mongoose";
import { NOTIFICATION_TYPE } from "../../constants/notification.js";

const { Schema } = mongoose;

const NINETY_DAYS = 60 * 60 * 24 * 90;

const notificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: {
      type: String,
      enum: Object.values(NOTIFICATION_TYPE),
      required: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    message: { type: String, required: true, trim: true, maxlength: 1000 },
    // Frontend route to open when the notification is clicked
    link: { type: String, trim: true, default: null },
    // Ids the frontend may need (orderId, listingId ...)
    data: { type: Schema.Types.Mixed, default: null },
    isRead: { type: Boolean, default: false },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: "notifications",
  },
);

// Inbox list and unread counter
notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });

// Old notifications clean themselves up after 90 days (remove this line to keep them forever)
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: NINETY_DAYS });

export default mongoose.model("Notification", notificationSchema);
