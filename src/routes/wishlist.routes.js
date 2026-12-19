import { Router } from "express";
import { requireAuth } from "../middleware/authorize.js";
import {
  getWishlist,
  getWishlistIdList,
  checkWishlist,
  addToWishlist,
  removeFromWishlist,
} from "../controllers/wishlist/wishlist.controller.js";

const router = Router();

// Identity always comes from the token, so there is no way to reach another user's wishlist
router.get("/", requireAuth, getWishlist);
router.get("/ids", requireAuth, getWishlistIdList);
router.get("/check/:listingId", requireAuth, checkWishlist);
router.post("/:listingId", requireAuth, addToWishlist);
router.delete("/:listingId", requireAuth, removeFromWishlist);

export default router;
