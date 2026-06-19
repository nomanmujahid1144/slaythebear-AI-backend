# Authentication - Slay The Bear

## Status: implemented

Real authentication is built and working. This file used to describe it as a
future phase; that's no longer accurate. Below is what exists today and the few
items still outstanding.

## What's implemented

### User model (`src/models/User.ts`)
- `email` and `username`, both unique and indexed
- `password_hash` (never the plaintext)
- `role` enum (`user` / `admin`), defaults to `user`
- `created_at` / `updated_at` timestamps
- Pre-save hook rejecting prohibited PII/financial fields

### Password hashing (`src/utils/auth.ts`)
- Node `scrypt` KDF (N=16384, r=8, p=1) with a random 16-byte salt, stored as
  `salt:hash`
- Verification uses `crypto.timingSafeEqual` to avoid timing attacks

### Endpoints (`src/api/auth.ts`)
- `POST /api/auth/register`: zod validation, password complexity (min 8,
  upper/lower/digit/special), duplicate check, hashing, `UserProgress` init
- `POST /api/auth/login`: verifies the hash and mints a short-lived HS256 access token (default 15m, `ACCESS_TOKEN_TTL`) carrying
  a signed `role` claim, plus a Redis session
- `POST /api/auth/session`: credential-less token minting for dev/test only.
  Returns `403` when `NODE_ENV === 'production'`.

### Middleware
- `src/middleware/auth.ts`: verifies the `Bearer` JWT (HS256), attaches
  `user_id` and `role`
- `src/middleware/admin.ts`: admin access requires the signed `role: 'admin'`
  claim. The old `X-Admin-Bypass` header bypass has been removed. A `user_id`
  containing "admin" grants admin only outside production (dev/test convenience).

### Token lifecycle (short access + rotating refresh)
- Access tokens are short-lived: `ACCESS_TOKEN_TTL` env, default `15m`.
- `login` also issues an opaque **refresh token** (`refresh_token`), stored
  hashed in Redis (`src/services/refreshTokenService.ts`).
- `POST /api/auth/refresh` rotates the refresh token and mints a fresh access
  token. Replaying an already-rotated refresh token is treated as theft: the
  whole token family and all the user's access tokens are revoked (401, 40141).
- The refresh family is tied to the login session, so `logout` revokes it;
  `logout-all` revokes every refresh family for the user.

### Token revocation (per access token)
- Access tokens carry a `jti`; `authMiddleware` rejects revoked tokens (40106)
  and tokens issued before a per-user cutoff (40107).
- `POST /api/auth/logout` (revoke this token + its refresh family) and
  `POST /api/auth/logout-all` (revoke everything for the user).

### Auth observability + brute-force defense
- Login/logout/register/lockout events are recorded with IP + user-agent
  (`src/models/AuthEvent.ts`); 5 failed attempts per identity+IP / 15-min window
  triggers a lockout (429, 42910). `trust proxy` is set for reliable `req.ip`.

### Admin provisioning
- `npm run seed:admin` (`scripts/seed-admin.ts`) creates/promotes an admin
  (`role: 'admin'`) from env credentials: the production path to grant admin.

### Production guards
- `/api/auth/session` is disabled in production (403, code 40310)
- `createSession` and `login` refuse the committed `change-me` placeholder
  `JWT_SECRET` in production
- `RATE_LIMITER_ENABLED` / `INPUT_SANITIZATION_ENABLED` are force-enabled in
  production by `src/config/env.ts`.

## Verified

All of the above are exercised against a running server and covered by permanent
suites: `testTokenRevocation.ts`, `testTokenRefresh.ts`, plus the auth assertions
in `backend.test.ts`. Registration, login, token enforcement, lockout, revocation,
refresh rotation, and reuse detection all pass in the master gate.

## Outstanding

- **Token binding (device/IP).** Not implemented: rotation + reuse detection is
  the current theft mitigation. Hard IP binding is deferred (breaks mobile/NAT).
- **Per-user revocation cutoff has 1-second granularity:** an access token issued
  in the same wall-clock second as a `logout-all`/reuse-revoke can survive until
  its short TTL expires. Mitigated by the short access TTL + dead refresh family;
  acceptable in practice.
- **Test-harness auth model.** Suites still mint tokens via `/api/auth/session`
  (allowed because they run as development). If that endpoint is ever removed,
  switch them to a register/login handshake helper.
- **Register user-enumeration (P5).** `/api/auth/register` reveals whether an
  email/username exists; the clean fix needs email-verification infra.
