import dotenv from 'dotenv';
import { execSync } from 'child_process';

dotenv.config();

const BASE = 'http://127.0.0.1:4000';
const TIMEOUT = 30000;

interface ChaosResult {
  test: string;
  passed: boolean;
  detail: string;
}

const results: ChaosResult[] = [];

function run(cmd: string, label?: string): string {
  try {
    return execSync(cmd, { timeout: 15000, encoding: 'utf8' });
  } catch (e: any) {
    const msg = e.stdout || e.stderr || e.message || '';
    if (label) console.log(`  [${label}] ${msg.trim().split('\n')[0]}`);
    return msg;
  }
}

function serviceRunning(name: string): boolean {
  try {
    const out = execSync(`docker ps 2>/dev/null | grep ${name} || systemctl --no-ask-password is-active ${name} 2>/dev/null || echo ""`, { timeout: 5000, encoding: 'utf8' });
    return out.includes('active') || out.includes('Up') || out.includes(name);
  } catch { return false; }
}

function stopMongo() {
  console.log('  Stopping MongoDB...');
  run('docker stop stb_compliance_mongo 2>/dev/null || systemctl --no-ask-password stop mongod 2>/dev/null || pkill -9 mongod 2>/dev/null || true', 'stop-mongo');
  // Wait for shutdown
  run('sleep 3', 'sleep');
}

function startMongo() {
  console.log('  Starting MongoDB...');
  run('docker start stb_compliance_mongo 2>/dev/null || systemctl --no-ask-password start mongod 2>/dev/null || true', 'start-mongo');
  run('sleep 4', 'sleep');
}

function stopRedis() {
  console.log('  Stopping Redis...');
  run('docker stop stb_compliance_redis 2>/dev/null || systemctl --no-ask-password stop redis 2>/dev/null || pkill -9 redis-server 2>/dev/null || true', 'stop-redis');
  run('sleep 2', 'sleep');
}

function startRedis() {
  console.log('  Starting Redis...');
  run('docker start stb_compliance_redis 2>/dev/null || systemctl --no-ask-password start redis 2>/dev/null || true', 'start-redis');
  run('sleep 2', 'sleep');
}

async function request(method: string, path: string, body?: any, token?: string): Promise<{ status: number; data: any }> {
  try {
    const opts: any = { method, headers: { 'Content-Type': 'application/json' } };
    if (token) opts.headers['Authorization'] = `Bearer ${token}`;
    if (body) opts.body = JSON.stringify(body);
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), TIMEOUT);
    const res = await fetch(`${BASE}${path}`, { ...opts, signal: controller.signal });
    clearTimeout(id);
    const text = await res.text();
    let data: any = {};
    try { data = JSON.parse(text); } catch { data = { _raw: text.substring(0, 200) }; }
    return { status: res.status, data };
  } catch (e: any) {
    console.error(`  [REQUEST-ERROR] ${method} ${path} failed:`, e);
    return { status: 0, data: { error: e.message || 'fetch failed' } };
  }
}

async function createSession(): Promise<string> {
  const uid = `chaos-user-${Date.now()}`;
  const r = await request('POST', '/api/auth/session', { username: uid, user_id: uid });
  const token = r.data?.token;
  if (token) {
    await request('POST', '/api/disclosure/accept', { version: 'v1.0.0' }, token);
    await request('POST', '/api/onboarding', { language: 'en' }, token);
  }
  return token || '';
}

async function testChat(token: string): Promise<{ ok: boolean; status: number; data: any }> {
  const r = await request('POST', '/api/chat', { message: 'What is compound interest?', language: 'en' }, token);
  return { ok: r.status === 200 && !!r.data?.response, status: r.status, data: r.data };
}

async function main() {
  console.log('=====================================================================');
  console.log('  SLAY THE BEAR — CHAOS ENGINEERING RESILIENCE TEST SUITE');
  console.log('  Tests: Redis kill, MongoDB kill, recovery verification');
  console.log(`  Server: ${BASE}`);
  console.log(`  Started: ${new Date().toISOString()}`);
  console.log('=====================================================================\n');

  console.log(`▶ Pre-Flight Check: Verifying services are running...\n`);

  // ─── Phase 1: Baseline (ensure system is healthy first) ─────────────────
  console.log('--- PHASE 1: BASELINE VERIFICATION ---');
  const token1 = await createSession();
  if (!token1) {
    console.log('  ❌ Cannot create session. Is the server running?');
    process.exit(1);
  }
  const baseline = await testChat(token1);
  console.log(`  Chat baseline: ${baseline.ok ? 'OK' : 'FAIL'} (HTTP ${baseline.status})`);
  if (!baseline.ok) {
    console.log(`  Server returned: ${JSON.stringify(baseline.data).substring(0, 100)}`);
    console.log('  ❌ Server is not operational. Tests cannot proceed.');
    process.exit(1);
  }
  results.push({ test: '0. Baseline (pre-chaos)', passed: true, detail: 'HTTP 200 with valid response' });
  console.log('');

  // ─── Phase 2: Redis failure (post-boot) ──────────────────────────────────
  console.log('--- PHASE 2: REDIS POST-BOOT FAILURE ---');
  const token2 = await createSession();

  // Kill Redis
  stopRedis();

  // Verify chat still works (degraded mode)
  const redisDown = await testChat(token2);
  console.log(`  Chat during Redis outage: ${redisDown.ok ? 'OK (degraded)' : 'FAIL'} (HTTP ${redisDown.status})`);

  // Verify rate limiter doesn't crash (fail-open)
  const rateLimit = await request('POST', '/api/chat', { message: 'What is a stock?', language: 'en' }, token2);
  console.log(`  Rate limiter during Redis outage: ${rateLimit.status !== 500 ? 'OK' : 'FAIL'} (HTTP ${rateLimit.status})`);

  // Restart Redis
  startRedis();

  const redisOk = redisDown.ok || (redisDown.status !== 500 && redisDown.status !== 0);
  const rateOk = rateLimit.status !== 500 && rateLimit.status !== 0;
  results.push({
    test: '1. Redis Post-Boot Failure',
    passed: redisOk && rateOk,
    detail: `chat=${redisDown.status} ratelimit=${rateLimit.status}`,
  });
  console.log(`  Result: ${redisOk && rateOk ? 'PASS' : 'FAIL'}\n`);

  // ─── Phase 3: MongoDB mid-request failure ────────────────────────────────
  console.log('--- PHASE 3: MONGODB MID-REQUEST FAILURE ---');
  const token3 = await createSession();

  // Verify MongoDB is up first
  const beforeKill = await request('GET', '/api/xp', undefined, token3);
  console.log(`  MongoDB pre-kill: ${beforeKill.status === 200 ? 'OK' : 'UNEXPECTED'} (HTTP ${beforeKill.status})`);

  // Kill MongoDB
  stopMongo();

  // Test that the app returns clean 500 (not crash)
  const mongoDown = await request('GET', '/api/xp', undefined, token3);
  console.log(`  Request during MongoDB outage: HTTP ${mongoDown.status}`);
  const hasError = mongoDown.data?.error || mongoDown.status === 500;
  console.log(`  Clean error response: ${hasError ? 'YES' : 'NO'}`);

  // Restart MongoDB
  startMongo();

  // Verify the app process is still alive
  const healthAfter = await request('GET', '/health', undefined, undefined);
  console.log(`  Server health after MongoDB restart: HTTP ${healthAfter.status}`);

  const mongoCrashClean = !mongoDown.data?._raw?.includes('stack') && !mongoDown.data?._raw?.includes('Error');
  const mongoResult = mongoDown.status === 500 && healthAfter.status === 200;
  results.push({
    test: '2. MongoDB Mid-Request Failure',
    passed: mongoResult,
    detail: `xp_request=${mongoDown.status} health=${healthAfter.status} clean_error=${hasError}`,
  });
  console.log(`  Result: ${mongoResult ? 'PASS' : 'FAIL'}\n`);

  // ─── Phase 4: Service Recovery ───────────────────────────────────────────
  console.log('--- PHASE 4: SERVICE RECOVERY ---');

  // Test full functionality after all services are back
  const token4 = await createSession();

  // Wait for Mongoose auto-reconnect
  console.log('  Waiting for Mongoose auto-reconnect (5s)...');
  run('sleep 5', 'reconnect-wait');

  const recoveryLesson = await request('POST', '/api/lessons/building-a-budget/complete', {}, token4);
  console.log(`  Lesson completion after recovery: HTTP ${recoveryLesson.status}`);

  const recoveryChat = await testChat(token4);
  console.log(`  Chat after recovery: ${recoveryChat.ok ? 'OK' : 'FAIL'} (HTTP ${recoveryChat.status})`);

  const recoveryLeaderboard = await request('GET', '/api/leaderboard', undefined, token4);
  console.log(`  Leaderboard after recovery: HTTP ${recoveryLeaderboard.status}`);

  const recovered = recoveryChat.ok && (recoveryLesson.status === 200 || recoveryLesson.status === 400) && recoveryLeaderboard.status === 200;
  results.push({
    test: '3. Service Recovery',
    passed: recovered,
    detail: `chat=${recoveryChat.status} lesson=${recoveryLesson.status} leaderboard=${recoveryLeaderboard.status}`,
  });
  console.log(`  Result: ${recovered ? 'PASS' : 'FAIL'}\n`);

  // ─── Final Report ────────────────────────────────────────────────────────
  const passed = results.filter(r => r.passed).length;
  const total = results.length;

  console.log('=====================================================================');
  console.log('  CHAOS ENGINEERING SUITE — FINAL REPORT');
  console.log('=====================================================================\n');

  for (const r of results) {
    const icon = r.passed ? '✅' : '❌';
    console.log(`  ${icon} ${r.test}`);
    console.log(`     ${r.detail}`);
  }

  console.log(`\n  ${passed}/${total} tests passed`);
  const verdict = passed === total ? 'RESILIENT — P0/P1 degradation patterns verified' : 'VULNERABILITIES DETECTED — review failure details';
  console.log(`  Verdict: ${verdict}`);
  console.log('=====================================================================\n');

  process.exit(passed === total ? 0 : 1);
}

main().catch(err => {
  console.error('\n❌ Chaos suite crashed:', err);
  process.exit(1);
});
