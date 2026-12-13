<div align="center">

<img src="client/public/favicon.svg" alt="Miljul logo" width="80" />

# Miljul

**Shared living without the awkward conversations.**

Split expenses, rotate chores, settle debts and speak your mind anonymously,
all in one place built for flatmates, hostel rooms and trips.

[![React](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Express](https://img.shields.io/badge/Express_5-000000?logo=express&logoColor=white)](https://expressjs.com)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![Prisma](https://img.shields.io/badge/Prisma_7-2D3748?logo=prisma&logoColor=white)](https://www.prisma.io)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)

<!-- Add your deployed URL here: [**Live demo →**](https://your-app.vercel.app) -->

<img src="docs/screenshots/dashboard.png" alt="Miljul dashboard" width="900" />

</div>

---

## Why Miljul?

*Miljul* (मिलजुल) means **"together, in harmony"** in Nepali.

Living with other people is great until someone asks *"who paid for the gas last time?"* or the dishes
sit in the sink for three days. Miljul replaces the spreadsheet, the WhatsApp reminders and the
passive-aggressive sticky notes with one app that keeps everyone fair, and keeps track of who did what.

## ✨ Features

### 💸 Expenses & balances
- Log a shared expense in seconds and **split it equally or by exact amounts**, down to the paisa.
- Live **balances** for every member: who paid, what their share is, who's owed.
- **Direct settle-up**: shows exactly who owes whom, per pair of members, from the real expenses and confirmed payments. No debt is ever redirected to a third member.

### 🧹 Chore rotation that runs itself
- Create recurring chores (daily, every 3 days, weekly…) with a **fair rotating queue**.
- Turns move on automatically, even if nobody opens the app. A background engine catches up missed rotations.
- **Checklists + reviews**: the assignee submits, a reviewer approves or rejects item by item, with feedback.
- Members can request a skip, owners can swap or reorder turns, mark someone unavailable, or pause a chore or the whole group.

### ⚖️ Automatic fines
- Miss a deadline → an **overdue fine**. Work rejected → a **quality fine**.
- The fine is split among everyone else in the group, so the people who had to cover for you get paid.
- Owners can void a fine with a reason. Every change is kept in history.

### 📊 Dashboard & leaderboards
- A personal dashboard across all your groups: money spent, fines and chore record.
- **Filter by year and month** to see exactly how November compared to October.
- Per-group overview with *My summary*, *Whole group* and a **leaderboard**:
  who paid the most, who's never late, who collects the most fines. 👀

### 🤫 Anonymous messages
- Say what everyone's thinking ("please stop leaving wet towels on the sofa") without making it personal.
- **Truly anonymous**: messages store no user reference. Authors can still delete their own posts, thanks to a
  per-message HMAC that proves ownership without revealing identity.
- A daily quota keeps it from turning into spam.

### 👥 Groups
- Invite people with a short **join code**. One owner per group; ownership can be transferred.
- **Archive** a group when the trip or lease ends. History stays readable, nothing gets lost.
- Every group has its own timezone, so deadlines are correct wherever you live.

### 🎨 Polished experience
- Light & dark mode, responsive down to small phones, skeleton loaders and smooth animations.
- Sign in with **email/password or Google**, with a profile picture upload.

## 📸 Screenshots

| Dashboard | Group overview & leaderboard |
|:---:|:---:|
| <img src="docs/screenshots/dashboard.png" width="420" /> | <img src="docs/screenshots/leaderboard.png" width="420" /> |
| **Expenses** | **Balances & settle-up** |
| <img src="docs/screenshots/expenses.png" width="420" /> | <img src="docs/screenshots/balances.png" width="420" /> |
| **Chore rotation** | **Fines** |
| <img src="docs/screenshots/chores.png" width="420" /> | <img src="docs/screenshots/fines.png" width="420" /> |
| **Anonymous messages** | **Mobile (dark mode)** |
| <img src="docs/screenshots/messages.png" width="420" /> | <img src="docs/screenshots/mobile-dark.png" width="200" /> |

## 🛠️ Tech stack

| Layer | Tools |
|---|---|
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS 4, shadcn/ui + Radix, TanStack Query, Zustand, React Hook Form + Zod, React Router 7 |
| **Backend** | Node.js, Express 5, TypeScript, Prisma 7, PostgreSQL, Zod validation |
| **Auth & security** | JWT access tokens + rotating HttpOnly refresh cookie, Google OAuth, bcrypt, Helmet, rate limiting |
| **Media** | Cloudinary (profile pictures, cropped server-side) |
| **Testing** | Vitest (services, scheduling rules, security tests) |
| **Deploy** | Vercel (frontend) + Render (API) + Postgres |

## 🧠 Engineering highlights

- **Money never touches floats.** Amounts are `DECIMAL(12,2)` in the database and integer cents on the client.
  Splits always add up exactly; leftover paisa are distributed deterministically.
- **Idempotent chore engine.** Rotations, cycles and overdue fines are computed by a catch-up routine that
  can run any number of times without double-charging. One fine per assignment is enforced by a unique constraint.
- **Serializable transactions** around chore state changes, so two people acting at once can't corrupt the queue.
- **Timezone-correct** day, month and year boundaries for deadlines and dashboard totals.
- **Privacy by design** for anonymous messages: no author column, no timestamps on the quota table, and only the
  current day's quota row is kept.
- Pure, unit-tested business rules (rotation, settlement) separated from database code.

## 🏗️ Architecture

```mermaid
flowchart LR
    Browser["React app<br/>(Vercel)"] -- "/api, /auth (proxied)" --> API["Express API<br/>(Render)"]
    API --> DB[("PostgreSQL<br/>via Prisma")]
    API --> Cloudinary["Cloudinary<br/>images"]
    API --> Google["Google OAuth"]
    Job["Chore catch-up job<br/>(interval)"] --> DB
```

Vercel proxies `/api` and `/auth` to the API, so the refresh cookie is first-party in every browser.

## 🚀 Getting started

### Prerequisites
- Node.js 20+
- PostgreSQL 15+ (or Docker: `docker run -d --name postgres -e POSTGRES_USER=myuser -e POSTGRES_PASSWORD=secret -p 5432:5432 postgres:17`)
- A Google OAuth client and a Cloudinary account

### 1. Backend

```bash
cd server
npm install
```

Create `server/.env`:

```env
DATABASE_URL=postgresql://myuser:secret@localhost:5432/miljul?schema=public
PORT=5000
CLIENT_URL=http://localhost:5173

JWT_SECRET=<at least 32 random characters>
JWT_REFRESH_SECRET=<at least 32 random characters>
ANON_MESSAGE_SECRET=<at least 32 random characters>

GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_CALLBACK_URL=http://localhost:5000/auth/google/callback

CLOUDINARY_CLOUD_NAME=...
CLOUDINARY_API_KEY=...
CLOUDINARY_API_SECRET=...
```

```bash
npx prisma migrate deploy   # create the tables
npm run dev                 # API on http://localhost:5000
npm test                    # run the test suite
```

### 2. Frontend

```bash
cd client
npm install
npm run dev                 # app on http://localhost:5173
```

The client talks to `http://localhost:5000` in development (override with `VITE_BACKEND_URL`).

## 📁 Project structure

```
├── client/                 React + Vite frontend
│   └── src/
│       ├── features/       API calls, hooks and schemas per domain (expense, chore, balance…)
│       ├── components/     UI building blocks (shadcn/ui based) and feature components
│       ├── pages/          Route pages (dashboard, groups, settings, auth)
│       └── lib/            API client, money & time helpers
├── server/                 Express API
│   ├── prisma/             Schema and migrations
│   └── src/modules/        One folder per domain: routes → controller → service → validation
├── API_DOCS.md             Full REST API reference
├── CHORE_FLOW.md           Chore rotation flow diagrams
├── FINE_FLOW.md            How fines are created, changed and voided
└── DEPLOYMENT.md           Step-by-step Vercel + Render deployment
```

## 📚 Documentation

- [API reference](API_DOCS.md): every endpoint with request/response types
- [Chore flow](CHORE_FLOW.md) and [chore spec](Chore.md): rotation, cycles, skips and reviews
- [Fine flow](FINE_FLOW.md): the fine lifecycle as diagrams
- [Deployment guide](DEPLOYMENT.md): from zero to production

---

<div align="center">

Built by **[Kush Shah](https://github.com/kushshah1554)**

If you like the project, a ⭐ on the repo means a lot!

</div>
