import Document from "../../modules/uploads/document.model.js";
import ApiError from "../../utils/ApiError.js";
import asyncHandler from "../../utils/asyncHandler.js";
import sendResponse from "../../utils/sendResponse.js";
import { assertValidObjectId } from "../../utils/validateObjectId.js";
import { isSameId } from "../../utils/ownership.js";
import { saveImage, saveDocument } from "../../services/upload.service.js";
import { ROLES } from "../../constants/roles.js";

export const uploadListingImage = asyncHandler(async (req, res) => {
  const image = await saveImage({
    file: req.file,
    purpose: "listing",
    userId: req.user.id,
  });
  return sendResponse(res, {
    statusCode: 201,
    message: "Image uploaded",
    data: { image },
  });
});

// Used by /profile-image (logged in) and /register-image (no account yet)
export const uploadProfileImage = asyncHandler(async (req, res) => {
  const image = await saveImage({
    file: req.file,
    purpose: "profile",
    userId: req.user?.id ?? null,
  });
  return sendResponse(res, {
    statusCode: 201,
    message: "Image uploaded",
    data: { image },
  });
});

export const uploadDocument = asyncHandler(async (req, res) => {
  const document = await saveDocument({ file: req.file, userId: req.user.id });
  return sendResponse(res, {
    statusCode: 201,
    message: "Document uploaded. Now submit your application",
    data: { document },
  });
});

// Owner or admin only. Other people get 404, so ids cannot be probed.
export const getDocument = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "document id");

  const doc = await Document.findById(id).select("+data");
  if (!doc) throw new ApiError(404, "Document not found");

  const allowed =
    req.user.role === ROLES.ADMIN || isSameId(doc.userId, req.user.id);
  if (!allowed) throw new ApiError(404, "Document not found");

  const bytes = Buffer.from(doc.data);
  const isPdf = doc.mimeType === "application/pdf";

  res.set({
    "Content-Type": doc.mimeType,
    "Content-Length": String(bytes.length),
    "Content-Disposition": `${isPdf ? "attachment" : "inline"}; filename="document-${doc._id}.${isPdf ? "pdf" : "webp"}"`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  });
  return res.end(bytes);
});
