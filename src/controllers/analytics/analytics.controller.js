import User from "../../modules/users/user.model.js";
import ApiError from "../../utils/ApiError.js";
import asyncHandler from "../../utils/asyncHandler.js";
import sendResponse from "../../utils/sendResponse.js";
import { cleanQuery } from "../../utils/listingQuery.js";
import { ROLES } from "../../constants/roles.js";
import {
  getUserAnalytics,
  getSellerAnalytics,
  getAdminAnalytics,
} from "../../services/analytics.service.js";
import {
  analyticsQuerySchema,
  sellerIdParamSchema,
} from "../../validators/analytics.validator.js";

// The id always comes from the verified token, so nobody can read another user's numbers
export const getUserDashboard = asyncHandler(async (req, res) =>
  sendResponse(res, {
    message: "User dashboard fetched",
    data: await getUserAnalytics(req.user.id),
  }),
);

export const getSellerDashboard = asyncHandler(async (req, res) => {
  const { months } = analyticsQuerySchema.parse(cleanQuery(req.query));

  return sendResponse(res, {
    message: "Seller dashboard fetched",
    data: await getSellerAnalytics(req.user.id, months),
  });
});

export const getAdminDashboard = asyncHandler(async (req, res) => {
  const { months } = analyticsQuerySchema.parse(cleanQuery(req.query));

  return sendResponse(res, {
    message: "Admin dashboard fetched",
    data: await getAdminAnalytics(months),
  });
});

// Admin looks at one seller's listings, sales and rating
export const getAdminSellerDashboard = asyncHandler(async (req, res) => {
  const { sellerId } = sellerIdParamSchema.parse(req.params);
  const { months } = analyticsQuerySchema.parse(cleanQuery(req.query));

  const seller = await User.findOne({ _id: sellerId, role: ROLES.SELLER })
    .select("name email profileImage businessName sellerStatus isBanned")
    .lean();
  if (!seller) throw new ApiError(404, "Seller not found");

  return sendResponse(res, {
    message: "Seller analytics fetched",
    data: { seller, ...(await getSellerAnalytics(sellerId, months)) },
  });
});
