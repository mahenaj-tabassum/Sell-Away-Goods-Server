import { Router } from "express";
import {
  requireAuth,
  requireBuyer,
  requireAdmin,
  requireApprovedSeller,
} from "../middleware/authorize.js";
import {
  initializePayment,
  paymentSuccessCallback,
  paymentCancelCallback,
} from "../controllers/payments/payment.checkout.controller.js";
import {
  listMyPayments,
  listMySalePayments,
  listOrderPayments,
  listAdminPayments,
  getPaymentNotifications,
  markPaymentNotificationsSeen,
} from "../controllers/payments/payment.history.controller.js";
import { paymentLimiter } from "../middleware/rateLimiter.js";
const router = Router();

// The webhook (POST /payments/webhook) is mounted in app.js because it needs the raw body

// Start a payment (buyer, seller and admin can all buy)
router.post("/initialize", requireBuyer, paymentLimiter, initializePayment);
// Gateway redirects (no login: the browser comes straight from Stripe, everything is verified server-side)
router.get("/callback/success", paymentSuccessCallback);
router.get("/callback/cancel", paymentCancelCallback);

// History
router.get("/my", requireBuyer, listMyPayments);
router.get("/sales", requireApprovedSeller, listMySalePayments);
router.get("/admin", requireAdmin, listAdminPayments);
router.get("/order/:orderId", requireAuth, listOrderPayments);

// Notifications (new order for sellers, payment success for buyers)
router.get("/notifications", requireAuth, getPaymentNotifications);
router.patch("/notifications/seen", requireAuth, markPaymentNotificationsSeen);

export default router;
