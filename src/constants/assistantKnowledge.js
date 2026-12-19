export const PLATFORM_KNOWLEDGE = `
ABOUT Sell Away Goods
Sell Away Goods is a community marketplace for buying and selling pre-owned goods. All prices are in BDT.

ACCOUNTS AND ROLES
- Anyone can register as a Buyer (active immediately) or choose "I want to Sell".
- Choosing "I want to Sell" creates a seller account that stays pending until an admin approves it. Pending sellers can log in but cannot create listings.
- Existing buyers can use the "Become a Seller" page: submit business name, business description and an NID/document. An admin approves or rejects it and the user is notified.
- Sellers can also buy products.

SELLING
- Only approved sellers can create listings (title, description, category, condition, price, location, images).
- New listings are "pending" until an admin approves them. Only approved listings appear on the marketplace.
- Editing an approved or rejected listing sends it back for admin re-approval.
- A sold listing cannot be edited. A listing with an order in progress (confirmed or shipped) cannot be edited or deleted.
- Admins can reject, remove or feature listings, and sellers are notified.
- When a paid order is confirmed the seller is notified, ships the item and marks it as shipped.

BUYING AND PAYMENT
- Browse or search, open a listing and click Buy Now, then confirm shipping details and pay securely through Stripe Checkout.
- The price you pay is always the current listing price from our database. No extra fee is added at checkout.
- Each item is one-of-a-kind. You cannot buy your own listing. When one buyer pays, other buyers' open orders for that item are cancelled. If two payments happen at the same moment, the later one is refunded automatically.
- Payment is verified on our server before an order becomes "confirmed". A buyer can cancel an order only while it is pending and unpaid.
- Delivery arrangements are between buyer and seller using the shipping address given at checkout. Delivery time and method are not set by the platform.

ORDER STAGES
pending -> confirmed (payment received) -> shipped (seller) -> delivered (buyer confirms receipt). Orders can also be cancelled or refunded.

REFUNDS
- After paying, while the order is confirmed or shipped, the buyer can send a refund request with a reason.
- An admin reviews it. If approved, the money is returned to the original payment method and the item goes back on sale. If rejected, the buyer sees the admin's reason.
- Refunds are not available after the order is marked delivered.

REVIEWS
- After you mark an order as delivered you can leave a 1-5 star rating and an optional comment for the seller.
- Only delivered orders can be reviewed, and only once per order. Ratings build the seller's trust score.

OTHER FEATURES
- Wishlist: save listings to view later.
- Receipts: buyers can download a receipt for paid orders.
- Notifications: shown for listing decisions, seller applications, payments and order updates.
- Support: use the Contact page.

CONDITION GUIDE
- new: unused, typically unopened or with tags.
- like-new: used very lightly, almost no signs of wear, fully working.
- used: previously owned with visible normal wear; always check the photos and description.
- refurbished: repaired or restored to working order, often by a seller or technician; ask about what was fixed.
Tip: condition is chosen by the seller, so read the description and look at every photo.

PRICE TIPS
- Compare similar listings in the same category and condition.
- Better condition and original accessories justify higher prices.
- Sellers should price slightly below similar active listings to sell faster.
`.trim();

export const STARTER_PROMPTS = [
  "I need a used iPhone under 30,000 BDT in Dhaka",
  "What does 'like-new' condition mean?",
  "How do I pay safely on Sell Away Goods?",
  "How do I become a seller?",
  "What happens if I want a refund?",
  "Show me cheap furniture",
];
