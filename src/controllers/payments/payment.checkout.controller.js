import Payment from "../../modules/payments/payment.model.js";
import Order from "../../modules/orders/order.model.js";
import Listing from "../../modules/listings/listing.model.js";
import ApiError from "../../utils/ApiError.js";
import asyncHandler from "../../utils/asyncHandler.js";
import sendResponse from "../../utils/sendResponse.js";
import { isSameId } from "../../utils/ownership.js";
import { buildPublicFilter } from "../../utils/listingQuery.js";
import { generateTransactionId } from "../../utils/transactionId.js";
import {
  getStripe,
  getCurrency,
  toMinorUnits,
  getClientUrl,
  getServerUrl,
} from "../../config/stripe.js";
import {
  finalizePaidSession,
  failSession,
  markPaymentFailed,
} from "../../services/payment.service.js";
import { ORDER_STATUS, PAYMENT_STATUS } from "../../constants/order.js";
import {
  initializePaymentSchema,
  successCallbackQuerySchema,
  cancelCallbackQuerySchema,
} from "../../validators/payment.validator.js";

const SESSION_LIFETIME_MS = 35 * 60 * 1000; // Stripe requires at least 30 minutes

const gatewayError = () =>
  new ApiError(
    502,
    "The payment gateway is not responding. Please try again",
    null,
    "PAYMENT_GATEWAY_ERROR",
  );

const checkoutData = ({
  url,
  sessionId,
  transactionId,
  order,
  amount,
  expiresAt,
}) => ({
  checkoutUrl: url,
  sessionId,
  transactionId,
  orderId: order._id,
  amount,
  currency: getCurrency().toUpperCase(),
  expiresAt,
});

/* ----------------------------- Initialize ----------------------------- */

export const initializePayment = asyncHandler(async (req, res) => {
  const { orderId } = initializePaymentSchema.parse(req.body ?? {});
  const stripe = getStripe();

  const order = await Order.findById(orderId).select("-__v").lean();
  if (!order) throw new ApiError(404, "Order not found");

  if (!isSameId(order.buyerId, req.user.id)) {
    throw new ApiError(
      403,
      "You do not have access to this resource",
      null,
      "FORBIDDEN_NOT_OWNER",
    );
  }

  if (order.paymentStatus === PAYMENT_STATUS.PAID) {
    throw new ApiError(
      409,
      "This order has already been paid",
      null,
      "ORDER_ALREADY_PAID",
    );
  }
  // Cancelled, refunded or otherwise closed orders can never start a payment
  if (
    order.status !== ORDER_STATUS.PENDING ||
    ![PAYMENT_STATUS.UNPAID, PAYMENT_STATUS.FAILED].includes(
      order.paymentStatus,
    )
  ) {
    throw new ApiError(
      409,
      `This order is ${order.status} and cannot be paid`,
      null,
      "ORDER_NOT_PAYABLE",
    );
  }

  // The listing must still be on sale
  const listing = await Listing.findOne({
    ...(await buildPublicFilter()),
    _id: order.listingId,
  })
    .select("title images price")
    .lean();
  if (!listing) {
    throw new ApiError(
      409,
      "This listing is no longer available",
      null,
      "LISTING_UNAVAILABLE",
    );
  }

  const alreadySold = await Order.exists({
    listingId: order.listingId,
    paymentStatus: PAYMENT_STATUS.PAID,
  });
  if (alreadySold) {
    throw new ApiError(
      409,
      "This item has already been sold",
      null,
      "LISTING_ALREADY_SOLD",
    );
  }

  // The amount is ALWAYS the current price in the database
  const amount = listing.price;
  const currency = getCurrency();
  const unitAmount = toMinorUnits(amount, currency);

  if (amount !== order.amount) {
    await Order.updateOne(
      { _id: order._id, status: ORDER_STATUS.PENDING },
      {
        $set: {
          amount,
          "listingSnapshot.price": amount,
          "listingSnapshot.title": listing.title,
          "listingSnapshot.image": listing.images[0],
        },
      },
    );
  }

  // Earlier unfinished attempts: reuse the open one, close the others
  const earlier = await Payment.find({
    orderId,
    status: PAYMENT_STATUS.PENDING,
  })
    .sort({ createdAt: -1 })
    .lean();

  for (const [index, previous] of earlier.entries()) {
    if (!previous.gatewaySessionId) {
      await markPaymentFailed({ _id: previous._id }, "no_session");
      continue;
    }

    let session;
    try {
      session = await stripe.checkout.sessions.retrieve(
        previous.gatewaySessionId,
      );
    } catch (err) {
      console.error("❌ Stripe retrieve failed:", err.message);
      throw gatewayError();
    }

    // It was actually paid (callback not processed yet): finish it now
    if (session.payment_status === "paid") {
      await finalizePaidSession(session);
      throw new ApiError(
        409,
        "This order has already been paid",
        null,
        "ORDER_ALREADY_PAID",
      );
    }

    if (session.status === "open") {
      const sameOffer =
        index === 0 &&
        session.amount_total === unitAmount &&
        session.currency === currency;

      if (sameOffer) {
        return sendResponse(res, {
          message: "Payment session is ready",
          data: checkoutData({
            url: session.url,
            sessionId: session.id,
            transactionId: previous.transactionId,
            order,
            amount,
            expiresAt: new Date(session.expires_at * 1000),
          }),
        });
      }

      try {
        await stripe.checkout.sessions.expire(session.id);
      } catch (err) {
        console.warn("⚠️  Could not expire old session:", err.message);
      }
    }

    await markPaymentFailed({ _id: previous._id }, "replaced_by_new_session");
  }

  // New attempt: our record first, then the gateway session
  const payment = await Payment.create({
    orderId: order._id,
    transactionId: generateTransactionId(),
    amount,
    method: "stripe",
    status: PAYMENT_STATUS.PENDING,
  });

  const serverUrl = getServerUrl();
  const image = listing.images.find((url) => url.startsWith("https://"));
  const expiresAt = new Date(Date.now() + SESSION_LIFETIME_MS);

  let session;
  try {
    session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        client_reference_id: payment.transactionId,
        customer_email: req.user.email,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency,
              unit_amount: unitAmount,
              product_data: {
                name: listing.title,
                ...(image && { images: [image] }),
              },
            },
          },
        ],
        metadata: {
          orderId: String(order._id),
          paymentId: String(payment._id),
          transactionId: payment.transactionId,
          buyerId: req.user.id,
        },
        payment_intent_data: {
          metadata: {
            orderId: String(order._id),
            transactionId: payment.transactionId,
          },
        },
        success_url: `${serverUrl}/api/v1/payments/callback/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${serverUrl}/api/v1/payments/callback/cancel?txn=${payment.transactionId}`,
        expires_at: Math.floor(expiresAt.getTime() / 1000),
      },
      { idempotencyKey: `checkout-${payment._id}` },
    );
  } catch (err) {
    console.error("❌ Stripe session creation failed:", err.message);
    await markPaymentFailed({ _id: payment._id }, "session_creation_failed");

    if (err.code === "amount_too_small") {
      throw new ApiError(
        400,
        "The amount is below the minimum the payment gateway accepts",
        null,
        "AMOUNT_TOO_SMALL",
      );
    }
    throw gatewayError();
  }

  await Payment.updateOne(
    { _id: payment._id },
    { $set: { gatewaySessionId: session.id } },
  );

  return sendResponse(res, {
    statusCode: 201,
    message: "Payment started. Redirect the buyer to checkoutUrl",
    data: checkoutData({
      url: session.url,
      sessionId: session.id,
      transactionId: payment.transactionId,
      order,
      amount,
      expiresAt,
    }),
  });
});

/* ------------------------------ Callbacks ------------------------------ */

const redirectTo = (res, path, params = {}) => {
  const url = new URL(`${getClientUrl()}${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value != null) url.searchParams.set(key, String(value));
  }
  return res.redirect(303, url.toString());
};

// Stripe sends the buyer here after paying. The redirect itself proves nothing:
// the session is fetched again from Stripe and verified before anything changes.
export const paymentSuccessCallback = asyncHandler(async (req, res) => {
  const parsed = successCallbackQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return redirectTo(res, "/payment/failed", { reason: "invalid_request" });
  }
  const { session_id: sessionId } = parsed.data;

  const payment = await Payment.findOne({ gatewaySessionId: sessionId })
    .select("orderId transactionId")
    .lean();
  if (!payment) {
    return redirectTo(res, "/payment/failed", { reason: "payment_not_found" });
  }

  const info = {
    orderId: String(payment.orderId),
    transactionId: payment.transactionId,
  };

  try {
    const session = await getStripe().checkout.sessions.retrieve(sessionId);
    const result = await finalizePaidSession(session);

    switch (result.outcome) {
      case "PAID":
      case "ALREADY_PROCESSED":
        return redirectTo(res, "/payment/success", info);
      case "REFUNDED":
        return redirectTo(res, "/payment/failed", {
          ...info,
          reason: "item_unavailable",
        });
      case "NOT_PAID":
        return redirectTo(res, "/payment/failed", {
          ...info,
          reason: "not_paid",
        });
      default:
        return redirectTo(res, "/payment/failed", {
          ...info,
          reason: "verification_failed",
        });
    }
  } catch (err) {
    console.error("❌ Success callback error:", err.message);
    return redirectTo(res, "/payment/failed", {
      ...info,
      reason: "verification_error",
    });
  }
});

// The buyer pressed "back" on the Stripe page
export const paymentCancelCallback = asyncHandler(async (req, res) => {
  const parsed = cancelCallbackQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return redirectTo(res, "/payment/failed", { reason: "invalid_request" });
  }

  const payment = await Payment.findOne({ transactionId: parsed.data.txn })
    .select("orderId transactionId gatewaySessionId status")
    .lean();
  if (!payment) {
    return redirectTo(res, "/payment/failed", { reason: "payment_not_found" });
  }

  const info = {
    orderId: String(payment.orderId),
    transactionId: payment.transactionId,
  };

  try {
    if (payment.status === PAYMENT_STATUS.PENDING && payment.gatewaySessionId) {
      const stripe = getStripe();
      const session = await stripe.checkout.sessions.retrieve(
        payment.gatewaySessionId,
      );

      // Paid just before pressing back: complete it instead
      if (session.payment_status === "paid") {
        const result = await finalizePaidSession(session);
        const ok = ["PAID", "ALREADY_PROCESSED"].includes(result.outcome);
        return redirectTo(res, ok ? "/payment/success" : "/payment/failed", {
          ...info,
          ...(ok ? {} : { reason: "item_unavailable" }),
        });
      }

      // Close the session so it can no longer be paid, then record the cancellation
      if (session.status === "open") {
        try {
          await stripe.checkout.sessions.expire(session.id);
        } catch (err) {
          console.warn("⚠️  Could not expire session:", err.message);
        }
      }
      // The order stays unpaid, so the buyer can try again
      await failSession(session.id, "cancelled_by_buyer", {
        markOrderFailed: false,
      });
    }
  } catch (err) {
    console.error("❌ Cancel callback error:", err.message);
  }

  return redirectTo(res, "/payment/cancelled", info);
});
