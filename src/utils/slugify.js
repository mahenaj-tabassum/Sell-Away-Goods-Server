import crypto from "crypto";

// "Home & Garden" -> "home-and-garden"
export const slugify = (text) => {
  const slug = String(text)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 60)
    .replace(/^-+|-+$/g, "");

  // Names with no latin letters or digits (e.g. only Bangla) get a random slug
  return slug || `category-${crypto.randomBytes(3).toString("hex")}`;
};
