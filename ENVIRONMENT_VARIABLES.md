# Environment Variables & API Reference

Complete reference of every environment variable the Slay The Bear backend reads.
Hand this to developers so they can configure their own `.env`.

> **This file contains NO real secret values, so it is safe to commit and share.**
> The actual values live in the gitignored `.env` file and must be transmitted to
> developers through a **secure channel** (password manager / 1Password / encrypted
> message), never committed to Git or pasted into chat/tickets.
>
> Setup: `cp env.template .env` then fill in the values below.
> Generate a 32-byte hex key: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

Legend: **🔑 Secret** = sensitive, share securely · **Required** = server fails to
start without it (validated by `src/config/env.ts`).

---

## Core / Required

| Variable | Required | 🔑 | Purpose | Format / Example |
|---|---|---|---|---|
| `MONGO_URL` | ✅ | | MongoDB connection string | `mongodb://127.0.0.1:27017/slaythebear` |
| `REDIS_URL` | ✅ | | Redis connection string | `redis://127.0.0.1:6379` |
| `JWT_SECRET` | ✅ | 🔑 | Signing key for session JWTs. **Min 16 chars.** | long random string |
| `AUDIT_LOG_ENCRYPTION_KEY` | ✅ | 🔑 | AES-256-GCM key encrypting audit payloads at rest. **Exactly 64 hex chars (32 bytes).** | `a1b2…` (64 hex) |
| `LLM_API_KEY` | ✅ | 🔑 | API key for the OpenAI-compatible fallback LLM. | provider key |
| `NODE_ENV` | default `production` | | Runtime mode. | `development` \| `test` \| `production` |
| `PORT` | default `4000` | | HTTP listen port. | `4000` |

## LLM configuration

| Variable | Required | 🔑 | Purpose | Format / Example |
|---|---|---|---|---|
| `ANTHROPIC_API_KEY` | for Claude primary | 🔑 | Anthropic Claude key (primary model path). | `sk-ant-…` |
| `ANTHROPIC_MODEL` | optional | | Primary Claude model id. | `claude-haiku-4-5-20251001` |
| `ANTHROPIC_SONNET_MODEL` | optional | | Escalation Claude model id. | `claude-sonnet-4-6` |
| `LLM_API_BASE_URL` | optional | | Base URL of the OpenAI-compatible backup (last-resort fallback; `LLM_API_KEY` is in Core above). | `http://localhost:11434/v1` |
| `DEFAULT_MODEL` | default `gpt-4o-mini` | | Backup model id used for the OpenAI-compatible fallback. | `local-llm` |
| `LLM_MAX_TOKENS` | optional | | Max completion tokens. | `1024` |
| `LLM_TIMEOUT_MS` | optional | | Per-call LLM timeout. | `30000` |

> **Cascade order (`src/services/llmService.ts`):** Redis semantic cache → **Claude Haiku** (primary) → **Claude Sonnet** (escalation) → OpenAI-compatible backup (`DEFAULT_MODEL` via `LLM_API_KEY` / `LLM_API_BASE_URL`), wrapped in an Opossum circuit breaker. All backup paths use the configured local model.

## Audit ledger encryption & key rotation

| Variable | Required | 🔑 | Purpose | Format / Example |
|---|---|---|---|---|
| `ACTIVE_AUDIT_LOG_KEY_VERSION` | optional (default `v1`) | | Which key version encrypts NEW records. | `v1` |
| `AUDIT_LOG_ENCRYPTION_KEY_V1` | optional | 🔑 | Versioned key for rotation (decrypts v1 records). | 64 hex |
| `AUDIT_LOG_ENCRYPTION_KEY_V2` | optional | 🔑 | Versioned key for rotation (decrypts v2 records). | 64 hex |

> Rotation: bump `ACTIVE_AUDIT_LOG_KEY_VERSION` to `v2`, set `AUDIT_LOG_ENCRYPTION_KEY_V2`,
> keep `_V1` so old records stay decryptable. See `src/utils/crypto.ts`.

## Educational paper-trading simulator

| Variable | Required | 🔑 | Purpose | Format / Example |
|---|---|---|---|---|
| `PAPER_TRADING_ENABLED` | default `false` | | Mounts the self-contained educational paper-trading simulator at `/api/simulator`. **No real brokerage connection** (the prior Tradier integration was decommissioned). | `true` \| `false` |

## Feature flags & tuning

| Variable | Required | 🔑 | Purpose | Format / Example |
|---|---|---|---|---|
| `RATE_LIMITER_ENABLED` | default `false` | | **Set `true` in production.** Per-route Redis rate limiting. | `true` \| `false` |
| `INPUT_SANITIZATION_ENABLED` | default `false` | | Enables input sanitization + tighter JSON body limit. | `true` \| `false` |
| `CIRCUIT_BREAKER_ENABLED` | default `false` | | Opossum circuit breaker around LLM calls. | `true` \| `false` |
| `CACHE_ENABLED` | default `false` | | Enables semantic response cache. | `true` \| `false` |
| `CACHE_TTL_MINUTES` | default `120` | | Semantic cache TTL. | `120` |
| `SEMANTIC_CACHE_THRESHOLD` | default `0.85` | | Cosine-similarity cutoff for a cache hit (0–1). | `0.85` |
| `HEALTH_CHECK_ENABLED` | default `false` | | When `true`, `/health` pings Mongo + Redis (503 if down). | `true` \| `false` |
| `ADMIN_PANEL_ENABLED` | default `false` | | Exposes `/admin` HTML panel. Keep `false` in prod. | `true` \| `false` |
| `ACCESS_TOKEN_TTL` | default `15m` | | Lifetime of access JWTs (clients rotate via `/api/auth/refresh`). | `15m` |

## Integrations (optional)

| Variable | Required | 🔑 | Purpose | Format / Example |
|---|---|---|---|---|
| `SENTRY_DSN` | optional | 🔑 | Sentry error/trace ingestion. Blank = disabled. | `https://…@sentry.io/…` |
| `SMTP_HOST` | optional | | SMTP host for compliance alert emails. | `smtp.example.com` |
| `SMTP_PORT` | optional (default `587`) | | SMTP port. | `587` |
| `SMTP_USER` | optional | | SMTP username. | `alerts@…` |
| `SMTP_PASS` | optional | 🔑 | SMTP password. | provider password |
| `FRONTEND_URL` | optional | | Allowed CORS origin for the frontend. | `https://app.slaythebear.com` |

---

## For frontend developers

Most variables are backend-only. The ones that affect you:
- **`PORT`**: where the API listens locally (default `4000`).
- **`FRONTEND_URL`**: must match your app's origin or CORS will block requests.
- **Auth:** register via `POST /api/auth/register`, then `POST /api/auth/login` to receive an **access token + refresh token**. Send the access token as `Authorization: Bearer <token>`; when it expires, get a new one via `POST /api/auth/refresh`; `POST /api/auth/logout` ends the session. (`POST /api/auth/session` is dev/test-only and returns 403 in production.)
- **Correlation:** every response carries an `X-Request-ID` header. Log it and include it in bug reports so backend logs can be traced.
- **Health/metrics:** `GET /health` (liveness) and `GET /metrics` (Prometheus) are unauthenticated.

## Note on validation drift (for backend devs)

`src/config/env.ts` only validates the Core/Required set + flags. The LLM model,
key-rotation, `ACCESS_TOKEN_TTL`, and observability (`LANGFUSE_*`) variables are
read directly via `process.env` elsewhere and are **not** schema-validated; typos
there fail silently rather than at boot. Consider adding them to the Zod schema.
