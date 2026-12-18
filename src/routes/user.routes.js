import { Router } from "express";
import { requireAuth, requireAdmin } from "../middleware/authorize.js";
import { stripUserProtectedFields } from "../middleware/stripProtectedFields.js";
import {
  getMyProfile,
  updateMyProfile,
  listUsers,
  getUserById,
  banUser,
  unbanUser,
  promoteToSeller,
} from "../controllers/users/user.controller.js";

const router = Router();

// Own profile (must stay above "/:id" routes)
router.get("/me", requireAuth, getMyProfile);
router.patch("/me", requireAuth, stripUserProtectedFields, updateMyProfile);

// Admin only
router.get("/", requireAdmin, listUsers);
router.get("/:id", requireAdmin, getUserById);
router.patch("/:id/ban", requireAdmin, banUser);
router.patch("/:id/unban", requireAdmin, unbanUser);
router.patch("/:id/promote-to-seller", requireAdmin, promoteToSeller);

export default router;
