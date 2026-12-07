# PulseForum — Community Discussion Forum with Real-Time Chat

A full-stack hybrid community platform combining **asynchronous forum threads** (posts, threaded comments, categories, tags, upvotes/downvotes, bookmarks) with **real-time chat** (public channels, direct messages, online presence, typing indicators), **typo-tolerant search**, **live notifications**, **background digests**, and **role-based moderation**.

---

## Key Features

- **Forum Threads & Markdown**: Create rich markdown discussions with categories, tags, attachments, upvotes/downvotes, bookmarks, and nested threaded replies.
- **Real-Time Chat & DMs**: Public channels (`#general`, `#engineering`, `#random`, `#help-desk`) and private Direct Messages with online user presence and debounced typing indicators via Socket.IO + Redis Pub/Sub.
- **Typo-Tolerant Search**: Indexed via Meilisearch (`posts` index) with automatic PostgreSQL fallback when Meilisearch is unavailable.
- **Notifications & `@mentions`**: Automatic `@username` mention detection, reply/DM alerts persisted in PostgreSQL and pushed in real time over Socket.IO via Redis `notify:push`.
- **Background Jobs (BullMQ)**: Daily digest scheduler (`0 9 * * *`) and moderation triage worker queue.
- **Moderation & Security**: Flagging queue (`/moderation`), approve/dismiss resolution, user ban/unban, toxicity/spam heuristic auto-flagging, outbound admin webhooks, Helmet, CORS whitelist, DTO validation, bcrypt password hashing, JWT + refresh token rotation, and rate limiting.
- **File Uploads & PWA**: S3/MinIO object storage (with local disk fallback) plus installable PWA (`manifest.webmanifest` + service worker `sw.js`).

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | Next.js 14 (App Router), React 18, Tailwind CSS, `react-markdown`, `socket.io-client` |
| **Core API** | NestJS 10, Prisma ORM 5, PostgreSQL 16, Passport JWT, `bcryptjs` |
| **Real-Time** | Socket.IO 4, `@socket.io/redis-adapter`, Redis 7 |
| **Search** | Meilisearch (`v1.12`) with PostgreSQL fallback |
| **Background Jobs** | BullMQ + Redis |
| **Object Storage** | MinIO (S3-compatible) / Local disk fallback |
| **Testing & Ops** | Jest, Supertest, Playwright, Docker Compose, GitHub Actions |

---

## Repository Layout

```text
├── .github/workflows/ci.yml   # CI workflow (Prisma generate, workspace build, Jest tests)
├── apps/
│   ├── api/                   # NestJS REST API, Prisma schema & seed, BullMQ, Meilisearch, S3
│   ├── ws/                    # Socket.IO gateway + Redis Pub/Sub adapter + presence & typing
│   └── web/                   # Next.js App Router UI + Tailwind CSS + PWA shell + Playwright E2E
├── infra/
│   ├── docker-compose.yml     # Postgres, Redis, Meilisearch, MinIO, API, WS, Web
│   └── seed.sh                # Schema push + demo seed helper
├── .env.example
├── LICENSE
└── package.json
```

---

## Quick Start (Docker Compose)

1. Build and start all services:
   ```bash
   docker compose -f infra/docker-compose.yml up --build -d
   ```
2. Seed the database with demo users, categories, forum threads, channels, and DMs:
   ```bash
   docker compose -f infra/docker-compose.yml exec api npm run seed
   ```
3. Open the platform:
   - **Web App**: http://localhost:3000
   - **REST API**: http://localhost:3001
   - **WebSocket Gateway**: http://localhost:4001
   - **MinIO Console**: http://localhost:9001 (`minioadmin` / `minioadmin`)

---

## Local Development (Without Dockerizing App Processes)

1. Start backing infrastructure (Postgres, Redis, Meilisearch, MinIO):
   ```bash
   docker compose -f infra/docker-compose.yml up -d db redis meili minio
   ```
2. Copy environment templates:
   ```bash
   cp .env.example .env
   cp .env.example apps/api/.env
   ```
3. Install dependencies, push schema, and seed demo data:
   ```bash
   npm install
   npm run prisma:generate
   npm run prisma:push
   npm run seed
   ```
4. Run all three apps in separate terminals:
   ```bash
   npm run dev:api   # http://localhost:3001
   npm run dev:ws    # http://localhost:4001
   npm run dev:web   # http://localhost:3000
   ```

---

## Demo Login & Seeded Accounts

The Sign-In page (`/login`) comes pre-filled with Alice's demo credentials so you can immediately showcase threads, replies, bookmarks, notifications, public channels, and Direct Messages:

- **Default Pre-filled Demo Account**: `alice@community.dev` / `password123` (`MEMBER`)
- **Additional Seeded Accounts** (password: `password123`):
  - `bob@community.dev` (`MEMBER`)
  - `mod@community.dev` (`MOD` — unlocks `/moderation`)
  - `admin@community.dev` (`ADMIN` — unlocks `/moderation`, webhooks, and manual digest trigger)

---

## API & Real-Time Surface

- **REST Endpoints**: `/auth`, `/users`, `/categories`, `/tags`, `/posts`, `/comments`, `/chat`, `/files`, `/search`, `/moderation`, `/notify`, `/health`
- **Socket.IO Events**: `room:join`, `room:leave`, `presence:join`, `presence:online`, `presence:room`, `typing`, `message:send`, `message:new`, `notify:new`

---

## Testing

- **Build All Workspaces**:
  ```bash
  npm run build
  ```
- **API Unit & HTTP Contract Tests (Jest + Supertest)**:
  ```bash
  npm run test:api
  ```
- **Playwright End-to-End Tests** (with services running on ports `3000`, `3001`, `4001`):
  ```bash
  npm run test:e2e
  ```
