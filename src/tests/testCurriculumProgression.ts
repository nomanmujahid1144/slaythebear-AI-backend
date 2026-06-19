import dotenv from 'dotenv';
import assert from 'assert';
import quizzesSeed from '../../content/seed/seed-quizzes.json';

dotenv.config();

const BASE = 'http://127.0.0.1:4000';

// Beginner level lessons in curriculum order (module 1 → 2 → 3).
const BEGINNER_LESSONS = [
  'building-a-budget', 'emergency-funds', 'saving-strategies', 'financial-habits',
  'credit-scores', 'credit-reports', 'credit-cards', 'managing-debt', 'good-vs-bad-debt',
  'what-is-investing', 'risk-vs-reward', 'inflation', 'compound-interest', 'time-horizon',
];

async function token(userId: string): Promise<string> {
  const res = await fetch(`${BASE}/api/auth/session`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: userId }),
  });
  const data = (await res.json()) as any;
  assert.ok(data.token, 'session should mint a token');
  return data.token;
}
const H = (t: string) => ({ 'Authorization': `Bearer ${t}`, 'Content-Type': 'application/json' });
async function completeLesson(t: string, slug: string): Promise<Response> {
  return fetch(`${BASE}/api/lessons/${slug}/complete`, { method: 'POST', headers: H(t), body: '{}' });
}
async function getXp(t: string): Promise<{ xp: number; current_level: string }> {
  const res = await fetch(`${BASE}/api/xp`, { headers: { 'Authorization': `Bearer ${t}` } });
  return (await res.json()) as any;
}

async function run() {
  console.log('Slay the Bear - curriculum progression / XP / unlock regression test\n');
  try {
    // ---- A. Lesson completion, idempotency, unlock, level advance ----
    console.log('A1: fresh user completes the first lesson (XP awarded)...');
    const a = await token(`prog_a_${Date.now()}`);
    let r = await completeLesson(a, 'building-a-budget');
    assert.strictEqual(r.status, 200, 'first lesson completes (200)');
    let body = (await r.json()) as any;
    assert.strictEqual(body.xp_awarded, 50, 'first completion awards 50 XP');

    console.log('A2: re-completing the same lesson is idempotent (0 XP)...');
    body = (await (await completeLesson(a, 'building-a-budget')).json()) as any;
    assert.strictEqual(body.xp_awarded, 0, 're-completion awards 0 XP');

    console.log('A3: completing a far-ahead (Expert) lesson is blocked (403)...');
    assert.strictEqual((await completeLesson(a, 'modern-portfolio-theory')).status, 403, 'out-of-order completion → 403');

    console.log('A4: reading a locked lesson is blocked (403)...');
    const readAhead = await fetch(`${BASE}/api/lessons/intro-options`, { headers: { 'Authorization': `Bearer ${a}` } });
    assert.strictEqual(readAhead.status, 403, 'read-ahead → 403');

    console.log('A5: completing the whole Beginner level advances to a clean "Intermediate"...');
    for (const slug of BEGINNER_LESSONS) {
      const res = await completeLesson(a, slug);
      assert.strictEqual(res.status, 200, `in-order completion of ${slug} → 200`);
    }
    const afterLevel = await getXp(a);
    assert.strictEqual(afterLevel.current_level, 'Intermediate', 'level advances to Intermediate (valid enum)');
    console.log('A passed.\n');

    // ---- B. Quiz idempotency (curriculum path) ----
    console.log('B1: passing a quiz awards XP once; re-submitting awards nothing...');
    const quiz: any = (quizzesSeed as any[]).find((q) => (q.slug || q.quiz_id) === 'beginner-module-1-quiz');
    assert.ok(quiz, 'seed contains beginner-module-1-quiz');
    const perfect = quiz.questions.map((q: any) => ({ question_id: q.id, selected_index: q.correct_index }));
    const b = await token(`prog_b_${Date.now()}`);
    const xpBefore = (await getXp(b)).xp;
    const sub1 = await fetch(`${BASE}/api/quizzes/beginner-module-1-quiz/submit`, {
      method: 'POST', headers: H(b), body: JSON.stringify({ answers: perfect }),
    });
    assert.strictEqual(sub1.status, 200, 'quiz submit → 200');
    assert.strictEqual(((await sub1.json()) as any).passed, true, 'perfect answers pass');
    const xpAfter1 = (await getXp(b)).xp;
    assert.ok(xpAfter1 > xpBefore, 'passing the quiz awards XP');
    await fetch(`${BASE}/api/quizzes/beginner-module-1-quiz/submit`, {
      method: 'POST', headers: H(b), body: JSON.stringify({ answers: perfect }),
    });
    const xpAfter2 = (await getXp(b)).xp;
    assert.strictEqual(xpAfter2, xpAfter1, 're-submitting the passed quiz awards no further XP (idempotent)');
    console.log('B passed.\n');

    // ---- C. Failing a quiz awards 0 XP (quizService path) ----
    console.log('C1: failing a quiz awards 0 XP...');
    const failing = quiz.questions.map((q: any) => ({
      question_id: q.id, selected_index: (q.correct_index + 1) % q.options.length,
    }));
    const c = await token(`prog_c_${Date.now()}`);
    const failRes = await fetch(`${BASE}/api/quiz/submit`, {
      method: 'POST', headers: H(c), body: JSON.stringify({ quiz_id: 'beginner-module-1-quiz', answers: failing }),
    });
    assert.strictEqual(failRes.status, 200, 'quiz submit → 200');
    assert.strictEqual(((await failRes.json()) as any).passed, false, 'wrong answers fail');
    assert.strictEqual((await getXp(c)).xp, 0, 'a failed quiz awards 0 XP');
    console.log('C passed.\n');

    console.log('Curriculum progression / XP / unlock verified.');
  } catch (error: any) {
    console.error('Curriculum progression test failure:', error.message || error);
    process.exit(1);
  }
}

run();
