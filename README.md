# LockstepQ

- **Live Demo:** `<LIVE_DEMO_URL>`
- **60s Demo Video:** `<DEMO_VIDEO_OR_GIF_URL>`

LockstepQ is an asynchronous webhook ingestion and delivery engine built with Express, PostgreSQL (Prisma), Redis (BullMQ), and React. It verifies HMAC-SHA256 signatures against raw request bytes, enforces database-level idempotency, retries failed deliveries with configurable exponential backoff, and routes exhausted jobs to a Dead-Letter Queue (DLQ) with manual replay.

## Architecture

```mermaid
flowchart LR
    Client["Producer / Demo Trigger"] -->|"POST /api/webhooks/ingest<br/>x-webhook-signature + x-idempotency-key"| API["Ingestion API (Express + Zod)"]
    API -->|"timingSafeEqual HMAC check"| HMAC{"Valid Signature?"}
    HMAC -->|No| R401["401 Unauthorized"]
    HMAC -->|Yes| PG[("PostgreSQL (Prisma)<br/>Unique idempotencyKey")]
    PG -->|Duplicate| R409["409 Conflict (Deduplicated)"]
    PG -->|New Event: PENDING| Q["BullMQ / Redis<br/>webhook-delivery"]
    API -->|202 Accepted| Client
    Q --> Worker["Async Worker<br/>(3,000ms AbortController)"]
    Worker -->|"POST + Headers"| Receiver["Target Receiver<br/>(/api/mock-receiver)"]
    Chaos["Chaos Simulator State<br/>(Redis: 200 / 500 / Timeout / 429)"] -.-> Receiver
    Chaos -.->|"Backoff: Fast (2s/4s/8s)<br/>or Standard (5s/30s/2m)"| Worker
    Receiver -->|"2xx OK"| Delivered["Status: DELIVERED"]
    Receiver -->|"Non-2xx / Timeout"| RetryCheck{"attemptCount < maxAttempts?"}
    RetryCheck -->|Yes| Q
    RetryCheck -->|No| DLQ["Status: DEAD_LETTER<br/>BullMQ webhook-dlq"]
    UI["React Dashboard<br/>(2s Polling + Inspector Drawer)"] -->|"GET /api/events<br/>POST /api/events/:id/replay"| API
```

## Quick Start (Docker Compose)

Run PostgreSQL, Redis, API, standalone Worker, and Nginx frontend locally:

```bash
docker compose up --build
```

- **Dashboard:** `http://localhost:5173`
- **API Health:** `http://localhost:4000/api/health`

## Local Development (Without App Containers)

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env

cd server && npm install && npx prisma db push && npm run dev
# In a second terminal:
cd client && npm install && npm run dev
```

Run backend tests:

```bash
cd server && npm test
```

## Cloud Deployment Environment Variables (Neon + Upstash + Render + Vercel)

| Platform | Service | Variable | Example / Notes |
| --- | --- | --- | --- |
| **Neon** | PostgreSQL | `DATABASE_URL` | `postgresql://user:pass@ep-...pooler...neon.tech/neondb?sslmode=require` |
| **Upstash** | Redis | `REDIS_URL` | `rediss://default:...@...upstash.io:6379` (`rediss://` auto-enables TLS) |
| **Render** | Web Service (`server/`) | `PORT` | `4000` |
| **Render** | Web Service (`server/`) | `NODE_ENV` | `production` |
| **Render** | Web Service (`server/`) | `DATABASE_URL` | Neon pooled connection string |
| **Render** | Web Service (`server/`) | `REDIS_URL` | Upstash `rediss://` URL |
| **Render** | Web Service (`server/`) | `INTERNAL_API_URL` | `https://<your-render-service>.onrender.com` |
| **Render** | Web Service (`server/`) | `RUN_EMBEDDED_WORKER` | `true` (runs API + BullMQ worker in one process) |
| **Render** | Web Service (`server/`) | `DEFAULT_SIGNING_SECRET` | `whsec_lockstepq_demo_2026` |
| **Render** | Web Service (`server/`) | `CORS_ORIGIN` | `https://<your-vercel-app>.vercel.app` |
| **Vercel** | Static Site (`client/`) | `VITE_API_URL` | `https://<your-render-service>.onrender.com` |

Render build & start commands (`Root Directory: server`):
- **Build:** `npm install && npm run build`
- **Start:** `npx prisma db push --accept-data-loss && npm start`
