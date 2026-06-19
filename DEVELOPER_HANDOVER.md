# Slay The Bear: Compliance Backend Handover & Integration Guide

This document tracks the active development status, architectural structure, integration points, and upcoming milestones for the **Slay The Bear** compliance-first backend.

---

## Project Status & Active Milestones

This codebase is **currently in active development**. The core compliance features are built, and the team is actively expanding curriculum data and refining the AI pipeline.

### What is Completed (Milestone 1 & Core M2)
*   **Compliance Middleware & Pipeline:** Modular `chatPipeline.ts` orchestrating Microsoft Presidio PII scrubbing, input regex validators, and output scanners.
*   **Cryptographic Ledger Audit Trail:** Secure, immutable ledger encrypting logs with **AES-256-GCM** and chaining block hashes together via **SHA-256** to prevent tampering.
*   **Governance Math Engines:** Precision calculators for loan amortization schedules and compound interest projections.
*   **Curriculum Database Schemas:** Complete data definitions for Levels, Modules, Lessons, Quizzes, Badges, and XP tracking.
*   **Developer Tooling & Testing:** a comprehensive automated gate (Jest unit tests plus TDD/integrity, chaos, concurrency, and production-readiness suites) including ESLint, fuzzers, and secure multi-key rotation. Run the whole gate with `bash deploy-full-green.sh`.
*   **Provider Neutralization:** Complete vendor-neutral transition of the LLM pipeline, defaulting to Anthropic Claude Haiku 4.5/Sonnet 4.6 and backup OpenAI-compatible models (fully cleaned of non-Anthropic references).

### What We Are Actively Doing (In Progress)
*   **Writing & Seeding Curriculum:** Authoring Markdown financial literacy lessons and quiz seed data, then running the compiler script (`scripts/md-to-json.ts`) to seed MongoDB.
*   **Model Generation Parameter Tuning:** Tweaking and testing model response quality, system prompts, and generation configurations (such as **LLM temperature**, frequency penalties, and token limits) to perfect Mr. Finley's calm, credible, and confident educational persona.
*   **Prompt Engineering & Edge-Case Probing:** Expanding the eval suite to probe Mr. Finley against tricky and gray-zone questions (e.g. "what index fund should I buy?") to fine-tune the refusal boundaries.

### Planned Infrastructure (Proposal Roadmap)
1.  **Semantic Caching Layer:** Integrating Redis semantic vector search to cache similar client queries, reducing LLM costs by 50-73% under load.
2.  **Multilingual Localization Pipeline:** Expanding language support beyond English/Spanish to fully localize system responses, lesson modules, and calculators.
3.  **Brokerage Integration (future, compliance-gated):** The platform ships a self-contained educational paper-trading simulator with no real brokerage connection. Replacing it with a live broker-dealer API would be a separately scoped, compliance-reviewed effort; it is not wired today.
4.  **Voice AI Integration:** Adding Speech-to-Text (Whisper / Deepgram) and Text-to-Speech (ElevenLabs) audio overlays for immersive voice conversations with Mr. Finley.
5.  **Production Monitoring:** Finalizing Sentry performance monitoring (APM) and BetterStack log forwarder setups for live environments.
6.  **Red-Team Penetration Simulation:** Running a full adversarial red-team exercise to pressure-test the guardrail stack before launch.

## 1. Project Architecture (What We Hardened & Injected)

We refactored the legacy monolith into a decoupled, highly testable, and corporate-compliant architecture:

```mermaid
graph TD
    Client[Frontend / Client Application] -->|POST /api/chat| Router[src/routes.ts]
    Router -->|Dispatch| Controller[src/api/chat.ts]
    Controller -->|Orchestrate| Pipeline[src/services/chatPipeline.ts]
    
    subgraph Execution Pipeline Flow
        Pipeline -->|1. Redact PII| PII[src/services/piiScanner.ts]
        Pipeline -->|2. Check Rules| Guard[src/config/guardrails.ts]
        Pipeline -->|3. Cascading Call| LLM[src/services/llmService.ts]
        Pipeline -->|4. Safe Output Scan| Out[src/services/outputScanner.ts]
        Pipeline -->|5. Encrypted Append| Ledger[src/middleware/auditLogger.ts]
        Pipeline -->|6. Save Session| Redis[src/services/sessionService.ts]
    end
```

### Injected Architectural Upgrades
1.  **De-consolidated Entrypoint (`src/routes.ts`):** Stripped route tables, view-page loaders, and Express rate-limiters from `src/index.ts`. All endpoints are now registered in a dedicated route registry file.
2.  **Chat Execution Pipeline (`src/services/chatPipeline.ts`):** Encapsulated PII checks, input guardrails, fallback model routing, audit-trail creation, and session cache storage into a highly modular pipeline class. The Express controller in `src/api/chat.ts` now strictly manages request/response payloads.
3.  **Centralized Guardrails (`src/config/guardrails.ts`):** Grouped security pattern regexes (such as brokerage / trade-execution mentions and specific buy/sell triggers) into a unified file to prevent rule divergence across fuzzers and active channels.
4.  **Operational Constants (`src/config/constants.ts`):** Centralized global configurations (like session TTLs, database prefix keys, alert emails, and starting simulation parameters) to remove scattered hardcoded strings.
5.  **Multi-lingual Prompts (`src/prompts/`):** Extracted English (`en.system.md`) and Spanish (`es.system.md`) prompts into clean, version-controlled markdown files, keeping `src/config/locales.ts` clear of large inline string concatenations.
6.  **Jest Unit Test Suite (`tests/backend.test.ts`):** Integrated standard Jest/ts-jest unit testing framework to run isolated unit tests for all features with immediate assertion validation.

---

## 2. Environment Variables Configuration (`.env`)

To boot the server, create a `.env` file in the root directory based on this template:

```ini
# Network Port Configuration
PORT=4000

# Database Connections
MONGO_URL=mongodb://localhost:27017/slay_the_bear
REDIS_URL=redis://localhost:6379

# JWT signing key: REQUIRED, min 16 chars (NOT one of the hex keys below)
JWT_SECRET=REDACTED

# Cryptographic Credentials (Keys must be 64-character hex strings)
ACTIVE_AUDIT_LOG_KEY_VERSION=v1
AUDIT_LOG_ENCRYPTION_KEY=REDACTED
AUDIT_LOG_ENCRYPTION_KEY_V1=REDACTED
AUDIT_LOG_ENCRYPTION_KEY_V2=REDACTED

# Sentry Error Tracking & APM
SENTRY_DSN=https://your-dsn-key@sentry.io/project-id

# Large Language Model APIs
LLM_API_KEY=your_primary_openai_compatible_api_key
ANTHROPIC_API_KEY=your_anthropic_api_key_here
ANTHROPIC_MODEL=claude-haiku-4-5-20251001

# System Notifications & Alerts
SMTP_HOST=smtp.mailtrap.io
SMTP_PORT=2525
SMTP_USER=mock_smtp_user
SMTP_PASS=mock_smtp_password
SMTP_ALERT_RECIPIENT=compliance-officer@slaythebear.com
```

---

## 3. Connecting the Frontend (Developer API Guide)

### A. Authentication

Production auth is **register + login**, returning a short-lived access token and a
rotating refresh token. (Implementation: `src/api/auth.ts`; full detail in
`AUTHENTICATION_ROADMAP.md`.)

1. **Register**: `POST /api/auth/register`
    ```json
    { "email": "dev@example.com", "username": "hassan_dev_user", "password": "Str0ng!Pass1" }
    ```
    Password policy: min 8 chars incl. upper, lower, digit, special. Returns `201`.

2. **Login**: `POST /api/auth/login`
    ```json
    { "identity": "hassan_dev_user", "password": "Str0ng!Pass1" }
    ```
    Response:
    ```json
    {
      "token": "eyJhbGciOi...",        // access JWT (HS256, default 15m TTL)
      "refresh_token": "…",
      "session_id": "sess_…",
      "user": { "username": "…", "email": "…", "role": "user" }
    }
    ```
    After 5 failed attempts per account+IP the endpoint locks out (HTTP 429) for 15 min.

3. **Authenticated requests**: send `Authorization: Bearer <token>` on every protected route.

4. **Refresh**: `POST /api/auth/refresh` with `{ "refresh_token": "…" }` → a new access
    token + rotated refresh token. Replaying an old refresh token is treated as theft and
    revokes all of the user's sessions (`401`, code 40141).

5. **Logout**: `POST /api/auth/logout` (authenticated) revokes the current token + its
    refresh family; `POST /api/auth/logout-all` revokes every session for the user.

> **Dev shortcut:** `POST /api/auth/session` mints a token from just a `user_id` (no
> password) for local/test use only. It returns **403 in production** (never use it for real auth).
>
> **Admin:** admin endpoints require a JWT carrying a signed `role: "admin"` claim
> (provision with `npm run seed:admin`). The old `X-Admin-Bypass` header was removed.

### B. Stateful Conversational Chat
*   **Endpoint:** `POST /api/chat`
*   **Headers:** Include `Authorization: Bearer <JWT_TOKEN>`
*   **Request Payload:**
    ```json
    {
      "message": "Explain what is a stock split and does it guarantee performance?",
      "session_id": "session_abc123",
      "language": "en"
    }
    ```
*   **Response Payload:**
    ```json
    {
      "response": "Hello, I am Mr. Finley. A stock split is a corporate action...",
      "disclosure_version": "v1.0.0",
      "session_id": "session_abc123",
      "blocked": false,
      "metadata": {
        "pii_detected": false,
        "pii_detections": [],
        "cleaned_input": "Explain what is a stock split...",
        "model_used": "claude-haiku-4-5-20251001",
        "latency_ms": 1820,
        "is_fallback_active": false,
        "is_circuit_open": false,
        "intent": "educational_chat"
      }
    }
    ```

### C. Active Financial Calculators
*   **Amortization Schedule Loan Simulation:**
    *   **Endpoint:** `POST /api/simulation/start`
    *   **Payload:** `{"principal": 10000, "annualRate": 0.05, "termMonths": 24, "type": "amortization"}`
    *   **Returns:** Exact loan breakdowns, monthly payments, total costs, and full schedules.
*   **Compound Interest Calculator:**
    *   **Endpoint:** `POST /api/simulation/start`
    *   **Payload:** `{"principal": 5000, "annualRate": 0.07, "termMonths": 60, "type": "compound"}`
    *   **Returns:** Year-over-year balance growth, timeline, and accumulated interest.

---

## 4. Testing & Verifying System Integrity

Developers can verify the server by running standard Jest tests and TDD scripts:

1.  **Standard Unit Testing (Jest):**
    ```bash
    npm run test
    ```
    This launches the Jest unit specs checking PII redactors, guardrails, key storage, and calculator math.
2.  **Test Coverage Metrics:**
    ```bash
    npm run test:coverage
    ```
    Generates a full line-by-line coverage analysis report inside the `./coverage` folder.
3.  **TDD Operations Suite:**
    ```bash
    npm run test:tdd
    ```
    Executes the cryptographic ledger chain test, PBKDF2 GCM key rotations, the educational paper-trading simulator, and interactive game governance compliance rules.

---

## 5. Common Developer Q&A (Hassan Handover FAQ)

#### Q1: What happens if a user submits sensitive PII (like a Social Security Number)?
*   **Answer:** The `PIIScanner` automatically scrubs the input, replaces the sensitive value with a redacted block (e.g. `[REDACTED_SSN]`), and proceeds with the safe sanitized text. Simultaneously, `NotificationService` generates a warning and fires a real-time compliance alert.

#### Q2: How do we switch the LLM execution from the Backup LLM to Anthropic (Claude)?
*   **Answer:** Simply populate the `ANTHROPIC_API_KEY` in the `.env` file. The backend automatically detects the presence of the key and transparently promotes the primary pipeline to use Claude. If the Anthropic key is removed or the service experiences high latency, the opossum circuit breaker opens and falls back to the backup OpenAI-compatible LLM endpoint instantly.

#### Q3: How does regulatory key rotation work?
*   **Answer:** Whenever the compliance guidelines require a security key swap, simply write a new 64-char hex key into `AUDIT_LOG_ENCRYPTION_KEY_V2` and update `ACTIVE_AUDIT_LOG_KEY_VERSION=v2`. When the server boots, it uses Key V2 for all new audit blocks while decrypting old logs transparently with Key V1 using payload version prefixes.

---

## 6. Curriculum, Course Content & Delivery Engine

We have successfully injected a complete personal finance curriculum engine allowing curriculum writers to author lessons in Markdown, convert them to Zod-validated JSON, seed them to MongoDB, and deliver them to students through secure API streams.

### A. Core Curriculum Models & Schemas
- **`Level` (`src/models/Level.ts`):** 5-stage progression model (Beginner, Intermediate, Advanced, Expert, Master).
- **`Badge` (`src/models/Badge.ts`):** Unlocks dynamically when user XP meets the defined `xp_threshold`.
- **`Module` (`src/models/Module.ts`):** 16 curriculum modules linked to difficulty levels.
- **`Lesson` (`src/models/Lesson.ts`):** Educational sequences containing structured hooks, key concepts, did-you-know anecdotes, Mr. Finley quotes, and takeaways. Indexed per slug and language.
- **`Quiz` (`src/models/Quiz.ts`):** Integrated module quizzes verifying comprehension.

### B. Curriculum API Endpoints
1.  **Get Levels Status (`GET /api/levels`):** Returns all levels. Unlocked boolean is evaluated based on user's current progress sequence.
2.  **Get Level Modules (`GET /api/levels/:level/modules`):** Returns modules inside a level with exact completion percentages:
    $$\text{completion}\% = \text{round}\left( \frac{\text{completed lessons in module}}{\text{total lessons in module}} \times 100 \right)$$
3.  **Get Module Lessons (`GET /api/modules/:module/lessons`):** Returns lessons within a module tagged as `'complete'` or `'not_started'`.
4.  **Get Lesson Details (`GET /api/lessons/:slug?language=en|es`):** Returns structured lesson content with Spanish localization query param. Fallbacks automatically to English if a localized record is missing.
5.  **Complete a Lesson (`POST /api/lessons/:slug/complete`):** Awards 50 XP (records in append-only `XPLedger`), saves completion in `UserProgress`, tests for badge thresholds, and returns the next lesson's slug to guide the frontend routing.
6.  **Get Quiz Shielded (`GET /api/quizzes/:slug`):** Returns questions **without `correct_index`** so students cannot inspect client-side network packets to cheat.
7.  **Submit Quiz Graded (`POST /api/quizzes/:slug/submit`):** Grades options, logs to `QuizAttempt`, awards 100 XP (and a 50 XP perfect bonus), checks badge triggers, promotes the user's level (e.g. from Beginner to Intermediate if the module quiz passes), and returns the detailed answers, correct indexes, and explanations.

### C. Content Seeding & Converter Scripts
- **Seeding Curriculum Collections:**
  ```bash
  npm run seed          # Safe upsert of all levels, modules, lessons, quizzes, badges
  npm run seed:reset    # Drops curriculum collections and performs clean re-seed
  ```
- **Compiling Lesson Markdown to Zod-Validated JSON:**
  Curriculum writers author lessons in raw markdown files under `content/en/beginner/...` using the `## HOOK`, `## KEY CONCEPT 1`, `## DID YOU KNOW`, and `## KEY TAKEAWAY` headers. Convert them to database-ready seed JSONs with:
  ```bash
  ts-node scripts/md-to-json.ts --input content/en/beginner/module-1-money-management/lesson-1-building-a-budget.md --output content/seed/
  ```

---

## 7. Safe Credentials & Secrets Sharing Workflow

To securely hand over `.env` files and API credentials to the development team without risking leakages:
1. **Never Commit Secrets:** Confirm that `.env` remains in `.gitignore`.
2. **Secure Vault Sharing:**
   - **Recommended:** Store the `.env` template values in a shared vault using a secure team credentials manager (such as **1Password Teams**, **Bitwarden**, or **Keeper**).
   - Alternatively, use secret sync daemons such as **Doppler** or **EnvKey** to inject credentials directly into staging/local environments dynamically.
3. **One-Time Encrypted Links:** For ad-hoc credential sharing, use self-destructing encrypted note shares (e.g. 1Password Send or a private `shlink` portal).

---

## 8. Admin Dashboard Lifecycle & Deployment Recommendations

Currently, the Admin Compliance Portal is served as a static HTML file at `/admin` directly by this monolith, gated behind `ADMIN_PANEL_ENABLED=true` (off by default). For production hosting, consider the following options:
* **Option A: Retain & Restrict (VPN / IP Whitelist):** If kept in the backend, restrict the `/admin` and `/api/admin/*` endpoints behind a corporate VPN, Cloudflare Access / Tunnels, or an Nginx IP whitelist to restrict public exposure.
* **Option B: Complete Separation (Static S3/GCS + CORS):** Separate `src/public/admin.html` into a separate static web app hosted on secure storage (like AWS S3 or Google Cloud Storage) served over a private domain. The backend APIs can then enable CORS selectively for this admin origin with strict origin headers.

---

## 9. Endurance & Stress Testing Suite

We have implemented a dual-phase endurance and stress testing framework in `tests/enduranceTest.ts`.

- **Phase 1: High-Load Base Validation:** Simulates a sustained load of 250 concurrent virtual users for a specified duration (configurable via `--duration`) to verify normal load stability and baseline performance.
- **Phase 2: Stress / Breakdown Phase:** Incrementally ramps up concurrency (by 50 VUs every 15 seconds) from 250 VUs up to a peak of `maxVUs` (configurable via `MAX_VUS` env variable, defaulting to 1500) to find the server's absolute breaking point.
- **Breakdown Triggers:** A systemic collapse is detected if:
  1. The server process crashes (OOM or SIGKILL).
  2. The window-based request error rate exceeds 10%.
  3. The average window latency exceeds 15,000ms.
- **Success Exit Criteria:** If the server handles the peak load stably without breakdown for 3 intervals (15 seconds), the test exits successfully with code 0 to prevent infinite hanging under highly optimized configurations.
- **Cleanup:** On completion, the suite automatically purges all mock data (e.g. `endurance_user_*` collections) and gracefully terminates the test server process.

- **To run verification (fast):**
  ```bash
  MAX_VUS=300 npx ts-node tests/enduranceTest.ts --duration=30s
  ```
- **To run full soak / stress:**
  ```bash
  npx ts-node tests/enduranceTest.ts
  ```

