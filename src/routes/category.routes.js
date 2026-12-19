import { Router } from "express";
import { requireAdmin } from "../middleware/authorize.js";
import {
  listPublicCategories,
  getCategory,
  listAdminCategories,
  createCategory,
  updateCategory,
  activateCategory,
  deactivateCategory,
  deleteCategory,
} from "../controllers/categories/category.controller.js";

const router = Router();

// Public
router.get("/", listPublicCategories);

// Admin list (must stay above "/:idOrSlug")
router.get("/admin", requireAdmin, listAdminCategories);

// Public single category
router.get("/:idOrSlug", getCategory);

// Admin only
router.post("/", requireAdmin, createCategory);
router.patch("/:id", requireAdmin, updateCategory);
router.patch("/:id/activate", requireAdmin, activateCategory);
router.patch("/:id/deactivate", requireAdmin, deactivateCategory);
router.delete("/:id", requireAdmin, deleteCategory);

export default router;
