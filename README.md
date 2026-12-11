# Adnate Pay Nest

Adnate Pay Nest is a full-stack banking and finance web application with role-based dashboards for **Customers**, **Managers**, and **Admins**. It supports multi-account management, fund transfers, beneficiaries, overdrafts, loans with automated EMI processing, fixed deposits, recurring deposits, notifications, downloadable PDF statements and reports, configurable business rules, and bank settlement ledger tracking.

## Table of Contents

- [Tech Stack](#tech-stack)
- [Core Features](#core-features)
- [Repository Structure](#repository-structure)
- [Prerequisites](#prerequisites)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Available Scripts](#available-scripts)
- [API Overview](#api-overview)
- [Startup & Background Jobs](#startup--background-jobs)
- [Deployment Notes](#deployment-notes)

## Tech Stack

- **Frontend (`client/`):** React 19, Vite 8, React Router DOM 7, Tailwind CSS 4, Axios, Recharts, Lucide React, React Icons
- **Backend (`server/`):** Node.js, Express 5, MongoDB & Mongoose 9, JWT (`jsonwebtoken`), `bcryptjs`, `multer`, `nodemailer`, PDFKit, `node-cron`, Helmet, `express-rate-limit`
- **Storage & Email Integrations:** Local uploads (`server/uploads/`), Cloudinary, or AWS S3 (`STORAGE_PROVIDER`), plus Gmail API / SMTP / Resend email delivery (see [`server/EMAIL_SETUP.md`](./server/EMAIL_SETUP.md))

## Core Features

### Role-Based Workspaces

- **Customer (`/`, `/accounts`, `/transfer`, `/beneficiaries`, `/overdraft`, `/loans`, `/deposits`, `/transactions`, `/statement`, `/notifications`, `/profile`):**
  - Dashboard overview, account management, fund transfers, and beneficiary management
  - Overdraft tracking and payoffs, loan applications and EMI schedules
  - Fixed deposits (`/fixed-deposits`) and recurring deposits (`/recurring-deposits`)
  - Transaction history, downloadable PDF account statements, notifications, and profile management
- **Manager (`/manager`, `/manager/:section`):**
  - Dedicated operational review and approvals workspace
- **Admin (`/admin/*`):**
  - System dashboard (`/admin`), user/customer/manager management (`/admin/users`, `/admin/customers`, `/admin/managers`)
  - Tier classifications (`/admin/classifications`), configurable business rules (`/admin/business-rules`)
  - Fixed deposit oversight (`/admin/fixed-deposits`), bank settlement ledger (`/admin/settlement`), PDF reports (`/admin/reports`), notifications (`/admin/notifications`), and profile (`/admin/profile`)

### Platform & Security Highlights

- **Authentication & Access Control:** JWT bearer authentication with role-guarded routes (`customer`, `manager`, `admin`) and forced password-change support (`/force-password-change`).
- **API Protection:** Helmet security headers, strict origin-based CORS, global and auth-specific rate limiters (login, password reset, password change), and `x-request-id` request correlation.
- **Automated Processing & Reporting:** Scheduled `node-cron` jobs for due loan EMIs and monthly repayments, historical settlement ledger backfill, and server-side PDF generation via PDFKit.

## Repository Structure

```text
AdnatePayNest/
├── client/                     # React 19 + Vite frontend (ES modules)
│   ├── src/
│   │   ├── api/                # Shared Axios client & auth token interceptors (axios.js)
│   │   ├── assets/             # Static assets
│   │   ├── components/         # Reusable UI and layout components
│   │   ├── context/            # Auth and application context
│   │   ├── data/               # Static/reference client data
│   │   ├── hooks/              # Custom React hooks
│   │   ├── layouts/            # Dashboard shell layout
│   │   ├── pages/              # auth/, customer/, admin/, manager/ views
│   │   ├── routes/             # Centralized routing (AppRoutes.jsx, ProtectedRoutes.jsx)
│   │   ├── services/           # Client API service helpers
│   │   └── utils/              # Client formatting and helper utilities
│   ├── package.json
│   └── vercel.json             # SPA rewrite rules for Vercel
├── server/                     # Express 5 + Mongoose backend (CommonJS)
│   ├── config/                 # MongoDB connection & SRV/local fallback logic (db.js)
│   ├── controllers/            # Domain controllers (auth, loans, transfers, reports, etc.)
│   ├── middleware/             # Auth, role checks, rate limiters, uploads, error handling
│   ├── models/                 # Mongoose schemas (User, BankAccount, Loan, Transaction, etc.)
│   ├── routes/                 # /api/* Express route definitions
│   ├── utils/                  # Seeding, cron helpers, PDFs, email, storage, migrations
│   ├── app.js                  # Express app, security middleware, CORS, routes
│   ├── server.js               # Startup, DB connect, backfill, cron scheduler, HTTP server
│   ├── EMAIL_SETUP.md          # Hosted & local email configuration guide
│   └── package.json
├── AGENTS.md                   # Repository coding & verification guidelines
└── README.md
```

## Prerequisites

- **Node.js** (LTS recommended) and **npm**
- **MongoDB** (MongoDB Atlas connection string or local MongoDB instance)

## Getting Started

`client/` and `server/` are independent Node projects with separate dependencies.

### 1. Install dependencies

```bash
cd server
npm install

cd ../client
npm install
```

### 2. Configure environment variables

Create `server/.env` (never commit secrets) and optionally `client/.env`. See [Environment Variables](#environment-variables) below for all supported options.

Minimal `server/.env` for local development:

```env
PORT=5000
NODE_ENV=development
MONGO_URI=your-mongodb-connection-string
JWT_SECRET=your-jwt-secret
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
CLIENT_URL=http://localhost:5173
```

Optional `client/.env`:

```env
VITE_API_URL=http://127.0.0.1:5000/api
```

> In development, [`client/src/api/axios.js`](./client/src/api/axios.js) defaults to `http://127.0.0.1:5000/api` when `VITE_API_URL` is omitted. In production builds, it falls back to the hosted API URL unless `VITE_API_URL` is explicitly set.

### 3. Run the application locally

Start the backend API (port `5000` by default):

```bash
cd server
npm run dev
```

Start the frontend dev server (Vite, typically port `5173`):

```bash
cd client
npm run dev
```

On startup, `server/utils/seedData.js` seeds baseline tier configurations and default admin/manager accounts if needed. For production or custom admin credentials, create or update an admin account using:

```bash
cd server
npm run admin:create -- --name="Admin Name" --email="admin@example.com" --password="StrongPassword"
```

## Environment Variables

### Server (`server/.env`)

#### Required

| Variable | Description |
| :--- | :--- |
| `MONGO_URI` | MongoDB connection string (Atlas SRV or standard `mongodb://` URI) |
| `JWT_SECRET` | Secret key used to sign and verify JWT tokens |

#### Core Server & CORS

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `5000` | HTTP port for the Express server |
| `NODE_ENV` | `development` | Runtime environment (`development` or `production`) |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` (non-prod) | Comma-separated allowed origins (or `*`); also reads `CLIENT_URL`, `FRONTEND_URL`, `APP_URL`, `RENDER_EXTERNAL_URL` |
| `DB_RETRY_MS` | `10000` | Delay (ms) before retrying failed server/DB startup |
| `REQUEST_LOGS` | `false` | Set to `true` to emit structured JSON request logs for all responses |

#### MongoDB DNS & Local Fallback

| Variable | Default | Description |
| :--- | :--- | :--- |
| `MONGO_LOCAL_URI` | `mongodb://127.0.0.1:27017/adnatepaynest` | Fallback URI used when SRV DNS lookup fails outside production |
| `MONGO_LOCAL_FALLBACK` | `true` (non-prod) / `false` (prod) | Explicitly enable (`true`) or disable (`false`) local MongoDB fallback |
| `MONGO_DNS_SERVERS` | — | Comma-separated DNS servers for SRV lookups (e.g. `1.1.1.1,8.8.8.8`) |
| `DNS_LOOKUP_TIMEOUT_MS` | `8000` | Timeout (ms) for MongoDB Atlas SRV DNS resolution |

#### Storage & Email

- **Storage (`STORAGE_PROVIDER` / `UPLOAD_PROVIDER`, default `local`):**
  - `cloudinary`: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
  - `s3`: `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_BUCKET_NAME` (or `AWS_S3_BUCKET`), `S3_PUBLIC_BASE_URL`
- **Email:** See [`server/EMAIL_SETUP.md`](./server/EMAIL_SETUP.md) for Gmail API (`GMAIL_USER`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `EMAIL_FROM`), SMTP (`EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_SECURE`, `EMAIL_USER`, `EMAIL_PASS`), and Resend (`RESEND_API_KEY`) configuration.

#### Cron Jobs, Bank Defaults & Rate Limits

- **Startup & Cron Controls:**
  - `DISABLE_SETTLEMENT_BACKFILL=true` — Skip historical settlement ledger backfill at startup
  - `DISABLE_EMI_PROCESSOR=true` — Disable scheduled due-EMI processing
  - `DISABLE_MONTHLY_REPAYMENT_PROCESSOR=true` — Disable scheduled monthly repayment processing
  - `EMI_PROCESS_CRON` (default `0 0 * * *`), `MONTHLY_REPAYMENT_CRON` (default `0 1 1 * *`), `EMI_PROCESS_TIMEZONE` (default `Asia/Kolkata`)
  - `EMI_PROCESS_RUN_ON_START` (runs on start unless `false`), `MONTHLY_REPAYMENT_RUN_ON_START` (`true` to run on start)
- **Bank & Settlement Defaults:** `BANK_NAME`, `BANK_IFSC`, `BANK_BRANCH_NAME`, `BANK_REGION`, `BANK_SETTLEMENT_ACCOUNT_NAME`, `BANK_SETTLEMENT_ACCOUNT_NUMBER`, `BANK_SETTLEMENT_OPENING_BALANCE`, `BANK_SETTLEMENT_MINIMUM_RESERVE`
- **Rate Limiting:** `GLOBAL_RATE_LIMIT_WINDOW_MS`, `GLOBAL_RATE_LIMIT_MAX`, `LOGIN_RATE_LIMIT_WINDOW_MINUTES`, `LOGIN_RATE_LIMIT_MAX`, `PASSWORD_RESET_RATE_LIMIT_WINDOW_MINUTES`, `PASSWORD_RESET_RATE_LIMIT_MAX`, `PASSWORD_CHANGE_RATE_LIMIT_WINDOW_MINUTES`, `PASSWORD_CHANGE_RATE_LIMIT_MAX`

### Client (`client/.env`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `VITE_API_URL` | `http://127.0.0.1:5000/api` (dev) | Base URL for the backend `/api` endpoints |

## Available Scripts

### Client (`client/`)

- `npm run dev` — Start Vite development server
- `npm run build` — Build production bundle into `client/dist/`
- `npm run lint` — Run ESLint across the client codebase
- `npm run preview` — Preview the production build locally

### Server (`server/`)

- `npm run dev` — Start API server with `nodemon`
- `npm start` — Start API server with `node server.js`
- `npm run admin:create -- --name="Admin Name" --email="admin@example.com" --password="StrongPassword"` — Create or update an admin account (also reads `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_PHONE`, `ADMIN_EMPLOYEE_ID`)
- `npm run email:check` — Verify email delivery configuration
- `npm run migrate:account-od` — Migrate account type overdraft policies
- `npm run reconcile:od` — Reconcile overdraft usage records

## API Overview

The server exposes a health check at `GET /api/health` and mounts domain routes under `/api/*`:

| Route Prefix | Domain |
| :--- | :--- |
| `/api/auth` | Login, session validation, password change/reset flows |
| `/api/users` | User, customer, manager, and profile management |
| `/api/dashboard` | Role-based dashboard summaries and metrics |
| `/api/transfers` | Fund transfers, transaction history, and beneficiaries |
| `/api/approvals` | Manager/admin operational approval workflows |
| `/api/tiers` | Customer tier definitions and classifications |
| `/api/overdraft` | Overdraft facilities, usage, and payoffs |
| `/api/loans` | Loan applications, disbursements, and EMI processing |
| `/api/fixed-deposits` | Fixed deposit creation, management, and maturity flows |
| `/api/recurring-deposits` | Recurring deposit plans and installments |
| `/api/deposit-approvals` | Approval workflows for deposit requests |
| `/api/business-rules` | Configurable banking and product rules |
| `/api/notifications` | In-app notification feeds and read state |
| `/api/reports` | Financial reports, settlement views, and PDF exports |

## Startup & Background Jobs

On startup ([`server/server.js`](./server/server.js)), the backend:

1. Connects to MongoDB via [`server/config/db.js`](./server/config/db.js) (retrying automatically on failure every `DB_RETRY_MS` ms).
2. Seeds baseline tiers and system admin/manager users via [`server/utils/seedData.js`](./server/utils/seedData.js).
3. Runs the bank settlement ledger backfill unless `DISABLE_SETTLEMENT_BACKFILL=true`.
4. Starts the Express HTTP listener and schedules the `node-cron` processors for due loan EMIs and monthly repayments.

## Deployment Notes

- **Frontend (Vercel):** [`client/vercel.json`](./client/vercel.json) provides SPA fallback rewrites for client-side routing. Set `VITE_API_URL` to your deployed backend `/api` URL.
- **Backend (Render / Node host):** Deploy `server/` with `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET`, `CORS_ORIGINS` (or `CLIENT_URL` / `FRONTEND_URL`), storage provider variables if using Cloudinary or S3, and Gmail API credentials per [`server/EMAIL_SETUP.md`](./server/EMAIL_SETUP.md).
