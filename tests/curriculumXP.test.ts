import mongoose from 'mongoose';
import { checkInputGuardrails } from '../src/config/guardrails';
import { redis } from '../src/config/redis';
import { XPService } from '../src/services/xpService';

if (!process.env.AUDIT_LOG_ENCRYPTION_KEY) {
  process.env.AUDIT_LOG_ENCRYPTION_KEY = 'a'.repeat(64);
}

const originalFetch = global.fetch;
global.fetch = function (url: any, options: any = {}) {
  options.headers = options.headers || {};
  if (options.headers instanceof Headers) {
    options.headers.set('x-bypass-rate-limit', 'true');
  } else if (Array.isArray(options.headers)) {
    options.headers.push(['x-bypass-rate-limit', 'true']);
  } else {
    options.headers['x-bypass-rate-limit'] = 'true';
  }
  return originalFetch(url, options);
} as any;

describe('Curriculum XP & Leaderboard Ranking Integration', () => {
  jest.setTimeout(25000);

  const BASE = 'http://127.0.0.1:4000';
  let token1: string;
  let userId1: string;
  let token2: string;
  let userId2: string;

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/slaythebear');
    userId1 = `test-curriculum-xp-user-1-${Date.now()}`;
    const resp1 = await fetch(`${BASE}/api/auth/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userId1 }),
    });
    const data1 = await resp1.json() as any;
    token1 = data1.token;

    userId2 = `test-curriculum-xp-user-2-${Date.now()}`;
    const resp2 = await fetch(`${BASE}/api/auth/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userId2 }),
    });
    const data2 = await resp2.json() as any;
    token2 = data2.token;

    await fetch(`${BASE}/api/disclosure/accept`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token1}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: 'v1.0.0' }),
    });
    await fetch(`${BASE}/api/disclosure/accept`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token2}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: 'v1.0.0' }),
    });

    await fetch(`${BASE}/api/onboarding`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token1}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'en' }),
    });
    await fetch(`${BASE}/api/onboarding`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token2}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'en' }),
    });
  });

  it('1. Verify fresh user starts with 0 XP and locked higher levels', async () => {
    const resp = await fetch(`${BASE}/api/levels`, {
      headers: { 'Authorization': `Bearer ${token1}` },
    });
    const data = await resp.json() as any;
    expect(resp.status).toBe(200);
    expect(data.levels).toBeDefined();

    const beginner = data.levels.find((l: any) => l.slug === 'beginner');
    const intermediate = data.levels.find((l: any) => l.slug === 'intermediate');

    expect(beginner.unlocked).toBe(true);
    expect(intermediate.unlocked).toBe(false);

    const xpResp = await fetch(`${BASE}/api/xp`, {
      headers: { 'Authorization': `Bearer ${token1}` },
    });
    const xpData = await xpResp.json() as any;
    expect(xpData.xp).toBe(0);
    expect(xpData.current_level).toBe('Beginner');
  });

  it('2. Complete lessons and verify idempotent XP accrual', async () => {
    const complete1 = await fetch(`${BASE}/api/lessons/building-a-budget/complete`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token1}` },
    });
    const data1 = await complete1.json() as any;
    expect(complete1.status).toBe(200);
    expect(data1.success).toBe(true);
    expect(data1.xp_awarded).toBe(50);
    expect(data1.current_xp).toBe(50);

    const complete2 = await fetch(`${BASE}/api/lessons/building-a-budget/complete`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token1}` },
    });
    const data2 = await complete2.json() as any;
    expect(data2.xp_awarded).toBe(0);
    expect(data2.current_xp).toBe(50);

    const lessonsToComplete = ['emergency-funds', 'saving-strategies', 'financial-habits'];
    let accumulatedXp = 50;

    for (const slug of lessonsToComplete) {
      const resp = await fetch(`${BASE}/api/lessons/${slug}/complete`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token1}` },
      });
      const data = await resp.json() as any;
      expect(data.success).toBe(true);
      accumulatedXp += data.xp_awarded;
    }

    const xpResp = await fetch(`${BASE}/api/xp`, {
      headers: { 'Authorization': `Bearer ${token1}` },
    });
    const xpData = await xpResp.json() as any;
    expect(xpData.xp).toBe(accumulatedXp);
  });

  it('3. Submit failed and perfect quizzes, checking XP rules', async () => {
    const quizLayoutResp = await fetch(`${BASE}/api/quizzes/beginner-module-1-quiz`, {
      headers: { 'Authorization': `Bearer ${token1}` },
    });
    const quizLayout = await quizLayoutResp.json() as any;
    expect(quizLayoutResp.status).toBe(200);
    expect(quizLayout.questions[0].correct_index).toBeUndefined();

    const failedAnswers = quizLayout.questions.map((q: any) => ({
      question_id: q.id,
      selected_index: 0,
    }));
    const failResp = await fetch(`${BASE}/api/quizzes/beginner-module-1-quiz/submit`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token1}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers: failedAnswers }),
    });
    const failData = await failResp.json() as any;
    expect(failResp.status).toBe(200);
    expect(failData.passed).toBe(false);
    expect(failData.xp_earned).toBe(0);

    const correctIndices = [1, 2, 1, 2, 1, 1, 1, 1, 1, 1];
    const perfectAnswers = quizLayout.questions.map((q: any, idx: number) => ({
      question_id: q.id,
      selected_index: correctIndices[idx],
    }));

    const perfectResp = await fetch(`${BASE}/api/quizzes/beginner-module-1-quiz/submit`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token1}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers: perfectAnswers }),
    });
    const perfectData = await perfectResp.json() as any;
    expect(perfectResp.status).toBe(200);
    expect(perfectData.passed).toBe(true);
    expect(perfectData.score).toBe(100);
    expect(perfectData.xp_earned).toBe(150);
  });

  it('4. Verify promotion, progression and levels unlocked', async () => {
    const resp = await fetch(`${BASE}/api/levels`, {
      headers: { 'Authorization': `Bearer ${token1}` },
    });
    const data = await resp.json() as any;
    const intermediate = data.levels.find((l: any) => l.slug === 'intermediate');
    expect(intermediate.unlocked).toBe(true);
  });

  it('5. Verify leaderboards and relative ranking percentile', async () => {
    // Award both users high XP to guarantee they appear in the top 150 leaderboard
    await XPService.awardXP(userId2, 5000, 'Test setup 2');
    await XPService.awardXP(userId1, 10000, 'Test setup 1');

    await redis.del('stb:leaderboard:150');

    const leaderboardResp = await fetch(`${BASE}/api/leaderboard?limit=150`, {
      headers: { 'Authorization': `Bearer ${token1}` },
    });
    const data = await leaderboardResp.json() as any;

    expect(leaderboardResp.status).toBe(200);
    expect(data.leaderboard.length).toBeGreaterThanOrEqual(2);

    const rank1 = data.leaderboard.find((u: any) => u.user_id === userId1);
    const rank2 = data.leaderboard.find((u: any) => u.user_id === userId2);

    expect(rank1).toBeDefined();
    expect(rank2).toBeDefined();
    expect(rank1.xp).toBeGreaterThan(rank2.xp);
    expect(rank1.rank).toBeLessThan(rank2.rank);
    expect(data.user_rank.rank).toBeLessThanOrEqual(rank1.rank);
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await redis.quit();
  });
});
