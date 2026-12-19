import Order from "../modules/orders/order.model.js";
import Listing from "../modules/listings/listing.model.js";
import User from "../modules/users/user.model.js";
import Review from "../modules/reviews/review.model.js";
import SellerApplication from "../modules/sellerApplications/sellerApplication.model.js";
import {
  getRatingSummary,
  getSellerRatingSummary,
} from "../utils/reviewStats.js";
import {
  toObjectId,
  monthKeys,
  trendStartDate,
  monthOf,
  paidAmount,
  paidCount,
  refundedAmount,
  toCountMap,
  mergeMonths,
  money,
} from "../utils/analyticsHelpers.js";
import { ROLES, SELLER_STATUS } from "../constants/roles.js";
import { LISTING_STATUS } from "../constants/listing.js";
import {
  ORDER_STATUS,
  PAYMENT_STATUS,
  PAID_STATES,
  CURRENCY,
} from "../constants/order.js";

const RECENT_LIMIT = 5;
const TOP_LIMIT = 5;

// Every statistic below is calculated inside MongoDB with aggregation pipelines.
// $facet runs several pipelines over ONE indexed $match, so each dashboard needs few queries.

/* ================================ User ================================ */

export const getUserAnalytics = async (userId) => {
  const buyerId = toObjectId(userId);

  const [[orderFacet], [wishlist], recentReviews] = await Promise.all([
    Order.aggregate([
      { $match: { buyerId } },
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                totalOrders: { $sum: 1 },
                totalSpent: { $sum: paidAmount },
              },
            },
          ],
          byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
          recent: [
            { $sort: { createdAt: -1, _id: -1 } },
            { $limit: RECENT_LIMIT },
            {
              $lookup: {
                from: "users",
                localField: "sellerId",
                foreignField: "_id",
                as: "seller",
              },
            },
            { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
            {
              $project: {
                amount: 1,
                status: 1,
                paymentStatus: 1,
                createdAt: 1,
                listingId: 1,
                listingSnapshot: 1,
                sellerName: {
                  $ifNull: ["$seller.businessName", "$seller.name"],
                },
              },
            },
          ],
        },
      },
    ]),

    User.aggregate([
      { $match: { _id: buyerId } },
      {
        $project: {
          _id: 0,
          wishlistCount: { $size: { $ifNull: ["$wishlist", []] } },
        },
      },
    ]),

    Review.aggregate([
      { $match: { reviewerId: buyerId } },
      { $sort: { createdAt: -1, _id: -1 } },
      { $limit: RECENT_LIMIT },
      {
        $lookup: {
          from: "listings",
          localField: "listingId",
          foreignField: "_id",
          as: "listing",
        },
      },
      {
        $lookup: {
          from: "users",
          localField: "sellerId",
          foreignField: "_id",
          as: "seller",
        },
      },
      { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
      { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          orderId: 1,
          rating: 1,
          comment: 1,
          createdAt: 1,
          listingTitle: "$listing.title",
          listingImage: { $arrayElemAt: ["$listing.images", 0] },
          sellerName: { $ifNull: ["$seller.businessName", "$seller.name"] },
        },
      },
    ]),
  ]);

  const totals = orderFacet.totals[0] ?? { totalOrders: 0, totalSpent: 0 };

  return {
    currency: CURRENCY,
    stats: {
      totalOrders: totals.totalOrders,
      totalSpent: money(totals.totalSpent),
      wishlistCount: wishlist?.wishlistCount ?? 0,
      ordersByStatus: toCountMap(
        orderFacet.byStatus,
        Object.values(ORDER_STATUS),
      ),
    },
    recentOrders: orderFacet.recent,
    recentReviews,
  };
};

/* ================================ Seller ================================ */

export const getSellerAnalytics = async (sellerUserId, months = 12) => {
  const sellerId = toObjectId(sellerUserId);
  const keys = monthKeys(months);
  const since = trendStartDate(keys);

  const [[listingFacet], [orderFacet], ratings] = await Promise.all([
    Listing.aggregate([
      { $match: { sellerId, isDeleted: { $ne: true } } },
      {
        $facet: {
          byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
          totals: [
            {
              $group: {
                _id: null,
                totalListings: { $sum: 1 },
                totalViews: { $sum: "$views" },
              },
            },
          ],
        },
      },
    ]),

    // Sales = orders where money was taken (same rule as the seller's "My Sales" page)
    Order.aggregate([
      { $match: { sellerId, paymentStatus: { $in: PAID_STATES } } },
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                totalOrders: { $sum: 1 },
                totalRevenue: { $sum: paidAmount },
              },
            },
          ],
          byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
          monthly: [
            { $match: { createdAt: { $gte: since } } },
            {
              $group: {
                _id: monthOf("$createdAt"),
                orders: { $sum: 1 },
                revenue: { $sum: paidAmount },
              },
            },
            { $sort: { _id: 1 } },
          ],
          recent: [
            { $sort: { createdAt: -1, _id: -1 } },
            { $limit: RECENT_LIMIT },
            {
              $lookup: {
                from: "users",
                localField: "buyerId",
                foreignField: "_id",
                as: "buyer",
              },
            },
            { $unwind: { path: "$buyer", preserveNullAndEmptyArrays: true } },
            {
              $project: {
                amount: 1,
                status: 1,
                paymentStatus: 1,
                createdAt: 1,
                listingSnapshot: 1,
                buyerName: "$buyer.name",
                buyerImage: "$buyer.profileImage",
              },
            },
          ],
        },
      },
    ]),

    getSellerRatingSummary(sellerUserId),
  ]);

  const listingsByStatus = toCountMap(
    listingFacet.byStatus,
    Object.values(LISTING_STATUS),
  );
  const ordersByStatus = toCountMap(
    orderFacet.byStatus,
    Object.values(ORDER_STATUS),
  );
  const listingTotals = listingFacet.totals[0] ?? {
    totalListings: 0,
    totalViews: 0,
  };
  const orderTotals = orderFacet.totals[0] ?? {
    totalOrders: 0,
    totalRevenue: 0,
  };

  return {
    currency: CURRENCY,
    stats: {
      totalListings: listingTotals.totalListings,
      // "approved" is what is live on the marketplace; "active" is kept for completeness
      activeListings:
        listingsByStatus[LISTING_STATUS.APPROVED] +
        listingsByStatus[LISTING_STATUS.ACTIVE],
      pendingListings: listingsByStatus[LISTING_STATUS.PENDING],
      soldListings: listingsByStatus[LISTING_STATUS.SOLD],
      rejectedListings: listingsByStatus[LISTING_STATUS.REJECTED],
      totalViews: listingTotals.totalViews,
      totalOrders: orderTotals.totalOrders,
      totalRevenue: money(orderTotals.totalRevenue),
      pendingShipments: ordersByStatus[ORDER_STATUS.CONFIRMED],
      averageRating: ratings.averageRating,
      totalReviews: ratings.totalReviews,
    },
    listingStatusDistribution: listingsByStatus,
    ordersByStatus,
    monthlyTrends: mergeMonths(
      keys,
      { orders: 0, revenue: 0 },
      orderFacet.monthly,
    ).map((row) => ({ ...row, revenue: money(row.revenue) })),
    recentOrders: orderFacet.recent,
  };
};

/* ================================ Admin ================================ */

export const getAdminAnalytics = async (months = 12) => {
  const keys = monthKeys(months);
  const since = trendStartDate(keys);

  const [
    [userFacet],
    [listingFacet],
    [orderFacet],
    [applicationFacet],
    reviewSummary,
  ] = await Promise.all([
    User.aggregate([
      {
        $facet: {
          byRole: [{ $group: { _id: "$role", count: { $sum: 1 } } }],
          sellersByStatus: [
            { $match: { role: ROLES.SELLER } },
            { $group: { _id: "$sellerStatus", count: { $sum: 1 } } },
          ],
          banned: [{ $match: { isBanned: true } }, { $count: "count" }],
        },
      },
    ]),

    Listing.aggregate([
      { $match: { isDeleted: { $ne: true } } },
      {
        $facet: {
          total: [{ $count: "count" }],
          byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
          monthly: [
            { $match: { createdAt: { $gte: since } } },
            { $group: { _id: monthOf("$createdAt"), listings: { $sum: 1 } } },
            { $sort: { _id: 1 } },
          ],
          popularCategories: [
            {
              $match: {
                status: {
                  $in: [
                    LISTING_STATUS.APPROVED,
                    LISTING_STATUS.ACTIVE,
                    LISTING_STATUS.SOLD,
                  ],
                },
              },
            },
            {
              $group: {
                _id: "$categoryId",
                listings: { $sum: 1 },
                views: { $sum: "$views" },
              },
            },
            { $sort: { listings: -1, _id: 1 } },
            { $limit: TOP_LIMIT },
            {
              $lookup: {
                from: "categories",
                localField: "_id",
                foreignField: "_id",
                as: "category",
              },
            },
            { $unwind: "$category" },
            {
              $project: {
                _id: 0,
                categoryId: "$_id",
                name: "$category.name",
                slug: "$category.slug",
                image: "$category.image",
                listings: 1,
                views: 1,
              },
            },
          ],
        },
      },
    ]),

    Order.aggregate([
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                totalOrders: { $sum: 1 },
                paidOrders: { $sum: paidCount },
                totalRevenue: { $sum: paidAmount },
                refundedAmount: { $sum: refundedAmount },
              },
            },
          ],
          byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
          monthly: [
            { $match: { createdAt: { $gte: since } } },
            {
              $group: {
                _id: monthOf("$createdAt"),
                orders: { $sum: 1 },
                revenue: { $sum: paidAmount },
              },
            },
            { $sort: { _id: 1 } },
          ],
          // Orders, revenue and listings per seller
          topSellers: [
            { $match: { paymentStatus: PAYMENT_STATUS.PAID } },
            {
              $group: {
                _id: "$sellerId",
                revenue: { $sum: "$amount" },
                orders: { $sum: 1 },
              },
            },
            { $sort: { revenue: -1, _id: 1 } },
            { $limit: TOP_LIMIT },
            {
              $lookup: {
                from: "users",
                localField: "_id",
                foreignField: "_id",
                as: "seller",
              },
            },
            { $unwind: "$seller" },
            {
              $lookup: {
                from: "listings",
                let: { sellerId: "$_id" },
                pipeline: [
                  {
                    $match: {
                      $expr: { $eq: ["$sellerId", "$$sellerId"] },
                      isDeleted: { $ne: true },
                    },
                  },
                  { $count: "count" },
                ],
                as: "listingCount",
              },
            },
            {
              $project: {
                _id: 0,
                sellerId: "$_id",
                name: { $ifNull: ["$seller.businessName", "$seller.name"] },
                profileImage: "$seller.profileImage",
                revenue: 1,
                orders: 1,
                listings: {
                  $ifNull: [{ $arrayElemAt: ["$listingCount.count", 0] }, 0],
                },
              },
            },
          ],
        },
      },
    ]),

    SellerApplication.aggregate([
      {
        $facet: {
          byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
          // Applications sent, by the month they were submitted
          submitted: [
            { $match: { createdAt: { $gte: since } } },
            { $group: { _id: monthOf("$createdAt"), submitted: { $sum: 1 } } },
            { $sort: { _id: 1 } },
          ],
          // Decisions, by the month the admin made them
          decisions: [
            {
              $match: {
                reviewedAt: { $gte: since },
                status: {
                  $in: [SELLER_STATUS.APPROVED, SELLER_STATUS.REJECTED],
                },
              },
            },
            {
              $group: {
                _id: monthOf("$reviewedAt"),
                approved: {
                  $sum: {
                    $cond: [{ $eq: ["$status", SELLER_STATUS.APPROVED] }, 1, 0],
                  },
                },
                rejected: {
                  $sum: {
                    $cond: [{ $eq: ["$status", SELLER_STATUS.REJECTED] }, 1, 0],
                  },
                },
              },
            },
            { $sort: { _id: 1 } },
          ],
        },
      },
    ]),

    getRatingSummary(),
  ]);

  const usersByRole = toCountMap(userFacet.byRole, Object.values(ROLES));
  const sellersByStatus = toCountMap(
    userFacet.sellersByStatus,
    Object.values(SELLER_STATUS),
  );
  const applicationCounts = toCountMap(
    applicationFacet.byStatus,
    Object.values(SELLER_STATUS),
  );
  const orderTotals = orderFacet.totals[0] ?? {
    totalOrders: 0,
    paidOrders: 0,
    totalRevenue: 0,
    refundedAmount: 0,
  };
  const decided =
    applicationCounts[SELLER_STATUS.APPROVED] +
    applicationCounts[SELLER_STATUS.REJECTED];

  return {
    currency: CURRENCY,
    stats: {
      totalUsers: Object.values(usersByRole).reduce((a, b) => a + b, 0),
      usersByRole,
      bannedUsers: userFacet.banned[0]?.count ?? 0,
      // pending + approved, as the dashboard spec describes it
      totalSellers:
        sellersByStatus[SELLER_STATUS.PENDING] +
        sellersByStatus[SELLER_STATUS.APPROVED],
      sellersByStatus,
      totalListings: listingFacet.total[0]?.count ?? 0,
      totalOrders: orderTotals.totalOrders,
      paidOrders: orderTotals.paidOrders,
      totalRevenue: money(orderTotals.totalRevenue),
      refundedAmount: money(orderTotals.refundedAmount),
      pendingSellerApplications: applicationCounts[SELLER_STATUS.PENDING],
      averageRating: reviewSummary.averageRating,
      totalReviews: reviewSummary.totalReviews,
    },
    ordersByStatus: toCountMap(
      orderFacet.byStatus,
      Object.values(ORDER_STATUS),
    ),
    listingStatusDistribution: toCountMap(
      listingFacet.byStatus,
      Object.values(LISTING_STATUS),
    ),
    popularCategories: listingFacet.popularCategories,
    topSellers: orderFacet.topSellers.map((row) => ({
      ...row,
      revenue: money(row.revenue),
    })),
    // One row per month for charts: listings created, orders placed, revenue
    monthlyTrends: mergeMonths(
      keys,
      { listings: 0, orders: 0, revenue: 0 },
      listingFacet.monthly,
      orderFacet.monthly,
    ).map((row) => ({ ...row, revenue: money(row.revenue) })),
    sellerApplications: {
      counts: applicationCounts,
      approvalRate: decided
        ? Math.round(
            (applicationCounts[SELLER_STATUS.APPROVED] / decided) * 100,
          )
        : null,
      trends: mergeMonths(
        keys,
        { submitted: 0, approved: 0, rejected: 0 },
        applicationFacet.submitted,
        applicationFacet.decisions,
      ),
    },
  };
};
