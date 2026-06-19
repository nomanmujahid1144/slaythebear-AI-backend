#!/usr/bin/env bash
#
# deploy-full-green.sh — Full-green test deployment for Slay The Bear backend.
#
# Runs the entire master test suite to a clean PASS by resolving the one
# structural conflict in the harness: the bulk integration/concurrency suites
# create many sessions (need the auth rate limiter OFF), while the Production
# Readiness suite asserts a 429 (needs it ON). Same per-IP bucket → can't share.
#
# Strategy (two phases against one rebuilt server binary):
#   Phase 1 — server with RATE_LIMITER_ENABLED=false → run master suite with
#             Production Readiness skipped (MASTER_SKIP_PRODREADY=true).
#   Phase 2 — server with RATE_LIMITER_ENABLED=true  → run Production Readiness
#             alone (rate-limit keys flushed first) to validate all 5 checks.
#   Verdict — green only if BOTH phases exit 0.
#
# Prerequisites (the orchestrator must ensure these):
#   - MongoDB reachable per .env MONGO_URL, Redis per .env REDIS_URL
#   - .env present with REAL secrets (ANTHROPIC_API_KEY, AUDIT_LOG_ENCRYPTION_KEY,
#     LLM_API_KEY, JWT_SECRET) and CACHE_ENABLED=true, HEALTH_CHECK_ENABLED=true
#   - redis-cli available (for rate-limit flush); node + npm installed
#
# Usage:
#   bash deploy-full-green.sh           # fast mode (skips 30-min prod sim)
#   FULL=1 bash deploy-full-green.sh    # full mode (includes prod sim + soak)
#
set -uo pipefail

PROJECT_DIR="/media/tims/Other/Slay The Bear"
PORT="${PORT:-4000}"
REDIS_URL_DEFAULT="redis://127.0.0.1:6379"
FAST_FLAG="--fast"; [ "${FULL:-0}" = "1" ] && FAST_FLAG=""
SERVER_PID=""
LOG_DIR="/tmp/stb-deploy"
mkdir -p "$LOG_DIR"

cd "$PROJECT_DIR" || { echo "FATAL: cannot cd to project dir"; exit 1; }

# Resolve REDIS_URL from .env (for rate-limit flushing), else default.
REDIS_URL="$(grep -E '^REDIS_URL=' .env 2>/dev/null | head -1 | cut -d= -f2-)"
REDIS_URL="${REDIS_URL:-$REDIS_URL_DEFAULT}"

log()  { echo -e "\n=== $* ==="; }
fail() { echo "DEPLOY FAILED: $*"; exit 1; }

stop_server() {
  if [ -n "$SERVER_PID" ] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill "$SERVER_PID" 2>/dev/null
    for _ in 1 2 3 4 5; do kill -0 "$SERVER_PID" 2>/dev/null || break; sleep 1; done
    kill -9 "$SERVER_PID" 2>/dev/null || true
  fi
  # Belt-and-suspenders: free the port regardless of who holds it.
  fuser -k "${PORT}/tcp" 2>/dev/null || true
  SERVER_PID=""
}
trap stop_server EXIT INT TERM

flush_rate_limits() {
  redis-cli -u "$REDIS_URL" --scan --pattern 'stb:ratelimit:*' 2>/dev/null \
    | xargs -r redis-cli -u "$REDIS_URL" del >/dev/null 2>&1 || true
}

# Start the server with a given RATE_LIMITER_ENABLED value; rest of config from .env.
start_server() {
  local rate_limiter="$1" logfile="$2"
  stop_server
  # PAPER_TRADING_ENABLED forced on so the Educational Simulator suite always has
  # its routes mounted, regardless of the local .env feature-flag value.
  RATE_LIMITER_ENABLED="$rate_limiter" PAPER_TRADING_ENABLED=true PORT="$PORT" node dist/index.js > "$logfile" 2>&1 &
  SERVER_PID=$!
  # Wait up to 30s for health.
  for i in $(seq 1 30); do
    if [ "$(curl -s -m 2 -o /dev/null -w '%{http_code}' "http://127.0.0.1:${PORT}/health" 2>/dev/null)" = "200" ]; then
      echo "server ready (pid $SERVER_PID, rate_limiter=$rate_limiter) after ${i}s"
      return 0
    fi
    if ! kill -0 "$SERVER_PID" 2>/dev/null; then
      echo "--- server log ---"; tail -20 "$logfile"; fail "server exited during startup"
    fi
    sleep 1
  done
  echo "--- server log ---"; tail -20 "$logfile"; fail "server did not become healthy on :$PORT"
}

# ─────────────────────────────────────────────────────────────────────────────
log "PRECHECKS"
[ -f .env ] || fail ".env not found — real secrets required (see ENVIRONMENT_VARIABLES.md)"
command -v node >/dev/null || fail "node not installed"
command -v redis-cli >/dev/null || echo "WARN: redis-cli missing — rate-limit flush will be skipped"

log "BUILD (tsc)"
npm run build || fail "build failed"

log "PHASE 1: BULK MASTER SUITE (rate limiter OFF, Production Readiness skipped)"
start_server "false" "$LOG_DIR/server-phase1.log"
flush_rate_limits
MASTER_SKIP_PRODREADY=true npx ts-node tests/runMasterSuite.ts $FAST_FLAG \
  2>&1 | tee "$LOG_DIR/master-phase1.log"
PHASE1=${PIPESTATUS[0]}
stop_server
echo "Phase 1 exit code: $PHASE1"

log "PHASE 2: PRODUCTION READINESS (rate limiter ON, isolated)"
start_server "true" "$LOG_DIR/server-phase2.log"
flush_rate_limits
npx ts-node src/tests/testProductionReadiness.ts \
  2>&1 | tee "$LOG_DIR/prodready-phase2.log"
PHASE2=${PIPESTATUS[0]}
stop_server
echo "Phase 2 exit code: $PHASE2"

# ─────────────────────────────────────────────────────────────────────────────
log "FINAL VERDICT"
echo "  Phase 1 (bulk master suite):     $([ "$PHASE1" -eq 0 ] && echo PASS || echo FAIL)"
echo "  Phase 2 (production readiness):   $([ "$PHASE2" -eq 0 ] && echo PASS || echo FAIL)"
echo "  Logs: $LOG_DIR/"
if [ "$PHASE1" -eq 0 ] && [ "$PHASE2" -eq 0 ]; then
  echo "  RESULT: ALL GREEN — READY FOR PUSH"
  exit 0
else
  echo "  RESULT: FAILURES PRESENT — review logs above"
  exit 1
fi
