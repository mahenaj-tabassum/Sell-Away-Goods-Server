import { Router } from "express";
import { requireAuth, requireApprovedSeller } from "../middleware/authorize.js";
import { receiveFile } from "../middleware/upload.js";
import {
  uploadLimiter,
  guestUploadLimiter,
} from "../middleware/rateLimiter.js";
import {
  UPLOAD_LIMITS,
  IMAGE_MIME_TYPES,
  DOCUMENT_MIME_TYPES,
} from "../constants/upload.js";
import {
  uploadListingImage,
  uploadProfileImage,
  uploadDocument,
  getDocument,
} from "../controllers/uploads/upload.controller.js";

const router = Router();

const imageFile = (maxBytes) =>
  receiveFile({ maxBytes, mimeTypes: IMAGE_MIME_TYPES });

// Approved sellers (admins can use it too, for category images)
router.post(
  "/listing-image",
  requireApprovedSeller,
  uploadLimiter,
  imageFile(UPLOAD_LIMITS.listing),
  uploadListingImage,
);

// Logged-in users changing their avatar
router.post(
  "/profile-image",
  requireAuth,
  uploadLimiter,
  imageFile(UPLOAD_LIMITS.profile),
  uploadProfileImage,
);

// Registration needs an avatar before the account exists, so this one is public
// but strictly limited per IP. To require a login instead, replace
// guestUploadLimiter with requireAuth and upload after sign-up.
router.post(
  "/register-image",
  guestUploadLimiter,
  imageFile(UPLOAD_LIMITS.profile),
  uploadProfileImage,
);

// Seller NID / business document (stored privately in MongoDB)
router.post(
  "/document",
  requireAuth,
  uploadLimiter,
  receiveFile({
    maxBytes: UPLOAD_LIMITS.document,
    mimeTypes: DOCUMENT_MIME_TYPES,
  }),
  uploadDocument,
);

router.get("/documents/:id", requireAuth, getDocument);

export default router;
