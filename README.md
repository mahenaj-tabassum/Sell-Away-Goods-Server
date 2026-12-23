# 🛍️ Sell Away Goods — Community Buy & Sell Marketplace

<p align="center">
  A modern community marketplace where people can buy and sell pre-owned products securely and conveniently.
</p>

<p align="center">
  <a href="https://sell-away-goods-client.vercel.app/">Live Website</a> •
  <a href="https://sell-away-goods-server.vercel.app/">Live API</a> •
  <a href="https://github.com/mahenaj-tabassum/Sell-Away-Goods-Client">Frontend Repository</a> •
  <a href="https://github.com/mahenaj-tabassum/Sell-Away-Goods-Server">Backend Repository</a>
</p>

---

## 🌐 Live Demo

| Application      | Link                                                    |
| ---------------- | ------------------------------------------------------- |
| Frontend         | https://sell-away-goods-client.vercel.app              |
| Backend API      | https://sell-away-goods-server.vercel.app               |
| API Health Check | https://sell-away-goods-server.vercel.app/api/v1/health |

---

## 📖 About the Project

**Sell Away Goods** is a full-stack community marketplace designed to make buying and selling pre-owned products easier, safer, and more accessible.

The platform connects buyers and sellers through a role-based marketplace where users can explore products, publish listings, manage orders, make secure payments, and communicate through an integrated notification system.

The application also includes administrative moderation, seller verification, analytics dashboards, and an AI-powered shopping assistant to improve the overall shopping experience.

Whether someone wants to find affordable products or give their unused belongings a second life, Sell Away Goods provides a convenient platform to do so.

## ✨ Key Features

### 👤 Authentication & User Management

- Secure authentication with Better Auth.
- Role-based access control (Admin, Seller, and User).
- User profile management.
- Seller account registration and verification.
- Account suspension and management.

### 🛒 Marketplace & Product Listings

- Browse available products.
- Search products by title and description.
- Filter products by category, price, condition, and location.
- Sort listings by price, popularity, and newest arrivals.
- Product details with images and descriptions.
- Wishlist functionality.
- Featured product listings.

### 🏪 Seller Dashboard

- Create, update, and manage product listings.
- Upload product images.
- Track orders and sales.
- Manage seller information.
- View sales analytics.
- Monitor product listing approval status.

### 💳 Orders & Payments

- Secure Stripe Checkout integration.
- Order creation and management.
- Server-side payment verification.
- Payment status tracking.
- Order cancellation.
- Refund request and management.
- Automatic protection against duplicate payments.
- Downloadable PDF payment receipts.

### ⭐ Reviews & Ratings

- Buyers can review delivered orders.
- Star-based seller ratings.
- Seller rating summaries.
- One review per delivered order.

### 🔔 Notifications

- Real-time application notification updates through the notification inbox.
- Seller application status notifications.
- Product approval and rejection notifications.
- Order and payment notifications.
- Shipping and refund updates.
- Account status notifications.

### 🤖 AI Shopping Assistant

- AI-powered shopping assistance using Google Gemini.
- Understands natural-language product requests.
- Converts shopping requests into search criteria.
- Recommends products based on actual marketplace listings.
- Provides shopping guidance and product suggestions.

### 📊 Admin Dashboard

- Manage users and sellers.
- Review seller applications.
- Approve and reject product listings.
- Feature or remove listings.
- Manage product categories.
- Monitor orders and refunds.
- View platform analytics.

---

## 🛠️ Technology Stack

### Backend

| Technology         | Purpose                       |
| ------------------ | ----------------------------- |
| Node.js            | JavaScript runtime            |
| Express.js 5       | REST API development          |
| MongoDB            | NoSQL database                |
| Mongoose           | Database modeling and queries |
| Better Auth        | Authentication                |
| JOSE               | JWT verification              |
| Stripe             | Payment processing            |
| Google Gemini      | AI shopping assistant         |
| Zod                | Request validation            |
| Sharp              | Image processing              |
| ImgBB              | Image hosting                 |
| PDFKit             | PDF receipt generation        |
| Helmet             | Security headers              |
| Express Rate Limit | API rate limiting             |
| Morgan             | HTTP request logging          |

### Deployment & Services

- **Frontend:** Vercel
- **Backend:** Vercel
- **Database:** MongoDB
- **Payment Gateway:** Stripe
- **Image Hosting:** ImgBB
- **AI Integration:** Google Gemini

---

## 🚀 Getting Started

To run the project locally, clone both repositories.

### 1. Clone the Frontend

```bash
git clone https://github.com/mahenaj-tabassum/Sell-Away-Goods-Client.git

cd Sell-Away-Goods-Client

npm install
```

Configure the frontend environment variables according to the frontend repository's requirements.

Start the development server using the script defined in its `package.json`.

### 2. Clone the Backend

```bash
git clone https://github.com/mahenaj-tabassum/Sell-Away-Goods-Server.git

cd Sell-Away-Goods-Server

npm install
```

Create a `.env` file in the backend root directory and configure the required environment variables.

### 3. Backend Environment Variables

```env
NODE_ENV=development
PORT=5000

MONGODB_URI=
DATABASE_NAME=

CLIENT_URL=http://localhost:3000
SERVER_URL=http://localhost:5000

BETTER_AUTH_URL=http://localhost:3000

STRIPE_SECRET_KEY=
STRIPE_CURRENCY=
STRIPE_WEBHOOK_SECRET=

ADMIN_EMAILS=

GEMINI_API_KEY=
GEMINI_MODEL=

IMGBB_API_KEY=
IMAGE_HOST_ALLOWLIST=
```

**Note:** Use the environment variables and values appropriate for your actual configuration. Never commit your `.env` file or expose secret keys.

### 4. Initialize Database Indexes

```bash
npm run db:indexes
```

### 5. Run the Backend

```bash
npm run dev
```

The backend will run at:

```text
http://localhost:5000
```

---

## 📡 API Health Check

You can check the backend API and database connection using:

```http
GET /api/v1/health
```

Live endpoint:

https://sell-away-goods-server.vercel.app/api/v1/health

A successful response indicates that the API is running and MongoDB is connected.

---

## 🔐 Security Features

- JWT-based authentication and verification.
- Database-backed role and permission validation.
- Protected API routes.
- Input validation using Zod.
- Request sanitization.
- CORS origin restrictions.
- HTTP security headers using Helmet.
- Rate limiting against excessive requests.
- Server-side payment verification.
- Stripe webhook signature verification.
- Secure document access.
- Protection against unauthorized resource access.

---

## 📁 Project Repositories

| Repository                                                                           | Description          |
| ------------------------------------------------------------------------------------ | -------------------- |
| [Sell Away Goods Client](https://github.com/mahenaj-tabassum/Sell-Away-Goods-Client) | Frontend application |
| [Sell Away Goods Server](https://github.com/mahenaj-tabassum/Sell-Away-Goods-Server) | Backend REST API     |

---

## 👩‍💻 Developer

**Mahenaj Tabassum Powshi**

Full-Stack Developer

---

<p align="center">
  Made with ❤️ to make buying and selling pre-owned products easier.
</p>

<p align="center">
  <strong>Sell Away Goods — Give Your Goods a New Home.</strong>
</p>
