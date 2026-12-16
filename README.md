# Sell Away Goods — Backend API

RESTful backend API for **Sell Away Goods**, a community buy-and-sell marketplace for pre-owned products.

## 📖 About The Project

The backend provides the core business logic and API services for **Sell Away Goods**.

It manages authentication, authorization, users, sellers, product listings, orders, payments, reviews, AI integration, and marketplace analytics.

## ✨ Key Features

- RESTful API architecture.
- MongoDB database integration.
- BetterAuth authentication.
- JWT token verification.
- Role-based authorization.
- User and seller management.
- Seller application approval.
- Product listing CRUD and moderation.
- Advanced search and filtering.
- Order and payment management.
- Payment verification.
- Review management.
- Gemini-powered shopping assistant.
- MongoDB aggregation analytics.

## 🛠️ Technologies Used

- Node.js
- Express.js
- MongoDB
- BetterAuth
- JWT
- Google Gemini API
- Stripe / SSLCommerz
- CORS
- dotenv

## 🚀 Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/mahenaj-tabassum/Sell-Away-Goods-Server
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create a `.env` file.

```env
PORT=5000
CLIENT_URL=

MONGODB_URI=
DATABASE_NAME=

BETTER_AUTH_SECRET=
GEMINI_API_KEY=

STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
```

### 4. Run the development server

```bash
npm run dev
```

The API will run at:

http://localhost:5000

## 🔗 API Base URL

[Production API URL]()

## 🔐 Security

- Environment-based secret management.
- JWT verification.
- Role-based access control.
- Backend request validation.
- Server-side payment verification.
- Resource ownership verification.

## 📂 Related Repository

[**Sell Away Goods** Client Repository](https://github.com/mahenaj-tabassum/Sell-Away-Goods-Client)

## 👩‍💻 Developer

Mahenaj Tabassum Powshi

---

**Sell Away Goods — Community Buy & Sell Marketplace.**
