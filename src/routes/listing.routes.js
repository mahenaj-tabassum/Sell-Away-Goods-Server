import { Router } from "express";
import {
  requireAdmin,
  requireApprovedSeller,
} from "../middleware/authorize.js";
import { stripListingProtectedFields } from "../middleware/stripProtectedFields.js";
import {
  listPublicListings,
  getFeaturedListings,
  listByCategory,
  getPublicListing,
} from "../controllers/listings/listing.public.controller.js";
import {
  createListing,
  listMyListings,
  getMyListing,
  markDecisionsSeen,
  updateListing,
  updateListingImages,
  deleteListing,
} from "../controllers/listings/listing.seller.controller.js";
import {
  listAdminListings,
  getAdminListing,
  approveListing,
  rejectListing,
  featureListing,
  unfeatureListing,
  removeListing,
} from "../controllers/listings/listing.admin.controller.js";

const router = Router();

// Public (fixed paths must stay above "/:id")
router.get("/", listPublicListings);
router.get("/featured", getFeaturedListings);
router.get("/category/:idOrSlug", listByCategory);

// Seller (fixed paths above "/:id")
router.get("/my", requireApprovedSeller, listMyListings);
router.patch("/my/seen", requireApprovedSeller, markDecisionsSeen);
router.get("/my/:id", requireApprovedSeller, getMyListing);
router.post(
  "/",
  requireApprovedSeller,
  stripListingProtectedFields,
  createListing,
);

// Admin (fixed paths above "/:id")
router.get("/admin", requireAdmin, listAdminListings);
router.get("/admin/:id", requireAdmin, getAdminListing);

// Public details
router.get("/:id", getPublicListing);

// Seller: owner only (ownership is checked inside the controller)
router.patch(
  "/:id",
  requireApprovedSeller,
  stripListingProtectedFields,
  updateListing,
);
router.patch("/:id/images", requireApprovedSeller, updateListingImages);
router.delete("/:id", requireApprovedSeller, deleteListing);

// Admin moderation
router.patch("/:id/approve", requireAdmin, approveListing);
router.patch("/:id/reject", requireAdmin, rejectListing);
router.patch("/:id/feature", requireAdmin, featureListing);
router.patch("/:id/unfeature", requireAdmin, unfeatureListing);
router.patch("/:id/remove", requireAdmin, removeListing);

export default router;
