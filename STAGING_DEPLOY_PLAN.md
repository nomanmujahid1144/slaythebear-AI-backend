# Staging / Demo Deploy Plan - Slay The Bear

Outcome of a "grill-me" design review on 2026-06-13. Target: a **non-public
staging/demo** environment running in **production mode**.

## Decisions

| # | Decision | Rationale |
|---|---|---|
| 1 | Deploy as staging/demo (not GA) | P1-P8 hardening is backlog, not a gate, except what production mode forces |
| 2 | `NODE_ENV=production` + real register/login | Locks `/api/auth/session` (403) and the admin-username shortcut; forces real secrets |
| 3 | Provision admin via `scripts/seed-admin.ts` | No admin path exists in production; this is it (and closes the roadmap gap) |
| 4 | Seed curriculum from tracked `content/seed/*.json` | Source markdown is untracked; compiled JSON is in the repo |
| 5 | Put staging behind access control | Open registration + no email verification + user-enumeration (P5) make a public demo risky |

## Deploy checklist

### 1. Secrets (rotate, since the old values were exposed locally)
```
JWT_SECRET=<new 48-byte hex>            # node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
AUDIT_LOG_ENCRYPTION_KEY=<new 32-byte hex>
AUDIT_LOG_ENCRYPTION_KEY_V1=<new 32-byte hex>
ACTIVE_AUDIT_LOG_KEY_VERSION=v1
ANTHROPIC_API_KEY=<staging key>
```
Production refuses the `change-me` placeholder, so these are mandatory.

### 2. Environment
```
NODE_ENV=production
FRONTEND_URL=<staging frontend origin>   # CORS
ADMIN_PANEL_ENABLED=true                  # to demo the compliance dashboard
# RATE_LIMITER_ENABLED / INPUT_SANITIZATION_ENABLED are now auto-forced to true
# in production by src/config/env.ts: no need to set them, but harmless if you do.
```

### 3. Provision data
```
npm run build
npm run seed            # curriculum from content/seed/*.json
SEED_ADMIN_EMAIL=... SEED_ADMIN_USERNAME=... SEED_ADMIN_PASSWORD=... npm run seed:admin
```

### 4. Access control (since registration is open)
Front the demo with basic-auth / IP allowlist / `noindex`, or a reverse-proxy gate.

### 5. Smoke test
- `GET /health` → 200, mongo+redis up
- register a demo user → login → access a protected route
- `POST /api/auth/session` → **403** (confirms production lockdown)
- log in as the seeded admin → admin dashboard / ledger verify / analytics load

## Backlog (not blocking a restricted demo)
P1 auth-event logging + lockout · P4 token model (short-lived + refresh, binding) ·
P5 register enumeration · P6 response DTOs · P7 LLM single choke point · P8 CI SCA gate.
Fast-track **P1** if the demo audience is security-savvy (it's the flagship compliance story).
See `security-skill-runs/00-INDEX.md` for the full findings behind each.
