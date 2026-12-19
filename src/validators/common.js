import { z } from "zod";

const isProduction = () => process.env.NODE_ENV === "production";

const allowedHosts = () =>
  (process.env.IMAGE_HOST_ALLOWLIST || "")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);

// One rule for every stored image URL (listing images, profile image)
export const imageUrl = z
  .url({ protocol: /^https?$/, message: "Image must be a valid http(s) URL" })
  .max(500, "Image URL is too long")
  .refine((value) => !isProduction() || value.startsWith("https://"), {
    message: "Image URL must use https",
  })
  .refine(
    (value) => {
      const hosts = allowedHosts(); // empty list = any host (see .env notes)
      if (hosts.length === 0) return true;
      try {
        return hosts.includes(new URL(value).hostname.toLowerCase());
      } catch {
        return false;
      }
    },
    { message: "Images must be uploaded through Sell Away Goods" },
  );
