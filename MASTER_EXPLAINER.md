# Slay The Bear - System Master Explainer

A complete technical overview of the backend, written as context for an AI or a
new engineer. No secrets are included. Source of truth is always the code; this
describes it as of 2026-06-14.

---

## 1. What it is
Slay The Bear is a **compliance-first backend for a gamified financial-education
app**. Users chat with an AI tutor ("Mr. Finley") and progress through a
financial-literacy curriculum (levels → modules → lessons → quizzes) earning XP.
The backend's job is to keep every AI interaction **regulatorily safe**
(SEC/FINRA): no personalized financial advice, no trade execution, no guarantees,
no PII leakage, and keeping a tamper-evident audit trail of everything.

It is **educational only**: there is a self-contained paper-trading *simulator*
with no real brokerage connection (a prior Tradier integration was decommissioned).

## 2. Stack & runtime
- **Node 20 + Express + TypeScript** (strict). HTTP API on port `4000`.
- **MongoDB 7** (Mongoose): durable data: users, progress, curriculum, audit ledger.
- **Redis 7** (ioredis): sessions, semantic cache, rate-limit counters, token
  revocation/refresh state, brute-force lockout, audit queue.
- **Anthropic Claude** (Haiku primary, Sonnet escalation) + an OpenAI-compatible
  local backup (e.g. Ollama).
- Key libs: `helmet`, `cors`, `zod` (validation), `jsonwebtoken`, `opossum`
  (circuit breaker), `@sentry/node` + `langfuse` (observability), `nodemailer`.
- **Docker**: multi-stage (node:20-alpine, non-root `USER node`); `docker-compose`
  runs app + mongo:7 + redis:7-alpine.

## 3. Request flow (high level)
```
Client ─▶ helmet/cors ─▶ requestContext (X-Request-ID) ─▶ sanitization ─▶ auditTimer
        ─▶ route: rate-limiter ─▶ authMiddleware (Bearer JWT) ─▶ [adminMiddleware] ─▶ handler
        ─▶ (chat) compliance pipeline ─▶ response ─▶ errorHandler/Sentry
```
Every protected route requires `Authorization: Bearer <accessToken>`.

## 4. Directory map (`src/`)
- **`api/`**: route handlers: `auth`, `chat`, `curriculum`, `quiz`, `xp`,
  `progress`, `onboarding`, `leaderboard`, `dailyChallenge`, `disclosure`,
  `simulation`, `simulation`, `admin`, `audit`, `health`.
- **`services/`**: business logic:
  - `chatPipeline`: orchestrates a chat turn (guardrails → PII → injection → LLM → output scan → audit).
  - `llmService`: resilient LLM cascade + circuit breaker + semantic cache integration.
  - `semanticCache`: Redis vector-similarity cache of chat answers.
  - `outputScanner`: blocks non-compliant model output (guarantees, personalized advice, prompt leaks, broker-dealer references).
  - `piiScanner`: PII detection/redaction.
  - `xpService`: XP award, level calculation, streak, badges.
  - `quizService` / `simulationService`: quiz generation/scoring, financial calculators (compound interest, amortization).
  - `sessionService`: Redis chat sessions + history.
  - `tokenRevocationService` / `refreshTokenService` / `authEventService`: auth lifecycle (see §7).
  - `auditQueueProcessor`: async drain of the audit write queue.
  - `notificationService`: SMTP/console compliance alerts.
  - `marketDaemon`: simulated ticker prices for the paper-trading simulator.
- **`middleware/`**: `auth` (JWT verify + revocation), `admin` (RBAC), `sanitization`
  (NoSQL-operator stripping + body limits), `enhancedRateLimiter` (Redis fixed-window),
  `auditLogger`, `errorHandler`, `requestContext`, `asyncHandler`, `simulatorAuth`.
- **`models/`**: Mongoose schemas: `User`, `UserProgress`, `Level`, `Module`,
  `Lesson`, `Quiz`, `QuizAttempt`, `Badge`, `DailyChallenge`, `Disclosure`,
  `DisclosureAcceptance`, `AuditLog`, `AuthEvent`, `XPLedger`, `MarketQuote`,
  `SimulatorAccount`.
- **`config/`**: `env` (zod-validated env), `constants`, `guardrails`
  (input regex rules), `promptInjectionGuard` (LLM01 screen), `locales` (system
  prompts EN/ES), `redis`.
- **`utils/`**: `auth` (scrypt password hashing), `crypto` (AES-256-GCM + key
  rotation), `logger`, `metrics` (Prometheus).

## 5. The compliance chat pipeline (`POST /api/chat`)
This is the core. For each message (`chatPipeline.ts`):
1. **PII scan** (`piiScanner`): detect/redact personal data in the input.
2. **Input guardrails** (`config/guardrails.ts`): regex block of trade-execution,
   broker/brokerage references, specific ticker buy/sell requests (EN+ES).
3. **Prompt-injection screen** (`config/promptInjectionGuard.ts`): direct-injection
   / role-escape / leak patterns, NFKC normalization + zero-width strip, plus
   base64/hex **decode-and-rescan** for smuggled instructions.
4. If any guard blocks → return a fixed compliant deflection (no LLM call).
5. **LLM call** via `llmService` (cascade + circuit breaker + semantic cache).
6. **Output scan** (`outputScanner`): if the model output contains performance
   guarantees, personalized advice, broker-dealer actions, or a system-prompt
   leak → replace with the locale-specific safe fallback.
7. **Audit**: write an encrypted, hash-chained `AuditLog` record (async via Redis queue).
Responses carry `metadata` (model used, latency, blocked flag, intent) and an
`X-Request-ID` header for tracing.

## 6. LLM cascade (`llmService.runLLMChain`)
Order: **Redis semantic cache → Claude Haiku (primary) → Claude Sonnet
(escalation) → OpenAI-compatible backup (`DEFAULT_MODEL` via `LLM_API_KEY` /
`LLM_API_BASE_URL`)**, all wrapped in an Opossum **circuit breaker** that returns
a compliant deflection when open. Model names in responses are anonymized
(`compliance-haiku-engine`, `fallback-llm`, `Redis-Semantic-Cache`). All backup paths use the configured local model.

## 7. Auth & security model
- **Passwords:** scrypt + random salt + `timingSafeEqual` (`utils/auth.ts`).
- **Register** (`POST /api/auth/register`): zod validation, password complexity,
  duplicate check, creates `User` (role `user`) + initial `UserProgress`.
- **Login** (`POST /api/auth/login`): verifies hash → issues a short-lived
  **access JWT** (HS256, `ACCESS_TOKEN_TTL` default 15m, carries `sub`/`email`/
  `role`/`jti`) **and a rotating refresh token**. 5 failed attempts per
  identity+IP / 15 min → lockout (429).
- **Refresh** (`POST /api/auth/refresh`): rotates the opaque refresh token
  (hashed in Redis, family-tracked); replaying a rotated token = theft → revoke
  the whole family + all the user's access tokens (401).
- **Revocation:** `authMiddleware` rejects revoked `jti`s (denylist) and tokens
  issued before a per-user cutoff. `logout` revokes the current token + its
  refresh family; `logout-all` revokes everything for the user.
- **Auth events:** every login/logout/register/lockout is recorded to `AuthEvent`
  (IP + user-agent) for anomaly analysis; `trust proxy` is set for real client IPs.
- **Admin:** requires a **signed `role:"admin"` JWT claim** (the old
  `X-Admin-Bypass` header was removed). Provision admins with `npm run seed:admin`.
- **Production guards:** `/api/auth/session` (dev credential-less token mint) → 403
  in prod; `change-me` JWT secret refused in prod; `RATE_LIMITER_ENABLED` and
  `INPUT_SANITIZATION_ENABLED` force-enabled in prod.

## 8. Curriculum & gameplay
- **Hierarchy:** Levels (`beginner`→`intermediate`→`advanced`→`expert`; an empty
  `master` placeholder exists) → Modules (ordered within a level) → Lessons
  (ordered within a module). Content is **bilingual (EN/ES)**, with the same slug per
  language. Quizzes attach to modules.
- **Progress** (`UserProgress`): `xp`, `current_level` (enum
  Beginner/Intermediate/Advanced/Expert), `current_module`, `completed_lessons[]`,
  `streak`, `badges[]`.
- **XP** (`xpService`): lessons award `xp_reward` (≈50). Level tiers by XP
  (0/1000/5000/10000) AND by curriculum completion; `current_level` is **monotonic**
  (never regresses). Streak is calendar-day based. Badges on level/streak/XP milestones.
- **Unlocking** (`completeLesson` / `getLesson`): **server-side sequential gate** where
  a lesson is accessible only if every lesson preceding it (by level→module→lesson
  order) is completed; out-of-order play or read-ahead → 403. The frontier lesson
  and completed lessons stay accessible. Completing a module advances
  `current_module`; completing a level advances `current_level`.
- **Quizzes** (`quizService` / curriculum `submitQuiz`): scored against a pass
  threshold; XP on pass. (Idempotency hardening is pending; see REMAINING_WORK.)
- **Simulator** (`/api/simulator/*`, gated by `PAPER_TRADING_ENABLED`): mock
  brokerage (accounts, balances, positions, orders, quotes) with prices from
  `marketDaemon`. Zero real-money/brokerage connection.

## 9. Cryptographic audit ledger
Every chat/compliance event → `AuditLog`: request/response payloads **encrypted
at rest with AES-256-GCM** (`utils/crypto.ts`), records **hash-chained with
SHA-256** (`previous_hash`→`current_hash`, genesis-seeded), monotonic
`sequence_number` (unique index prevents chain forks). **Key rotation** is
version-tagged (`v1:`/`v2:` payload prefixes, per-version env keys); old records
stay decryptable under their original key. Writes are queued through Redis and
drained by `auditQueueProcessor` so logging never blocks a request.

## 10. API surface (grouped; full list in README "API Endpoints")
Auth (`/api/auth/*`: register, login, refresh, logout, logout-all, session[dev]),
chat (`/api/chat`), curriculum (`/api/levels`, `/api/modules/...`, `/api/lessons/...`),
gamification (`/api/xp`, `/api/progress`, `/api/leaderboard`, `/api/daily-challenge`,
`/api/quiz/*`), simulation (`/api/simulation/start|explain`), simulator
(`/api/simulator/*`), disclosure (`/api/disclosure*`), admin (`/api/audit`,
`/api/admin/*` (all admin-gated), ops (`/health`, `/metrics`, `/playground`, `/admin`).

## 11. Config & feature flags (`config/env.ts`, zod-validated)
Required: `MONGO_URL`, `REDIS_URL`, `JWT_SECRET` (≥16), `AUDIT_LOG_ENCRYPTION_KEY`
(64 hex), `LLM_API_KEY`. LLM: `ANTHROPIC_API_KEY`/`ANTHROPIC_MODEL`/
`ANTHROPIC_SONNET_MODEL`, `DEFAULT_MODEL`, `LLM_API_BASE_URL`. Rotation:
`ACTIVE_AUDIT_LOG_KEY_VERSION`, `AUDIT_LOG_ENCRYPTION_KEY_V1/V2`. Flags (default
off): `RATE_LIMITER_ENABLED`, `INPUT_SANITIZATION_ENABLED`, `CACHE_ENABLED`,
`CIRCUIT_BREAKER_ENABLED`, `HEALTH_CHECK_ENABLED`, `ADMIN_PANEL_ENABLED`,
`PAPER_TRADING_ENABLED`. Tuning: `ACCESS_TOKEN_TTL`, `CACHE_TTL_MINUTES`,
`SEMANTIC_CACHE_THRESHOLD`. Full reference: `ENVIRONMENT_VARIABLES.md`.

## 12. Infra, CI & testing
- **Docker / compose** as in §2. Health: `GET /health` (mongo+redis), `GET /metrics` (Prometheus).
- **CI** (`.github/workflows/`): quality-gates (tsc, eslint, contract tests,
  `npm audit`), guardrail-regression, secret-scanning (gitleaks + trufflehog),
  security-compliance. Plus Dependabot.
- **Local gate:** `bash deploy-full-green.sh` boots the server and runs the full
  master suite (Jest units, cryptographic-ledger/key-rotation/simulator/governance/
  semantic-cache/token-revocation/token-refresh integrity suites, chaos drills,
  concurrency/load, production-readiness). Currently **ALL GREEN**.

## 13. Current state & known gaps
The security backlog and the two highest-impact gameplay bugs (new-user completion
crash; out-of-order unlock) are fixed and gate-verified. Outstanding items
(quiz-XP idempotency, a few content fields, email verification, key rotation, the
first push) are tracked in **`REMAINING_WORK.md`**. Auth/token model detail is in
**`AUTHENTICATION_ROADMAP.md`**; deploy steps in **`STAGING_DEPLOY_PLAN.md`**.
