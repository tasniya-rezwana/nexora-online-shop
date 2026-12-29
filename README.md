# NEXORA Online Store

A starter ecommerce website with a public product catalogue, cart and checkout, admin authentication, product create/edit/delete, stock tracking, and order status management.

## Run on your laptop

1. Install Node.js 20 or newer from https://nodejs.org/
2. Extract this ZIP file.
3. Open a terminal/Command Prompt in the extracted `nexora_store` folder.
4. Run:
   ```bash
   npm install
   ```
5. Copy `.env.example` to `.env`.
6. Change `ADMIN_PASSWORD` and `SESSION_SECRET` in `.env` before using the app.
7. Run:
   ```bash
   npm start
   ```
8. Open http://localhost:3000 in your browser.
9. Select **Admin Login** and sign in with the username/password from `.env`.

The SQLite database is created automatically as `nexora.sqlite` in the project folder.

## Included features

- Product listing and category/search filters
- Shopping cart and checkout
- Cash on Delivery orders
- Online payment option recorded as pending until a real gateway is connected
- Admin login, rate-limited login attempts
- Add, edit, delete products and update stock
- View orders and update order status

## Important before going live

This is a deployable starter, not yet a fully configured public store. To make it available to customers on the internet, deploy it to a Node.js hosting provider and connect a domain. Use HTTPS, a strong unique admin password and session secret, persistent database storage, regular backups, and production session storage.

**Online payment is not active yet.** For Bangladesh, obtain a merchant account and integration credentials from your chosen payment provider (for example, SSLCOMMERZ or a supported bKash merchant gateway), then implement and test its hosted checkout, server-side payment verification, callback/webhook handling, and refund/cancellation flow. Do not collect or store card PINs, OTPs, or full card details on this website.

For production, also add CSRF protection, transactional email/SMS notifications, privacy/return policies, delivery charges, and appropriate security review. The current session store is intended for local testing and must be replaced with a persistent production session store before launch.
