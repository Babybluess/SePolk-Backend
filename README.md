# AI Guardian — Backend Gateway

Production-grade NestJS backend for the AI Guardian Web3 security platform.

## Architecture

```
Client (Next.js Frontend)
        │
        ▼
┌─────────────────────────────────────────────────────────┐
│               NestJS API Gateway (:3000)                │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐  │
│  │Contract  │ │  Token   │ │  Alerts  │ │  Health  │  │
│  │Controller│ │Controller│ │Controller│ │Controller│  │
│  └────┬─────┘ └────┬─────┘ └──────────┘ └──────────┘  │
│       │             │                                    │
│  ┌────▼─────┐ ┌────▼─────┐                             │
│  │Contract  │ │  Token   │                             │
│  │ Service  │ │ Service  │                             │
│  └────┬─────┘ └────┬─────┘                             │
│       │             │                                    │
│  ┌────▼─────────────▼──────────────────────┐           │
│  │              BullMQ Queues              │           │
│  │  contract-scan-queue  token-scan-queue  │           │
│  └────┬─────────────┬───────────────────────┘           │
└───────┼─────────────┼───────────────────────────────────┘
        │             │
        ▼             ▼
┌───────────┐   ┌───────────┐   ┌───────────┐   ┌──────┐
│FastAPI AI │   │Polkadot.js│   │PostgreSQL │   │Redis │
│  Engine   │   │  (chain)  │   │    DB     │   │Cache │
└───────────┘   └───────────┘   └───────────┘   └──────┘
```

## Quick Start

### Prerequisites
- Node.js 20+
- Docker + Docker Compose

### Development

```bash
# Clone and install
git clone https://github.com/ai-guardian/backend
cd ai-guardian-backend
npm install

# Set up environment
cp .env.example .env
# Edit .env with your values

# Start dependencies (Postgres + Redis)
docker compose up postgres redis -d

# Run DB migrations
npm run migration:run

# Start dev server
npm run start:dev
```

### Production (Docker)

```bash
# Full stack
docker compose up -d

# View logs
docker compose logs -f backend

# Scale workers
docker compose up -d --scale backend=3
```

## API Endpoints

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| POST | `/api/v1/contract/scan` | Submit contract for audit | Public |
| GET | `/api/v1/contract/:id` | Poll audit result | Public |
| GET | `/api/v1/contract` | List audits | Public |
| POST | `/api/v1/token/scan` | Submit token for risk scan | Public |
| GET | `/api/v1/token/:address` | Get token risk result | Public |
| GET | `/api/v1/alerts` | Live alerts feed | Public |
| PATCH | `/api/v1/alerts/:id/acknowledge` | Acknowledge alert | JWT |
| GET | `/api/v1/health` | Health check | Public |
| GET | `/api/v1/health/metrics` | Queue metrics | Public |
| POST | `/api/v1/auth/login` | Admin login | Public |

Swagger UI: `http://localhost:3000/api/v1/docs`

## Contract Scan Flow

```
POST /contract/scan
      │
      ├── Validate input (Zod)
      ├── Hash source code (SHA-256)
      ├── Check cache (< 1hr old result)
      ├── Persist PENDING record (Postgres)
      ├── Enqueue BullMQ job
      └── Return { contractId, status: PROCESSING }

BullMQ Worker:
      ├── Call FastAPI AI engine → analyze-contract
      ├── Map vulnerabilities to risk score
      ├── Update DB (COMPLETED)
      ├── Submit audit hash to Polkadot chain
      └── Create alerts for critical findings

GET /contract/:id → { securityScore, riskLevel, issues }
```

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `DATABASE_URL` | PostgreSQL connection string | - |
| `REDIS_URL` | Redis connection URL | - |
| `POLKADOT_RPC_URL` | Substrate node WebSocket URL | wss://rpc.polkadot.io |
| `AI_ENGINE_URL` | FastAPI AI service base URL | http://localhost:8000 |
| `AI_ENGINE_API_KEY` | API key for AI service | - |
| `SERVICE_PRIVATE_KEY` | Service account key for signing | //Alice (dev) |
| `JWT_SECRET` | JWT signing secret | - |
| `JWT_EXPIRATION` | JWT token lifetime | 24h |

## Module Structure

```
src/
├── main.ts                    # Bootstrap
├── app.module.ts              # Root module
├── common/
│   ├── config/               # App + DB config
│   ├── database/             # TypeORM datasource
│   ├── filters/              # HTTP exception filter
│   ├── guards/               # JWT auth guard
│   ├── interceptors/         # Logging + transform
│   └── decorators/           # @Public decorator
└── modules/
    ├── auth/                 # JWT authentication
    ├── contract/             # Contract audit module
    │   ├── contract.controller.ts
    │   ├── contract.service.ts
    │   ├── contract.repository.ts
    │   ├── dto/
    │   └── entities/
    ├── token/                # Token risk scanner
    ├── alerts/               # Security alerts
    ├── ai/                   # FastAPI AI client
    ├── blockchain/           # Polkadot.js adapter
    ├── queue/                # BullMQ workers
    └── health/               # Health + metrics
```

## Testing

```bash
# Unit tests
npm test

# Coverage
npm run test:cov

# E2E tests
npm run test:e2e
```

## Security Notes

- Rate limiting: 100 req/min per IP (configurable)
- JWT tokens required for admin endpoints
- Input sanitization via class-validator + Zod
- SQL injection protection via TypeORM parameterized queries
- Helmet.js security headers
- Non-root Docker user
- No `synchronize: true` in production
