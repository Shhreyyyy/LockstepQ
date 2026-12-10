# LockstepQ

- **Live Demo:** `https://lockstepq-client-5hwq2qbo3-shrey-9cea.vercel.app/`
- **60s Demo Video:**
  

https://github.com/user-attachments/assets/592a96e5-2b14-4cbf-9506-b8c449a1565d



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

## Cloud Deployment Environment Variables (Neon + Upstash + SnapDeploy + Vercel)

| Platform | Service | Variable | Example / Notes |
| --- | --- | --- | --- |
| **Neon** | PostgreSQL | `DATABASE_URL` | `postgresql://user:pass@ep-...pooler...neon.tech/neondb?sslmode=require` |
| **Upstash** | Redis | `REDIS_URL` | `rediss://default:...@...upstash.io:6379` (`rediss://` auto-enables TLS) |
| **SnapDeploy** | Container (`server/`) | `PORT` | `4000` |
| **SnapDeploy** | Container (`server/`) | `NODE_ENV` | `production` |
| **SnapDeploy** | Container (`server/`) | `VITEST` | `false` |
| **SnapDeploy** | Container (`server/`) | `DATABASE_URL` | Neon pooled connection string |
| **SnapDeploy** | Container (`server/`) | `REDIS_URL` | Upstash `rediss://` URL |
| **SnapDeploy** | Container (`server/`) | `INTERNAL_API_URL` | `http://127.0.0.1:4000` |
| **SnapDeploy** | Container (`server/`) | `RUN_EMBEDDED_WORKER` | `true` (runs API + BullMQ worker in one process) |
| **SnapDeploy** | Container (`server/`) | `DEFAULT_SIGNING_SECRET` | `whsec_lockstepq_demo_2026` |
| **SnapDeploy** | Container (`server/`) | `CORS_ORIGIN` | `https://lockstep-q.vercel.app` |
| **Vercel** | Static Site (`client/`) | `VITE_API_URL` | `https://lockstepq-63ed6.containers.snapdeploy.app` |

Render build & start commands (`Root Directory: server`):
- **Build:** `npm install && npm run build`
- **Start:** `npx prisma db push --accept-data-loss && npm start`
