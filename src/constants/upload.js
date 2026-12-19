export const MB = 1024 * 1024;

// Vercel Functions reject request bodies above 4.5 MB before our code runs.
// 4 MB leaves room for the multipart envelope. Tell users and compress on the client.
export const UPLOAD_LIMITS = Object.freeze({
  listing: 4 * MB,
  profile: 2 * MB,
  document: 4 * MB,
});

export const IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const DOCUMENT_MIME_TYPES = [...IMAGE_MIME_TYPES, "application/pdf"];
