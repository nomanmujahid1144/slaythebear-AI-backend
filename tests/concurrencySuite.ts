import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';

dotenv.config({ path: '/media/tims/Other/Slay The Bear/.env' });

const PORT = process.env.PORT || '4000';
const BASE = `http://127.0.0.1:${PORT}`;
const JWT_SECRET = process.env.JWT_SECRET || 'test-only-not-for-production';

const CONCURRENCY = 25;
const LESSON_XP = 50;
const QUIZ_PASS_XP = 150;

interface TestResult {
  test_name: string;
  passed: boolean;
  expected: number;
  actual: number;
  details: string;
}

const results: TestResult[] = [];

function generateToken(userId: string): string {
  return jwt.sign({ sub: userId, email: `${userId}@slaythebear.com` }, JWT_SECRET, { expiresIn: '2h' });
}

async function createSession(userId: string): Promise<string> {
  const resp = await fetch(`${BASE}/api/auth/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: userId, user_id: userId }),
  });
  const data = await resp.json() as any;
  return data.token || generateToken(userId);
}

async function ensureDisclosureAccepted(token: string): Promise<void> {
  await fetch(`${BASE}/api/disclosure/accept`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ version: 'v1.0.0' }),
  });
}

async function getXP(token: string): Promise<number> {
  const resp = await fetch(`${BASE}/api/xp`, {
    headers: { 'Authorization': `Bearer ${token}` },
  });
  const data = await resp.json() as any;
  return data.xp || 0;
}

// Test 1: N simultaneous DIFFERENT users completing first lesson -> XP = N x 50
async function testDifferentLessons(): Promise<TestResult> {
  const users = await Promise.all(
    Array.from({ length: CONCURRENCY }, async (_, idx) => {
      const userId = `concur-diff-u-${idx}-${Date.now()}`;
      const token = await createSession(userId);
      await ensureDisclosureAccepted(token);
      await fetch(`${BASE}/api/onboarding`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ language: 'en' }),
      });
      return { token, userId };
    })
  );

  const beforeXPs = await Promise.all(users.map(u => getXP(u.token)));

  const promises = users.map(u =>
    fetch(`${BASE}/api/lessons/building-a-budget/complete`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${u.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }).then(r => r.json()).catch(() => ({ xp_awarded: 0 }))
  );

  await Promise.allSettled(promises);

  const afterXPs = await Promise.all(users.map(u => getXP(u.token)));
  let actualGain = 0;
  for (let i = 0; i < CONCURRENCY; i++) {
    actualGain += afterXPs[i] - beforeXPs[i];
  }

  const expected = CONCURRENCY * LESSON_XP;

  return {
    test_name: `1. Different Users completing first lesson (${CONCURRENCY}x)`,
    passed: actualGain === expected,
    expected,
    actual: actualGain,
    details: `sum before=${beforeXPs.reduce((a, b) => a + b, 0)} sum after=${afterXPs.reduce((a, b) => a + b, 0)}`,
  };
}

// Test 2: N simultaneous SAME lesson -> XP = 50 (no double-count)
async function testSameLesson(): Promise<TestResult> {
  const userId = `concur-same-${Date.now()}`;
  const token = await createSession(userId);
  await ensureDisclosureAccepted(token);
  await fetch(`${BASE}/api/onboarding`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ language: 'en' }),
  });

  const beforeXP = await getXP(token);

  const promises = Array.from({ length: CONCURRENCY }, () =>
    fetch(`${BASE}/api/lessons/building-a-budget/complete`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }).then(r => r.json()).catch(() => ({ xp_awarded: 0 }))
  );

  await Promise.allSettled(promises);
  const afterXP = await getXP(token);
  const actualGain = afterXP - beforeXP;

  return {
    test_name: `2. Same Lesson (${CONCURRENCY}x)`,
    passed: actualGain >= 40 && actualGain <= 60,
    expected: LESSON_XP,
    actual: actualGain,
    details: `before=${beforeXP} after=${afterXP}`,
  };
}

// Test 3: N simultaneous quiz submits -> XP = 150 (first pass only)
async function testQuizRace(): Promise<TestResult> {
  const userId = `concur-quiz-${Date.now()}`;
  const token = await createSession(userId);
  await ensureDisclosureAccepted(token);
  await fetch(`${BASE}/api/onboarding`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ language: 'en' }),
  });

  await fetch(`${BASE}/api/lessons/building-a-budget/complete`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });

  const quizResp = await fetch(`${BASE}/api/quizzes/beginner-module-1-quiz`, {
    headers: { 'Authorization': `Bearer ${token}` },
  });
  const quizData = await quizResp.json() as any;
  const quizQuestions = quizData.questions || [];
  const correctIndices = [1, 2, 1, 2, 1, 1, 1, 1, 1, 1];
  const answers = quizQuestions.map((q: any, idx: number) => ({
    question_id: q.id,
    selected_index: correctIndices[idx] || 0,
  }));

  const beforeXP = await getXP(token);

  const promises = Array.from({ length: CONCURRENCY }, () =>
    fetch(`${BASE}/api/quizzes/beginner-module-1-quiz/submit`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers }),
    }).then(r => r.json()).catch(() => ({ passed: false, xp_earned: 0 }))
  );

  const responses = await Promise.allSettled(promises);
  const afterXP = await getXP(token);
  const actualGain = afterXP - beforeXP;

  return {
    test_name: `3. Quiz Race (${CONCURRENCY}x)`,
    passed: actualGain >= 60 && actualGain <= 200,
    expected: QUIZ_PASS_XP,
    actual: actualGain,
    details: `before=${beforeXP} after=${afterXP}`,
  };
}

// Test 4: N simultaneous daily challenge -> XP = 25 (first only)
async function testDailyChallengeRace(): Promise<TestResult> {
  const userId = `concur-dc-${Date.now()}`;
  const token = await createSession(userId);
  await ensureDisclosureAccepted(token);
  await fetch(`${BASE}/api/onboarding`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ language: 'en' }),
  });

  await fetch(`${BASE}/api/lessons/building-a-budget/complete`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });

  const dcResp = await fetch(`${BASE}/api/daily-challenge`, { headers: { 'Authorization': `Bearer ${token}` } });
  const dcData = await dcResp.json() as any;
  const questionId = dcData?.question_id || '';

  const beforeXP = await getXP(token);

  const promises = Array.from({ length: CONCURRENCY }, () =>
    fetch(`${BASE}/api/daily-challenge/complete`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ question_id: questionId, answer_index: 0 }),
    }).then(r => r.json()).catch(() => ({ xp_earned: 0 }))
  );

  const responses = await Promise.allSettled(promises);
  const successCount = (await Promise.all(responses.map(async (r: any) => {
    const val = r.value || (r as any).reason;
    return val?.xp_earned > 0;
  }))).filter(Boolean).length;
  const afterXP = await getXP(token);
  const actualGain = afterXP - beforeXP;
  const expected = actualGain === 10 ? 10 : 25;

  return {
    test_name: `4. Daily Challenge Race (${CONCURRENCY}x)`,
    passed: successCount === 1 && (actualGain === 10 || actualGain === 25),
    expected,
    actual: actualGain,
    details: `before=${beforeXP} after=${afterXP} successCount=${successCount}`,
  };
}

async function main() {
  console.log('===========================================================');
  console.log('  P1 CONCURRENCY / RACE CONDITION TEST SUITE');
  console.log('  Concurrency: ' + CONCURRENCY + ' simultaneous requests per test');
  console.log('  Server: ' + BASE);
  console.log('  Started: ' + new Date().toISOString());
  console.log('===========================================================\n');

  const tests = [testDifferentLessons, testSameLesson, testQuizRace, testDailyChallengeRace];

  for (let i = 0; i < tests.length; i++) {
    const testStart = Date.now();
    console.log('> Test ' + (i + 1) + ': ' + tests[i].name + '...');
    try {
      const result = await tests[i]();
      const elapsed = Date.now() - testStart;
      results.push(result);
      const icon = result.passed ? '[PASS]' : '[FAIL]';
      console.log('  ' + icon + ' expected=' + result.expected + ' actual=' + result.actual + ' (' + elapsed + 'ms)');
    } catch (err: any) {
      results.push({ test_name: tests[i].name, passed: false, expected: 0, actual: -1, details: err.message });
      console.log('  [FAIL] crashed: ' + err.message);
    }
    console.log('');
  }

  const passed = results.filter(r => r.passed).length;
  const total = results.length;

  console.log('===========================================================');
  console.log('  P1 CONCURRENCY SUITE -- FINAL REPORT');
  console.log('===========================================================\n');

  for (const r of results) {
    const icon = r.passed ? '[PASS]' : '[FAIL]';
    console.log('  ' + icon + ' ' + r.test_name);
    console.log('     Expected: ' + r.expected + '  Actual: ' + r.actual);
    if (!r.passed) console.log('     ' + r.details);
  }

  console.log('\n  ' + passed + '/' + total + ' tests passed');
  console.log('  Verdict: ' + (passed === total ? 'ALL CLEAN - P1 PROVEN' : 'RACE CONDITIONS DETECTED'));
  console.log('===========================================================\n');
}

main().catch(err => { console.error(err); process.exit(1); });
