import mongoose from "mongoose";
import { jwtVerify, errors } from "jose";
import { getJwtConfig } from "../config/auth.js";
import User from "../modules/users/user.model.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { ROLES } from "../constants/roles.js";

const ALLOWED_ALGORITHMS = ["EdDSA", "RS256", "ES256"];

const extractToken = (req) => {
  const header = req.headers.authorization;
  if (!header) return null;
  const [scheme, token] = header.split(" ");
  return scheme?.toLowerCase() === "bearer" && token ? token : null;
};

const verifyToken = async (token) => {
  const { jwks, issuer, audience } = getJwtConfig();

  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer,
      audience,
      algorithms: ALLOWED_ALGORITHMS,
    });
    return payload;
  } catch (err) {
    // Expired token (check first: JWTExpired is a kind of claim validation error)
    if (err instanceof errors.JWTExpired) {
      throw new ApiError(
        401,
        "Token expired. Please sign in again.",
        null,
        "TOKEN_EXPIRED",
      );
    }

    // Could not reach the Better Auth JWKS endpoint
    const keySetUnreachable =
      err.code === "ERR_JWKS_TIMEOUT" ||
      err.code === "ERR_JOSE_GENERIC" ||
      !(err instanceof errors.JOSEError);
    if (keySetUnreachable) {
      console.error("❌ JWKS fetch failed:", err.message);
      throw new ApiError(
        503,
        "Authentication service is temporarily unavailable",
        null,
        "AUTH_SERVICE_UNAVAILABLE",
      );
    }

    // Bad signature, wrong issuer/audience, malformed token, etc.
    if (process.env.NODE_ENV !== "production") {
      console.warn(`⚠️  JWT rejected [${err.code}]: ${err.message}`);
    }
    throw new ApiError(401, "Invalid token", null, "INVALID_TOKEN");
  }
};

export const authenticate = asyncHandler(async (req, res, next) => {
  const token = extractToken(req);
  if (!token) {
    throw new ApiError(401, "Authentication required", null, "NO_TOKEN");
  }

  const payload = await verifyToken(token);

  const userId = payload.sub || payload.id;
  if (!userId || !mongoose.isValidObjectId(userId)) {
    throw new ApiError(401, "Invalid token", null, "INVALID_TOKEN");
  }

  // Database is the source of truth for role, seller status and ban state
  const user = await User.findById(userId)
    .select("name email profileImage role sellerStatus isBanned")
    .lean();

  if (!user) {
    throw new ApiError(401, "Account not found", null, "USER_NOT_FOUND");
  }

  if (user.isBanned) {
    throw new ApiError(
      403,
      "Your account has been banned",
      null,
      "ACCOUNT_BANNED",
    );
  }

  req.user = {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    profileImage: user.profileImage ?? null,
    role: Object.values(ROLES).includes(user.role) ? user.role : ROLES.USER,
    sellerStatus: user.sellerStatus ?? null,
  };

  next();
});
