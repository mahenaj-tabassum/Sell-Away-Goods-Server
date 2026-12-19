import sharp from "sharp";
import Upload from "../modules/uploads/upload.model.js";
import Document from "../modules/uploads/document.model.js";
import ApiError from "../utils/ApiError.js";
import { getServerUrl } from "../config/stripe.js";

const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp"]);
const MAX_PIXELS = 50_000_000; // blocks "decompression bomb" images
const IMGBB_URL = "https://api.imgbb.com/1/upload";
const IMGBB_TIMEOUT_MS = 20_000;
const MAX_DOCUMENTS_PER_USER = 5;
const DOCUMENT_PATH = "/api/v1/uploads/documents/";
const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

const IMAGE_PRESETS = {
  listing: { maxDimension: 1600, quality: 82 },
  profile: { maxDimension: 512, quality: 85, square: true },
  document: { maxDimension: 2400, quality: 90 },
};

const invalidImage = () =>
  new ApiError(
    400,
    "The file is not a valid image (JPG, PNG or WebP only)",
    [{ field: "file", message: "Invalid or corrupted image" }],
    "INVALID_FILE",
  );

const providerError = () =>
  new ApiError(
    502,
    "The image host did not accept the upload. Please try again",
    null,
    "UPLOAD_PROVIDER_ERROR",
  );

/* ------------------------------ Images ------------------------------ */

// Checks the REAL content (not the file name or the browser's mime type),
// then re-encodes it. Re-encoding removes EXIF/GPS data and any hidden payload.
const processImage = async (buffer, preset) => {
  try {
    const options = { limitInputPixels: MAX_PIXELS, failOn: "error" };

    const meta = await sharp(buffer, options).metadata();
    if (!ALLOWED_FORMATS.has(meta.format)) throw invalidImage();

    const resize = preset.square
      ? {
          width: preset.maxDimension,
          height: preset.maxDimension,
          fit: "cover",
        }
      : {
          width: preset.maxDimension,
          height: preset.maxDimension,
          fit: "inside",
          withoutEnlargement: true,
        };

    const { data, info } = await sharp(buffer, options)
      .rotate() // apply the EXIF orientation before the metadata is dropped
      .resize(resize)
      .webp({ quality: preset.quality })
      .toBuffer({ resolveWithObject: true });

    return {
      buffer: data,
      mimeType: "image/webp",
      size: info.size,
      width: info.width,
      height: info.height,
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw invalidImage();
  }
};

// The API key is read here only, from backend environment variables
const uploadToImgBB = async (buffer) => {
  const apiKey = process.env.IMGBB_API_KEY;
  if (!apiKey) {
    throw new ApiError(
      503,
      "Image uploads are not available right now",
      null,
      "UPLOAD_NOT_CONFIGURED",
    );
  }

  const form = new FormData();
  form.append(
    "image",
    new Blob([buffer], { type: "image/webp" }),
    "upload.webp",
  );

  let response;
  try {
    response = await fetch(`${IMGBB_URL}?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(IMGBB_TIMEOUT_MS),
    });
  } catch (err) {
    // Only the error type is logged, never the request URL (it contains the key)
    console.error("❌ ImgBB request failed:", err.name);
    throw providerError();
  }

  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.success || !body.data?.url) {
    console.error(
      "❌ ImgBB rejected the upload:",
      response.status,
      body?.error?.message ?? "",
    );
    throw providerError();
  }
  return body.data;
};

export const saveImage = async ({ file, purpose, userId = null }) => {
  const processed = await processImage(file.buffer, IMAGE_PRESETS[purpose]);
  const hosted = await uploadToImgBB(processed.buffer);

  try {
    await Upload.create({
      userId,
      purpose,
      providerId: hosted.id,
      url: hosted.url,
      thumbUrl: hosted.thumb?.url,
      deleteUrl: hosted.delete_url,
      mimeType: processed.mimeType,
      size: processed.size,
      width: processed.width,
      height: processed.height,
    });
  } catch (err) {
    // The image is already hosted, so a failed record must not fail the request
    console.error("⚠️  Could not save the upload record:", err.message);
  }

  return {
    url: hosted.url,
    thumbUrl: hosted.thumb?.url ?? null,
    width: processed.width,
    height: processed.height,
    size: processed.size,
    mimeType: processed.mimeType,
  };
};

/* ----------------------------- Documents ----------------------------- */

export const documentUrl = (id) => `${getServerUrl()}${DOCUMENT_PATH}${id}`;

// Accepts the URL returned by the upload endpoint (or just the id). Returns the id or null.
export const parseDocumentRef = (value) => {
  const text = String(value ?? "").trim();
  const prefix = `${getServerUrl()}${DOCUMENT_PATH}`;
  const id = text.startsWith(prefix) ? text.slice(prefix.length) : text;
  return OBJECT_ID_REGEX.test(id) ? id : null;
};

const isPdf = (buffer) => buffer.subarray(0, 5).toString("latin1") === "%PDF-";
const cleanName = (name) =>
  String(name ?? "")
    .replace(/[^\w.\- ]/g, "")
    .slice(0, 100) || "document";

export const saveDocument = async ({ file, userId }) => {
  const count = await Document.countDocuments({ userId });
  if (count >= MAX_DOCUMENTS_PER_USER) {
    throw new ApiError(
      429,
      "You have reached the document upload limit. Contact support",
      null,
      "DOCUMENT_LIMIT_REACHED",
    );
  }

  let stored;
  if (isPdf(file.buffer)) {
    stored = {
      buffer: file.buffer,
      mimeType: "application/pdf",
      size: file.buffer.length,
    };
  } else {
    stored = await processImage(file.buffer, IMAGE_PRESETS.document);
  }

  const doc = await Document.create({
    userId,
    originalName: cleanName(file.originalname),
    mimeType: stored.mimeType,
    size: stored.size,
    data: stored.buffer,
  });

  return {
    id: String(doc._id),
    url: documentUrl(doc._id),
    mimeType: stored.mimeType,
    size: stored.size,
  };
};
