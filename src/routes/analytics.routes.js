import { Router } from "express";
import {
  requireBuyer,
  requireApprovedSeller,
  requireAdmin,
} from "../middleware/authorize.js";
import {
  getUserDashboard,
  getSellerDashboard,
  getAdminDashboard,
  getAdminSellerDashboard,
} from "../controllers/analytics/analytics.controller.js";

const router = Router();

router.get("/user", requireBuyer, getUserDashboard);
// Pending and rejected sellers get 403 SELLER_NOT_APPROVED from the gate
router.get("/seller", requireApprovedSeller, getSellerDashboard);
router.get("/admin", requireAdmin, getAdminDashboard);
router.get("/admin/sellers/:sellerId", requireAdmin, getAdminSellerDashboard);

export default router;
