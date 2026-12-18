const USER_PROTECTED = [
  "_id",
  "id",
  "email",
  "emailVerified",
  "role",
  "sellerStatus",
  "isBanned",
  "wishlist",
  "createdAt",
  "updatedAt",
];

const LISTING_PROTECTED = [
  "_id",
  "id",
  "sellerId",
  "status",
  "isFeatured",
  "views",
  "isDeleted",
  "createdAt",
  "updatedAt",
];

const stripFields = (fields) => (req, res, next) => {
  if (req.body && typeof req.body === "object") {
    for (const field of fields) delete req.body[field];
  }
  next();
};

// Profile update routes: users can never change role, ban state, etc.
export const stripUserProtectedFields = stripFields(USER_PROTECTED);

// Listing create/update routes: sellers can never set status, owner, featured, views
export const stripListingProtectedFields = stripFields(LISTING_PROTECTED);
