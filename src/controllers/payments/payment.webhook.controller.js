import { getStripe } from "../../config/stripe.js";
import {
  finalizePaidSession,
  failSession,
  recordPaymentError,
  reconcileRefund,
} from "../../services/payment.service.js";

// Mounted in app.js with express.raw(), so req.body is the untouched Buffer
export const handleWebhook = async (req, res) => {
  if (!process.env.STRIPE_WEBHOOK_SECRET) {
    console.warn("⚠️ Webhook received but STRIPE_WEBHOOK_SECRET is not set");
    return res
      .status(503)
      .json({ success: false, message: "Webhook not configured" });
  }
  let event;
  try {
    event = getStripe().webhooks.constructEvent(
      req.body,
      req.headers["stripe-signature"],
      process.env.STRIPE_WEBHOOK_SECRET,
    );
  } catch (err) {
    console.warn("⚠️  Webhook signature check failed:", err.message);
    return res
      .status(400)
      .json({ success: false, message: "Invalid webhook signature" });
  }

  try {
    const object = event.data.object;
    let result;

    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
        // Unpaid sessions (async methods) are ignored inside; the later event completes them
        result = await finalizePaidSession(object);
        console.log(
          "Webhook result:",
          object.id,
          result.outcome,
          result.reason ?? "",
        );
        break;

      case "checkout.session.async_payment_failed":
        await failSession(object.id, "async_payment_failed");
        break;

      case "checkout.session.expired":
        await failSession(object.id, "session_expired");
        break;

      case "payment_intent.payment_failed":
        await recordPaymentError(
          object.metadata?.transactionId,
          object.last_payment_error,
        );
        break;

      // Refund reached its final state at the gateway
      case "refund.updated":
      case "refund.failed":
      case "charge.refund.updated":
        await reconcileRefund(object);
        break;

      default:
        break; // other events are not needed
    }

    return res.json({
      received: true,
      outcome: result?.outcome,
      reason: result?.reason,
    });
  } catch (err) {
    console.error(`❌ Webhook ${event.type} failed:`, err.message);
    // A 500 makes Stripe retry later
    return res.status(500).json({ received: false });
  }
};
