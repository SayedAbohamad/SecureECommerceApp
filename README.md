# Markety

Markety is a full-stack, security-hardened, AI-enhanced electronics e-commerce
platform: a .NET 8 Web API backend, a React 19 + TypeScript storefront/admin
SPA, SQL Server, and a bilingual (English/Arabic, RTL-aware) shopping
experience with a rule-based recommendation engine and an AI shopping
assistant.

## Tech stack

| Layer | Stack |
|---|---|
| Backend | ASP.NET Core 8 Web API, EF Core 8 (SQL Server), ASP.NET Identity + JWT, Otp.NET (TOTP 2FA), Stripe.NET, MailKit, AutoMapper, Serilog |
| Frontend | React 19 + TypeScript (CRA), React Router 7, TanStack Query, React-Bootstrap, framer-motion, three.js, recharts, i18next (EN/AR) |
| Data | Microsoft SQL Server 2022 |
| AI | Google Gemini / OpenAI / local Ollama, behind a deterministic-fallback safety layer (`AiSafetyService`) that enforces the OWASP LLM Top 10 |
| Infra | Docker Compose (sqlserver + backend + frontend + an opt-in EF migration runner), Nginx |

See `PROJECT_ANALYSIS.md` for a full architectural deep-dive, and
`AI_FEATURES.md` / `DOCKER.md` / `SECRETS_SETUP.md` for feature- and
ops-specific docs.

## Features

- Product catalog, cart, checkout (Cash on Delivery or Stripe), promo codes,
  order tracking, reviews, and address management.
- Email/password auth with TOTP 2FA, Google Sign-In, and password
  reset/email-change flows built on short-lived OTPs.
- An AI shopping assistant, AI-generated product content, AI review
  summaries, and AI-assisted admin/support tooling — all with strict
  server-side validation and a local fallback if the AI provider is
  unavailable.
- A rule-based recommendation engine (not AI-guessed) driven by real
  behavior events and order co-occurrence.
- Defense-in-depth security: OWASP security headers, multi-tier rate
  limiting, honeypot endpoints, failed-login tracking, an IP blocklist, and
  an admin security-health dashboard.
- Full admin console: catalog, orders, users, promo codes, support inbox,
  honeypot analytics, security health.

## Prerequisites

- [Docker](https://www.docker.com/) and Docker Compose (recommended path), **or**
- .NET 8 SDK + Node.js 20+ + a local SQL Server instance for running the
  backend and frontend directly.

## Quick start (Docker)

```bash
cp .env.docker.example .env
# edit .env: set SQLSERVER_SA_PASSWORD, JWT_KEY, ADMIN_SEED_EMAIL/PASSWORD,
# and any of AI_ASSISTANT_API_KEY / STRIPE_SECRET_KEY / RECAPTCHA_* / EMAIL_* you need

docker compose up --build
```

The app is served at **http://localhost:8080** (Nginx serves the SPA and
proxies `/api/`, `/swagger/`, and `/images/` to the backend). First run seeds
the catalog and an admin account from `.env` (defaults to
`admin@gmail.com` / `Admin@123456` if unset — change this for anything but a
throwaway local instance).

Database migrations do **not** run automatically on `docker compose up`. Run
them once, after a fresh database or whenever new EF migrations land:

```bash
docker compose --profile migrate run --rm db-migrate
```

See `DOCKER.md` for the full operations runbook (volumes, logs, rebuilding
without cache, load-balancing notes).

## Local development (without Docker)

**Backend** — runs on `http://localhost:5064` by default:

```bash
cd BackEnd
dotnet user-secrets set "Jwt:Key" "replace-with-at-least-32-random-characters"
# see SECRETS_SETUP.md for the full list of user-secrets keys
dotnet run
```

**Frontend** — runs on `http://localhost:3000` by default and proxies API
calls to `REACT_APP_API_BASE_URL` (see `.env.example`):

```bash
cd markety-frontend
npm install --legacy-peer-deps   # React 19 vs react-scripts peer-dep ranges
npm start
```

## Testing

```bash
# backend (xUnit)
cd BackEnd.Tests
dotnet test

# frontend (Jest + React Testing Library)
cd markety-frontend
npm test
```

## Project structure

```
BackEnd/            .NET 8 Web API — Controllers, Models, Services, Migrations
BackEnd.Tests/       xUnit test project
markety-frontend/    React 19 + TypeScript SPA (storefront + admin console)
docker-compose.yml   sqlserver + backend + frontend + db-migrate (opt-in)
PROJECT_ANALYSIS.md  Full architecture, security, and data-model reference
DOCKER.md            Docker operations runbook
SECRETS_SETUP.md     Secrets strategy (User Secrets / env vars) + rotation notes
AI_FEATURES.md       AI architecture, endpoints, and safety guarantees
```

## Security notes

Real secrets are never committed: `appsettings.json` holds structure only,
local values go through .NET User Secrets, and Docker/production values come
from environment variables (see `SECRETS_SETUP.md`). If you're standing up a
new environment from this repo, generate fresh secrets — don't reuse anything
that may have been exposed in this project's history.
