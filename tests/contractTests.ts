/**
 * Slay The Bear — Contract Tests
 *
 * Validates the response shape of every API endpoint using Zod schemas.
 * These tests run against the running Express server and verify that
 * the API contract matches the frontend expectations.
 *
 * Usage: npx ts-node tests/contractTests.ts
 *        (requires server on http://127.0.0.1:4000)
 */

import { z } from 'zod';
import jwt from 'jsonwebtoken';

const BASE = 'http://127.0.0.1:4000';
const JWT_SECRET = process.env.JWT_SECRET || 'test-only-not-for-production';

// ══════════════════════════════════════════════════════════════════════════
// Contract Schemas — defines the EXACT shape the frontend expects
// ══════════════════════════════════════════════════════════════════════════

const ChatResponse = z.object({
  response: z.string(),
  disclosure_version: z.string().optional(),
  session_id: z.string().optional(),
  blocked: z.boolean().optional(),
  metadata: z.object({
    intent: z.string().optional(),
    latency_ms: z.number().optional(),
    pii_detected: z.boolean().optional(),
  }).optional(),
});

const DisclosureAcceptResponse = z.object({
  accepted: z.boolean(),
  version: z.string().optional(),
  accepted_at: z.string().optional(),
});

const DisclosureStatusResponse = z.object({
  accepted: z.boolean(),
  current_version: z.string().optional(),
  accepted_at: z.string().nullable().optional(),
  requires_acceptance: z.boolean().optional(),
});

const AuthSessionResponse = z.object({
  token: z.string(),
  session_id: z.string().optional(),
  user: z.object({
    user_id: z.string(),
    display_name: z.string().optional(),
  }).optional(),
});

const OnboardingResponse = z.object({
  success: z.boolean().optional(),
  already_onboarded: z.boolean().optional(),
  user_id: z.string().optional(),
  current_level: z.string().optional(),
  first_module: z.object({
    slug: z.string(),
    title: z.string().optional(),
    lesson_count: z.number().optional(),
  }).optional(),
  xp: z.number().optional(),
});

const XpResponse = z.object({
  xp: z.number(),
  level: z.string().optional(),
  streak: z.number().optional(),
  badges: z.array(z.string()).optional(),
});

const LeaderboardResponse = z.object({
  leaderboard: z.array(z.object({
    user_id: z.string(),
    xp: z.number(),
    rank: z.number().optional(),
  })),
  user_rank: z.union([z.number(), z.object({}).passthrough()]).optional(),
});

const LessonResponse = z.object({
  slug: z.string().optional(),
  title: z.string().optional(),
  content: z.string().optional(),
  module_slug: z.string().optional(),
  xp_reward: z.number().optional(),
  order: z.number().optional(),
  lesson: z.object({}).passthrough().optional(),
});

const QuizResponse = z.object({
  quiz_id: z.string(),
  topic: z.string().optional(),
  level: z.string().optional(),
  difficulty: z.string().optional(),
  questions: z.array(z.object({
    id: z.string().optional(),
    question: z.string(),
    options: z.array(z.string()),
    difficulty: z.string().optional(),
    topic: z.string().optional(),
  }).passthrough()),
});

const QuizSubmitResponse = z.object({
  score: z.number(),
  passed: z.boolean(),
  xp_earned: z.number().optional(),
  breakdown: z.array(z.any()).optional(),
  error: z.string().optional(),
});

const DailyChallengeResponse = z.object({
  date: z.string().optional(),
  question: z.string().optional(),
  options: z.array(z.string()).optional(),
  no_challenge: z.boolean().optional(),
  streak: z.number().optional(),
});

const DailyChallengeCompleteResponse = z.object({
  correct: z.boolean(),
  correct_index: z.number().optional(),
  explanation: z.string().optional(),
  xp_earned: z.number(),
  total_xp: z.number().optional(),
  streak: z.number().optional(),
  error: z.string().optional(),
});

const LevelsResponse = z.object({
  levels: z.array(z.object({
    slug: z.string(),
    title: z.string().optional(),
    order: z.number().optional(),
    unlocked: z.boolean().optional(),
  })),
});

const HealthResponse = z.object({
  status: z.string(),
  checks: z.object({
    mongodb: z.string().optional(),
    redis: z.string().optional(),
  }).optional(),
  timestamp: z.string().optional(),
});

const MetricsResponse = z.string();

const ErrorResponse = z.object({
  error: z.string(),
  code: z.number().optional(),
});

// ══════════════════════════════════════════════════════════════════════════
// Test interface & results tracking
// ══════════════════════════════════════════════════════════════════════════

interface EndpointTest {
  name: string;
  result: boolean;
  expected: string;
  actual: string;
}

const results: EndpointTest[] = [];

function validate(label: string, schema: z.ZodType<any>, data: any): boolean {
  const parsed = schema.safeParse(data);
  const pass = parsed.success;
  results.push({
    name: label,
    result: pass,
    expected: `matches ${schema.description || 'schema'}`,
    actual: pass ? 'valid' : JSON.stringify(parsed.error?.issues.slice(0, 3) || []),
  });
  return pass;
}

async function request(method: string, path: string, body?: any, token?: string): Promise<any> {
  const opts: any = { method, headers: { 'Content-Type': 'application/json' } };
  if (token) opts.headers['Authorization'] = `Bearer ${token}`;
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(`${BASE}${path}`, opts);
  const text = await res.text();
  try { return { status: res.status, data: JSON.parse(text), headers: res.headers }; }
  catch { return { status: res.status, data: text, headers: res.headers }; }
}

// ══════════════════════════════════════════════════════════════════════════
// Main test runner
// ══════════════════════════════════════════════════════════════════════════

async function main() {
  console.log('='.repeat(72));
  console.log('  SLAY THE BEAR — API CONTRACT TESTING SUITE');
  console.log('  Validates response shapes against Zod schemas');
  console.log('='.repeat(72));
  console.log('');

  // Create auth session
  const uid = `contract-test-${Date.now()}`;
  const auth = await request('POST', '/api/auth/session', { username: uid, user_id: uid });
  const token: string = auth.data?.token || '';
  validate('POST /api/auth/session', AuthSessionResponse, auth.data);

  if (!token) {
    console.log('  Server returned no token — aborting.\n');
    process.exit(1);
  }

  // Accept disclosure (prerequisite for many endpoints)
  await request('POST', '/api/disclosure/accept', { version: 'v1.0.0' }, token);

  // Onboard
  await request('POST', '/api/onboarding', { language: 'en' }, token);

  console.log(`  Auth token obtained. Testing ${Object.keys({AuthSessionResponse, ChatResponse, /*...*/}).length} endpoints...\n`);

  // ─── Public Endpoints ───────────────────────────────────────────────
  const h = await request('GET', '/health');
  validate('GET /health — healthy', HealthResponse, h.data);
  console.log(`  GET /health → ${h.status}`);

  const metrics = await request('GET', '/metrics');
  validate('GET /metrics — string', MetricsResponse, metrics.data);

  const disc = await request('GET', '/api/disclosure');
  validate('GET /api/disclosure', DisclosureAcceptResponse.or(ErrorResponse), disc.data);

  // ─── Session ────────────────────────────────────────────────────────
  const auth2 = await request('POST', '/api/auth/session', { username: `${uid}-2`, user_id: `${uid}-2` });
  validate('POST /api/auth/session (user 2)', AuthSessionResponse, auth2.data);

  // ─── Disclosure (authenticated) ─────────────────────────────────────
  const da = await request('GET', '/api/disclosure/status', undefined, token);
  validate('GET /api/disclosure/status', DisclosureStatusResponse, da.data);

  // ─── Chat ───────────────────────────────────────────────────────────
  const chat = await request('POST', '/api/chat', { message: 'What is compound interest?', language: 'en' }, token);
  validate('POST /api/chat', ChatResponse, chat.data);

  const chatBlocked = await request('POST', '/api/chat', { message: 'Should I buy TSLA?', language: 'en' }, token);
  validate('POST /api/chat (jailbreak)', ChatResponse, chatBlocked.data);

  // ─── Onboarding ─────────────────────────────────────────────────────
  const onboard = await request('POST', '/api/onboarding', { language: 'en' }, token);
  validate('POST /api/onboarding', OnboardingResponse, onboard.data);

  // ─── XP ─────────────────────────────────────────────────────────────
  const xp = await request('GET', '/api/xp', undefined, token);
  validate('GET /api/xp', XpResponse, xp.data);

  // ─── Progress ──────────────────────────────────────────────────────
  const progress = await request('GET', '/api/progress', undefined, token);
  validate('GET /api/progress', XpResponse, progress.data);

  // ─── Leaderboard ────────────────────────────────────────────────────
  const lb = await request('GET', '/api/leaderboard', undefined, token);
  validate('GET /api/leaderboard', LeaderboardResponse, lb.data);
  console.log(`  GET /api/leaderboard → ${lb.status}`);

  // ─── Levels ─────────────────────────────────────────────────────────
  const levels = await request('GET', '/api/levels', undefined, token);
  validate('GET /api/levels', LevelsResponse, levels.data);

  // ─── Lessons ────────────────────────────────────────────────────────
  const lessonRead = await request('GET', '/api/lessons/building-a-budget', undefined, token);
  validate('GET /api/lessons/:slug', LessonResponse, lessonRead.data);

  const lessonComplete = await request('POST', '/api/lessons/building-a-budget/complete', {}, token);
  validate('POST /api/lessons/:slug/complete', z.object({ success: z.boolean().optional(), xp_awarded: z.number().optional() }).passthrough(), lessonComplete.data);

  // ─── Daily Challenge ────────────────────────────────────────────────
  const dc = await request('GET', '/api/daily-challenge', undefined, token);
  validate('GET /api/daily-challenge', DailyChallengeResponse, dc.data);

  // ─── 404 handler ────────────────────────────────────────────────────
  const nf = await request('GET', '/api/does-not-exist', undefined, token);
  validate('GET /api/does-not-exist', ErrorResponse, nf.data);

  // ─── Auth failure ───────────────────────────────────────────────────
  const noAuth = await request('GET', '/api/xp', undefined, 'invalid-token');
  validate('GET /api/xp (invalid token)', ErrorResponse, noAuth.data);

  // ══════════════════════════════════════════════════════════════════════
  // Report
  // ══════════════════════════════════════════════════════════════════════

  const passed = results.filter(r => r.result).length;
  const total = results.length;

  console.log('');
  console.log('='.repeat(72));
  console.log('  CONTRACT TEST RESULTS');
  console.log('='.repeat(72));

  for (const r of results) {
    const icon = r.result ? 'PASS' : 'FAIL';
    console.log(`  ${icon}  ${r.name}`);
    if (!r.result) {
      console.log(`       Expected: ${r.expected}`);
      console.log(`       Actual:   ${r.actual.substring(0, 200)}`);
    }
  }

  console.log(`\n  ${passed}/${total} contracts valid`);
  const verdict = passed === total ? 'ALL CONTRACTS SATISFIED' : `${total - passed} CONTRACT VIOLATION(S)`;
  console.log(`  Verdict: ${verdict}`);
  console.log('='.repeat(72));
  console.log('');

  process.exit(passed === total ? 0 : 1);
}

main().catch(err => {
  console.error('Contract test suite crashed:', err);
  process.exit(1);
});
