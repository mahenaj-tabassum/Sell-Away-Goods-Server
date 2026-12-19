import { Router } from "express";
import { requireBuyer, requireAdmin } from "../middleware/authorize.js";
import {
  createReview,
  getSellerReviews,
  getListingReviews,
  listMyReviews,
  listAdminReviews,
  deleteReview,
} from "../controllers/reviews/review.controller.js";

const router = Router();

// Public
router.get("/seller/:sellerId", getSellerReviews);
router.get("/listing/:listingId", getListingReviews);

// Buyer (fixed paths must stay above "/:id")
router.post("/", requireBuyer, createReview);
router.get("/my", requireBuyer, listMyReviews);

// Admin
router.get("/admin", requireAdmin, listAdminReviews);
router.delete("/:id", requireAdmin, deleteReview);

export default router;
