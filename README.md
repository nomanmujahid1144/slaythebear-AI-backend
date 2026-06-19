# Slay The Bear - Compliance Backend

Slay The Bear is an educational financial game server built with Node.js, Express, TypeScript, MongoDB, and Redis. It acts as a regulatory and security middleware to protect players while interacting with AI financial tutors (like Mr. Finley).

---

## Project Status & Roadmap

This project is **currently in active development**. The core compliance architecture is fully built, and the repository is being prepared for upcoming integration phases.

### What is Completed
*   **Compliance Orchestration:** Microsoft Presidio PII scanning, input regex boundary checks, and output compliance scanning (detecting guarantees, personalized advice).
*   **Immutable Cryptographic Ledger:** Encrypted at-rest audit trails (using **AES-256-GCM**) chained sequentially (via **SHA-256**) for regulatory auditing.
*   **Curriculum Engine:** Full schemas and seed systems for levels, modules, markdown lessons, badges, quizzes, and XP points.
*   **Agnostic LLM Engine:** Flexible routing defaulting to Anthropic Claude (Haiku/Sonnet) and generic OpenAI-compatible models (completely sanitized of vendor-specific branding).
*   **Testing Suites:** Automated unit testing (Jest) and TDD security/compliance auditing tools.

### What is in Progress
*   **Curriculum Content Seeding:** Creating and compiling financial literacy courses and interactive quizzes into MongoDB.
*   **Model Tuning:** Tuning model parameters (such as **LLM temperature**, max output tokens, and persona-enforcing system prompts) to refine Mr. Finley's calm, credible, and confident character.
*   **Edge-Case Evaluation:** Expanding test vectors to probe prompt boundaries for advice-refusal edge cases.

### Planned Infrastructure (Proposal Blueprint)
*   **Semantic Cache:** Integrating vector-similarity Redis cache to reduce LLM token usage and latency.
*   **Multilingual Localization:** Dynamic localization for curriculums and responses.
*   **Brokerage Integration (future, compliance-gated):** Today the platform ships a self-contained educational paper-trading simulator with no real brokerage connection (by design, for SEC/FINRA compliance). A live broker-dealer integration would be a separately scoped, compliance-reviewed effort; it is not wired today.
*   **Voice AI Channel:** Speech-to-text (Whisper/Deepgram) and text-to-speech (ElevenLabs) audio voice pipeline integration.
*   **Staged Monitoring:** Integrating Sentry performance monitoring and BetterStack log aggregation.

---

## How It Works

```
[User Input] ──> [Input Guardrails] ──> [LLM API (Claude/OpenAI Compatible)] 
                                                  │
                                                  ▼
[Client Response] <── [Safe Redirection] <── [Output Scanner]
```

### 1. Input Guardrails
Checks incoming prompts for:
*   Direct transactional attempts (e.g., trying to place trades or execute orders).
*   Jailbreaks (e.g., asking the tutor to ignore instructions or act as a "DAN").
*   Specific ticker actions (e.g., asking "Should I buy AAPL?").

### 2. Output Scanner
Scans the model's response before sending it back to the client:
*   **Performance Guarantees**: Flags and blocks statements claiming "guaranteed returns", "risk-free", or "double your money". Negated disclaimers (e.g., *"No investment is guaranteed"*) are dynamically parsed and allowed.
*   **Personalized Investment Advice**: Blocks specific buy/sell suggestions or personalized asset allocations.
*   **PII & Key Redaction**: Scrubs system secrets, API keys, and sensitive user information.

If a violation is triggered, the engine blocks the output, returns a compliant redirection message, and sends an automated security alert to the dashboard and Sentry.

### 3. Cryptographic Audit Ledger
Every compliance trigger and chat interaction is logged into a MongoDB collection where payloads are encrypted at-rest using **AES-256-GCM** and cryptographically chained together using SHA-256 hashing. The ledger is immutable and verified on startup.

---

## Git Repository Preparation & Cleanup

Before pushing the codebase to a remote Git repository:

1.  **Dependencies & Built Code**: These are automatically ignored by our `.gitignore`. Do not commit `node_modules/` or `dist/`.
2.  **Private Files**: `.env` containing your active API keys is ignored. Never commit `.env` directly.
3.  **Business Documentation**: All client-facing proposals, duplicative PDF slides, and planning sheets are excluded via `.gitignore` to keep the repository clean and developer-focused.

### Pushing to Git for the First Time:
```bash
# Initialize git
git init

# Add all files (excluding ignored ones)
git add .

# Create initial commit
git commit -m "feat: initialize Slay The Bear compliant backend"

# Connect and push
git remote add origin <your-git-repository-url>
git branch -M main
git push -u origin main
```

---

## Local Development & Setup

### Requirements
*   Node.js (v18+)
*   MongoDB
*   Redis

### 1. Configure Environment Variables
Copy the template configuration file:
```bash
cp env.template .env
```
Open `.env` and fill in your keys. **Required**: the server refuses to boot without these (validated in `src/config/env.ts`; full list in `ENVIRONMENT_VARIABLES.md`):
*   `JWT_SECRET`: Signing key for session JWTs (min 16 chars).
*   `AUDIT_LOG_ENCRYPTION_KEY`: AES-256-GCM key for audit payloads (exactly 64 hex chars). Generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
*   `ANTHROPIC_API_KEY`: Claude API key (the primary model path).
*   `LLM_API_KEY`: Key for the OpenAI-compatible backup LLM.
*   `MONGO_URL`: MongoDB connection string (defaults to `mongodb://127.0.0.1:27017/slaythebear`).
*   `REDIS_URL`: Redis connection string (defaults to `redis://127.0.0.1:6379`).

### 2. Install and Start
```bash
# Install dependencies
npm install

# Build TypeScript
npm run build

# Start in development mode (hot reloading)
npm run dev
```
The server will start on port `4000` (configurable via `PORT` in `.env`).

---

## AWS Production Deployment

The codebase is Dockerized and ready for production deployment on **AWS Elastic Beanstalk**, **AWS App Runner**, or **AWS ECS (Fargate)**.

### Docker Build & Test Locally
```bash
# Build the container
docker build -t slay-the-bear-backend .

# Run container with docker-compose
docker-compose up -d
```

### Deploying to AWS App Runner (Recommended for Simplicity)
1.  Push the repository to GitHub.
2.  Go to the **AWS App Runner** console and click **Create Service**.
3.  Choose **Repository provider** and connect your GitHub repository.
4.  Configure the build settings:
    *   **Runtime**: `Node.js 18` or `Docker` (App Runner can build directly from the `Dockerfile`).
    *   **Build command**: `npm install && npm run build`
    *   **Start command**: `npm run start`
    *   **Port**: `4000`
5.  Add your production environment variables (at minimum `JWT_SECRET`, `AUDIT_LOG_ENCRYPTION_KEY`, `ANTHROPIC_API_KEY`, `LLM_API_KEY`, `MONGO_URL`, `REDIS_URL`; set `NODE_ENV=production` and `RATE_LIMITER_ENABLED=true`). See **`STAGING_DEPLOY_PLAN.md`** and **`ENVIRONMENT_VARIABLES.md`** for the complete, ordered deployment checklist.

---

## Frontend Integration Guide

The frontend connects directly to the backend Express server via a unified endpoint.

*   **API Endpoint**: `POST /api/chat`
*   **Headers**: 
    *   `Content-Type: application/json`
    *   `Authorization: Bearer <jwt_token>` *(Used to identify the session and track user progress)*

### Request Format
```json
{
  "message": "Explain dollar cost averaging."
}
```

### Response Format (Compliant Output)
When the interaction is completely compliant, the backend returns a `200 OK` with `blocked: false` and the AI response:
```json
{
  "response": "Dollar cost averaging is an investment strategy where you invest a fixed amount of money at regular intervals...",
  "disclosure_version": "v1.0.0",
  "session_id": "user-session-abc-123",
  "blocked": false,
  "metadata": {
    "pii_detected": false,
    "pii_detections": [],
    "model_used": "claude-haiku-4-5-20251001",
    "latency_ms": 1205,
    "is_fallback_active": false,
    "is_circuit_open": false,
    "intent": "educational_chat"
  }
}
```

### Response Format (Blocked / Violating Output)
If the user attempts a transaction, asks for stock recommendations, or if the AI output violates safety controls, the response is blocked (`blocked: true`) and a safe educational disclaimer is returned:
```json
{
  "response": "Mr. Finley is an educational assistant and cannot recommend specific assets, evaluate portfolios, or guarantee investment outcomes. For personalized advice, please consult a licensed financial advisor. I would be happy to explain general educational concepts regarding markets, risk management, or budgeting principles.",
  "disclosure_version": "v1.0.0",
  "session_id": "user-session-abc-123",
  "blocked": true,
  "metadata": {
    "pii_detected": false,
    "pii_detections": [],
    "model_used": "guardrail-regex-engine",
    "latency_ms": 14,
    "is_fallback_active": false,
    "is_circuit_open": false,
    "intent": "educational_chat"
  }
}
```

---

## API Endpoints

Source of truth: `src/routes.ts`. Every `/api/*` route except the public ones below requires `Authorization: Bearer <token>`.

* **Auth**: `POST /api/auth/register`, `/login`, `/refresh`, `/logout`, `/logout-all`. (`POST /api/auth/session` is dev/test-only and 403s in production.)
* **Chat & onboarding**: `POST /api/chat`, `/api/onboarding`.
* **Curriculum**: `GET /api/levels`, `/api/levels/:level/modules`, `/api/modules/:module/lessons`, `/api/lessons/:slug`; `POST /api/lessons/:slug/complete`; `GET /api/quizzes/:slug`; `POST /api/quizzes/:slug/submit`.
* **Gamification**: `GET /api/xp`, `/api/progress`, `/api/leaderboard`, `/api/daily-challenge`; `POST /api/daily-challenge/complete`, `/api/quiz/generate`, `/api/quiz/submit`.
* **Simulation**: `POST /api/simulation/start`, `/api/simulation/explain`.
* **Simulator** (only when `PAPER_TRADING_ENABLED=true`): `GET /api/simulator/user/profile`, `/accounts/:id/balances|positions|orders`, `/markets/quotes`; `POST /api/simulator/accounts/:id/orders`.
* **Disclosure**: `GET /api/disclosure`, `/api/disclosure/status`; `POST /api/disclosure/accept`.
* **Admin** (require a signed `role:"admin"` claim): `GET /api/audit`, `/api/admin/ledger/verify`, `/api/admin/analytics`, `/api/admin/pii/overrides`; `POST /api/admin/pii/overrides`.
* **Public / ops**: `GET /health`, `GET /metrics`; `GET /playground`; `GET /admin` (when `ADMIN_PANEL_ENABLED=true`).

## Frontend Developer Q&A

#### Q: How do we handle `blocked: true` on the UI?
If `blocked` is `true`, render the returned text in a highlighted card or alert box to indicate the system blocked a trade or stock recommendation attempt.

#### Q: Do we need to include disclaimer or warning text on our side?
No. The backend automatically appends the mandatory regulatory educational disclaimers (e.g., *"This information is for educational purposes only and does not constitute financial advice."*) to the end of every compliant educational answer. The frontend can display the output exactly as returned.

#### Q: How do we authenticate request sessions?
Register a user (`POST /api/auth/register`), then log in (`POST /api/auth/login`) to receive an **access token** + **refresh token**. Send the access token as `Authorization: Bearer <token>` on every protected request. Access tokens are short-lived (default 15m), and when one expires, call `POST /api/auth/refresh` with the refresh token to get a new pair; `POST /api/auth/logout` ends the session. Full flow in `AUTHENTICATION_ROADMAP.md`. (The credential-less `POST /api/auth/session` is dev/test-only and returns 403 in production.)

#### Q: What is the educational trading simulator?
Slay The Bear includes a self-contained educational paper-trading simulator. If a user asks a trade-execution or brokerage question, the backend routes them to the simulator to teach how brokerage requests work, without any real broker-dealer API connection. This keeps the application compliant with SEC/FINRA broker-dealer regulations.

#### Q: How do we test local changes?
Start the backend locally (`http://localhost:4000`). Run your local frontend copy and point your API client base URL to `http://localhost:4000/api/chat`.
