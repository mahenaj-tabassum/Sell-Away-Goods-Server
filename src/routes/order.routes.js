import { Router } from "express";
import {
  requireAuth,
  requireBuyer,
  requireAdmin,
  requireApprovedSeller,
} from "../middleware/authorize.js";
import {
  createOrder,
  listMyOrders,
  cancelOrder,
  markDelivered,
  requestRefund,
} from "../controllers/orders/order.buyer.controller.js";
import {
  listMySales,
  markShipped,
} from "../controllers/orders/order.seller.controller.js";
import {
  listAdminOrders,
  approveRefund,
  rejectRefund,
} from "../controllers/orders/order.admin.controller.js";
import {
  getOrderDetails,
  getOrderReceipt,
} from "../controllers/orders/order.common.controller.js";
import { paymentLimiter } from "../middleware/rateLimiter.js";

const router = Router();

// Buyer
router.post("/", requireBuyer, paymentLimiter, createOrder);
router.get("/my", requireBuyer, listMyOrders);

// Seller
router.get("/sales", requireApprovedSeller, listMySales);

// Admin
router.get("/admin", requireAdmin, listAdminOrders);

// Details and receipt: ownership is checked inside the controller
router.get("/:id", requireAuth, getOrderDetails);
router.get("/:id/receipt", requireAuth, getOrderReceipt);

// Buyer actions
router.patch("/:id/cancel", requireBuyer, cancelOrder);

// Buyer or seller can mark the order as delivered.
// The controller verifies that the user belongs to this order.
router.patch("/:id/deliver", requireAuth, markDelivered);

// Only the buyer can request a refund
router.patch("/:id/refund-request", requireBuyer, requestRefund);

// Seller action
router.patch("/:id/ship", requireApprovedSeller, markShipped);

// Admin refund handling
router.patch("/:id/refund/approve", requireAdmin, approveRefund);
router.patch("/:id/refund/reject", requireAdmin, rejectRefund);

export default router;
