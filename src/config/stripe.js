import Stripe from "stripe";

let client;

export const getStripe = () => {
  if (!client) {
    client = new Stripe(process.env.STRIPE_SECRET_KEY, {
      maxNetworkRetries: 2,
    });
  }
  return client;
};

export const getCurrency = () =>
  (process.env.STRIPE_CURRENCY || "bdt").toLowerCase();

const ZERO_DECIMAL = new Set([
  "bif",
  "clp",
  "djf",
  "gnf",
  "jpy",
  "kmf",
  "krw",
  "mga",
  "pyg",
  "rwf",
  "ugx",
  "vnd",
  "vuv",
  "xaf",
  "xof",
  "xpf",
]);

// Stripe wants the smallest currency unit (BDT 285.50 -> 28550)
export const toMinorUnits = (amount, currency = getCurrency()) =>
  ZERO_DECIMAL.has(String(currency).toLowerCase())
    ? Math.round(amount)
    : Math.round(amount * 100);

export const getClientUrl = () =>
  process.env.CLIENT_URL.split(",")[0].trim().replace(/\/+$/, "");

export const getServerUrl = () =>
  process.env.SERVER_URL.trim().replace(/\/+$/, "");
