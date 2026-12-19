# Sell Away Goods — Backend API

RESTful backend for **Sell Away Goods**, a role-based community marketplace where people buy and sell pre-owned products. It handles authentication checks, role-based authorization, listings and moderation, orders, Stripe payments and refunds, reviews, notifications, uploads, an AI shopping assistant and MongoDB aggregation analytics.

> Formerly "Bechedaw.com". The project is now named **Sell Away Goods**.

## 🔗 Links

|                    |                                                               |
| ------------------ | ------------------------------------------------------------- |
| Live API           | `https://<your-server>.vercel.app` (health: `/api/v1/health`) |
| Live site (client) | `https://<your-client>.vercel.app`                            |
| Client repository  | https://github.com/mahenaj-tabassum/Sell-Away-Goods-Client    |
| Server repository  | https://github.com/mahenaj-tabassum/Sell-Away-Goods-Server    |
| Frontend API guide | [`REQUIREMENT.md`](./REQUIREMENT.md)                          |


## ✨ Key features

- **Authentication & RBAC** — Better Auth issues JWTs on the frontend; this API verifies them against the Better Auth JWKS endpoint (`jose`). Roles: `admin`, `user`, `seller`. Role, seller status and ban state are always read from the database, never from the token.
- **Seller onboarding** — register as seller (pending) or apply later with business info + private NID/document upload; admin approve/reject with notifications; pending sellers are blocked from seller APIs.
- **Listings** — seller CRUD with soft delete, admin moderation (approve / reject / feature / remove), re-approval on edit, protection against editing listings with an order in progress.
- **Search, filter, sort, pagination** — all executed in MongoDB (title/description, category, price range, condition, location; newest / price / popularity).
- **Orders** — pending → confirmed → shipped → delivered, plus cancelled / refunded; price always taken from the database; one open order per buyer per listing; one paid order per listing.
- **Payments (Stripe Checkout)** — server-side verification, signed webhooks, unique transaction ids, duplicate-payment protection, automatic refund if an item sold during payment.
- **Refunds** — buyer request → admin approve/reject → real Stripe refund with webhook reconciliation.
- **Reviews & seller rating** — one review per delivered order; rating summaries via aggregation.
- **Notifications** — in-app inbox for listing decisions, seller applications, payments, shipping, refunds and account changes (auto-deleted after 90 days).
- **Wishlist**, **PDF receipts** (pdfkit), **image uploads** (ImgBB, re-encoded with sharp), **private document storage** (MongoDB).
- **Analytics** — user, seller and admin dashboards built with `$facet`, `$group`, `$lookup`, `$project`, `$sort` pipelines.
- **AI shopping assistant** — Gemini converts a request into search criteria, the API searches real listings, Gemini explains and recommends from real results only; falls back gracefully when AI is down.

## 🛠️ Tech stack & npm packages

**Runtime:** Node.js ≥ 22 (ES modules), Express 5, MongoDB (Mongoose)

| Package              | Purpose                                         |
| -------------------- | ----------------------------------------------- |
| `express`            | HTTP server and routing                         |
| `mongoose`           | MongoDB models, transactions, aggregation       |
| `jose`               | JWT verification with remote JWKS (Better Auth) |
| `stripe`             | Checkout sessions, webhooks, refunds            |
| `@google/genai`      | Gemini API (AI assistant)                       |
| `zod`                | Request validation                              |
| `helmet`             | Security headers                                |
| `cors`               | Origin allowlist                                |
| `express-rate-limit` | Rate limiting                                   |
| `morgan`             | Request logging                                 |
| `multer`             | Multipart upload parsing (memory storage)       |
| `sharp`              | Image validation and re-encoding to WebP        |
| `pdfkit`             | PDF receipts                                    |
| `dotenv`             | Environment variables                           |
| `nodemon` (dev)      | Auto-reload                                     |

## 📂 Project structure

```
index.js                 # local server entry
api/index.js             # Vercel serverless entry
scripts/ensure-indexes.js
src/
  app.js                 # middleware stack, webhook mount
  config/                # db, env validation, jwt/jwks, stripe, ai
  constants/             # roles, order, listing, upload, notification, assistant knowledge
  controllers/           # one folder per domain
  middleware/            # authenticate, authorize, rate limiters, sanitize, upload, errors
  modules/               # Mongoose models
  routes/                # /api/v1 routers
  services/              # analytics, assistant, notification, payment, receipt, upload
  utils/                 # helpers (queries, ownership, order helpers, stats)
  validators/            # Zod schemas
```

## 🗄️ Database collections

`users`, `categories`, `listings`, `orders`, `payments`, `reviews`, `sellerApplications` (assignment collections) plus `notifications`, `uploads` (image audit) and `documents` (private NID files).

## 🚀 Getting started

```bash
git clone https://github.com/mahenaj-tabassum/Sell-Away-Goods-Server
cd Sell-Away-Goods-Server
npm install
cp .env.example .env     # then fill in the values (see below)
npm run db:indexes       # create indexes once
npm run dev              # http://localhost:5000
```

### Environment variables

| Variable                | Required | Description                                                                            |
| ----------------------- | -------- | -------------------------------------------------------------------------------------- |
| `NODE_ENV`              | ✔        | `development` / `production` / `test`                                                  |
| `PORT`                  |          | Default `5000`                                                                         |
| `MONGODB_URI`           | ✔        | MongoDB connection string (replica set / Atlas — transactions are used)                |
| `DATABASE_NAME`         |          | e.g. `Sell_Away_Goods` (if not in the URI)                                             |
| `CLIENT_URL`            | ✔        | Frontend origin(s), comma-separated, used for CORS and payment redirects               |
| `SERVER_URL`            | ✔        | Public URL of this API (Stripe callback and document URLs)                             |
| `BETTER_AUTH_URL`       | ✔        | Public URL of the Next.js app running Better Auth (JWT issuer, audience and JWKS host) |
| `STRIPE_SECRET_KEY`     | ✔        | `sk_test_…` / `sk_live_…`                                                              |
| `STRIPE_CURRENCY`       |          | Default `bdt`                                                                          |
| `STRIPE_WEBHOOK_SECRET` | prod ✔   | `whsec_…`                                                                              |
| `ADMIN_EMAILS`          | prod ✔   | Comma-separated emails allowed to act as admin                                         |
| `GEMINI_API_KEY`        |          | Enables the AI assistant                                                               |
| `GEMINI_MODEL`          |          | Default `gemini-2.5-flash`                                                             |
| `IMGBB_API_KEY`         |          | Enables image uploads                                                                  |
| `IMAGE_HOST_ALLOWLIST`  |          | Default `i.ibb.co,i.ibb.co.com`                                                        |

`.env` is git-ignored; never commit secrets. In production all URLs must be `https`.

### Scripts

| Script               | What it does                                                                         |
| -------------------- | ------------------------------------------------------------------------------------ |
| `npm run dev`        | nodemon                                                                              |
| `npm start`          | production start                                                                     |
| `npm run db:indexes` | create all Mongoose indexes (run before first deploy and after schema index changes) |

## 💳 Stripe setup

1. Add `STRIPE_SECRET_KEY`.
2. Local webhook testing:
   ```bash
   stripe listen --forward-to localhost:5000/api/v1/payments/webhook
   ```
   Put the printed `whsec_…` in `STRIPE_WEBHOOK_SECRET`.
3. In production create a webhook endpoint `https://<server>/api/v1/payments/webhook` with these events:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `payment_intent.payment_failed`, `refund.updated`, `refund.failed`, `charge.refund.updated`.

Payment flow: `POST /orders` → `POST /payments/initialize` → redirect to Stripe → Stripe redirects to `/api/v1/payments/callback/success` → server re-fetches and verifies the session → redirect to `CLIENT_URL/payment/success`. The webhook confirms the same payment idempotently.

## 🛡️ Authentication notes

- The frontend (Better Auth + JWT plugin) sends `Authorization: Bearer <jwt>`.
- Tokens are verified with `BETTER_AUTH_URL/api/auth/jwks`; issuer and audience must equal `BETTER_AUTH_URL`.
- Create the first admin by registering normally, setting `role: "admin"` on that user in MongoDB and adding the email to `ADMIN_EMAILS`.
- Better Auth must **not** accept `role`, `sellerStatus`, `isBanned` or `wishlist` from the sign-up form (see `REQUIREMENT.md`).

## 🔐 Security

- JWT verification (algorithm allowlist) + database-backed roles, ban state and seller status
- Admin allowlist (`ADMIN_EMAILS`)
- Ownership enforced inside database filters (no IDOR)
- Zod validation on every input; protected fields stripped; `$`-operator and HTML sanitizing
- Server-side price and payment verification; signed webhooks; duplicate payment/review/order guards via unique partial indexes
- Helmet, CORS allowlist, tiered rate limits (API, AI, upload, payment, application)
- Uploaded images re-encoded (EXIF stripped, decompression-bomb guard); documents private and owner/admin only
- Centralized error handler that hides internals outside development

## ☁️ Deployment (Vercel)

`vercel.json` rewrites every path to `api/index.js` (includes pdfkit font data). Set all environment variables in the Vercel dashboard, run `npm run db:indexes` once against the production database, add the Stripe webhook, and set `CLIENT_URL` to the deployed frontend origin.

Health check: `GET /api/v1/health` → `200` when MongoDB is connected.

## 📡 API reference

Full endpoint list, request/response shapes, error codes and frontend flows are in [`REQUIREMENT.md`](./REQUIREMENT.md).

## 👩‍💻 Developer

Mahenaj Tabassum Powshi

---

**Sell Away Goods — Community Buy & Sell Marketplace.**
