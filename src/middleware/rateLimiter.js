import { rateLimit, ipKeyGenerator } from "express-rate-limit";

// Logged-in requests are counted per user, everyone else per IP
const byUserOrIp = (req) => req.user?.id ?? ipKeyGenerator(req.ip);

const makeLimiter = ({ windowMs, limit, message, code, perUser = false }) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    ...(perUser && { keyGenerator: byUserOrIp }),
    message: { success: false, message, ...(code && { code }) },
  });

export const apiLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  limit: (req) => (req.method === "GET" ? 3000 : 500),
  message: "Too many requests, please try again later.",
});

// AI calls cost money, so they get a much stricter limit
export const aiLimiter = makeLimiter({
  windowMs: 60 * 1000,
  limit: 10,
  message: "You are sending messages too fast. Please wait a minute.",
  code: "AI_RATE_LIMITED",
});

export const uploadLimiter = makeLimiter({
  windowMs: 10 * 60 * 1000,
  limit: 40,
  perUser: true,
  message: "Too many uploads. Please wait a few minutes.",
  code: "UPLOAD_RATE_LIMITED",
});

export const guestUploadLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  message: "Too many uploads from this network. Please try again later.",
  code: "UPLOAD_RATE_LIMITED",
});

export const paymentLimiter = makeLimiter({
  windowMs: 10 * 60 * 1000,
  limit: 20,
  perUser: true,
  message: "Too many payment attempts. Please wait a few minutes.",
  code: "PAYMENT_RATE_LIMITED",
});

export const applicationLimiter = makeLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  perUser: true,
  message: "Too many applications submitted. Please try again later.",
  code: "APPLICATION_RATE_LIMITED",
});
