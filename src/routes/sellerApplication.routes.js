import { Router } from "express";
import { requireAuth, requireAdmin } from "../middleware/authorize.js";
import {
  submitApplication,
  getMyApplication,
  markDecisionSeen,
  listApplications,
  getApplicationById,
  approveApplication,
  rejectApplication,
  deleteApplication,
} from "../controllers/sellerApplications/sellerApplication.controller.js";
import { applicationLimiter } from "../middleware/rateLimiter.js";

const router = Router();

// Applicant (must stay above "/:id" routes)
router.post("/", requireAuth, applicationLimiter, submitApplication);
router.get("/my", requireAuth, getMyApplication);
router.patch("/my/seen", requireAuth, markDecisionSeen);

// Admin only
router.get("/", requireAdmin, listApplications);
router.get("/:id", requireAdmin, getApplicationById);
router.patch("/:id/approve", requireAdmin, approveApplication);
router.patch("/:id/reject", requireAdmin, rejectApplication);
router.delete("/:id", requireAdmin, deleteApplication);
export default router;
