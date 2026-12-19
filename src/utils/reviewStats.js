import mongoose from "mongoose";
import Review from "../modules/reviews/review.model.js";

const emptyDistribution = () => ({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });

// Average rating, total count and star breakdown, all calculated inside MongoDB.
// `match` must already use ObjectIds (aggregate() does not cast strings).
export const getRatingSummary = async (match = {}) => {
  const [result] = await Review.aggregate([
    { $match: match },
    {
      $facet: {
        overall: [
          {
            $group: {
              _id: null,
              average: { $avg: "$rating" },
              count: { $sum: 1 },
            },
          },
        ],
        byRating: [{ $group: { _id: "$rating", count: { $sum: 1 } } }],
      },
    },
  ]);

  const overall = result?.overall?.[0];
  const distribution = emptyDistribution();
  for (const row of result?.byRating ?? []) distribution[row._id] = row.count;

  return {
    averageRating: overall ? Math.round(overall.average * 10) / 10 : 0,
    totalReviews: overall?.count ?? 0,
    distribution,
  };
};

export const getSellerRatingSummary = (sellerId) =>
  getRatingSummary({ sellerId: new mongoose.Types.ObjectId(String(sellerId)) });

export const getListingRatingSummary = (listingId) =>
  getRatingSummary({
    listingId: new mongoose.Types.ObjectId(String(listingId)),
  });
