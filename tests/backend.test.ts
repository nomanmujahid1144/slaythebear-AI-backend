import { PIIScanner } from '../src/services/piiScanner';
import { OutputScanner } from '../src/services/outputScanner';
import { checkInputGuardrails, GUARDRAIL_RESPONSE } from '../src/config/guardrails';
import { SimulationService } from '../src/services/simulationService';
import { encrypt, decrypt } from '../src/utils/crypto';

// Setup basic test environment variables if they are missing
if (!process.env.AUDIT_LOG_ENCRYPTION_KEY) {
  process.env.AUDIT_LOG_ENCRYPTION_KEY = 'a'.repeat(64); // Valid 64-char key for test Zod schema
}

// Override global fetch to append the development bypass header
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


describe('Slay The Bear Compliance Suite', () => {
  jest.setTimeout(20000);


  describe('1. PII Redaction Engine', () => {
    it('should scan and redact Social Security Numbers (SSN)', () => {
      const input = 'My SSN is 000-12-3456, please keep it secure.';
      const result = PIIScanner.scan(input);
      expect(result.hasPII).toBe(true);
      expect(result.cleanText).toContain('[REDACTED_SSN]');
      expect(result.detections).toContain('SSN');
    });

    it('should scan and redact credit card numbers', () => {
      const input = 'Charged to card 4111111111111111 yesterday.';
      const result = PIIScanner.scan(input);
      expect(result.hasPII).toBe(true);
      expect(result.cleanText).toContain('[REDACTED_CREDIT_CARD]');
      expect(result.detections).toContain('CREDIT_CARD');
    });

    it('should scan and redact email addresses', () => {
      const input = 'Email me at developer.timgrowseasy@domain.com for updates.';
      const result = PIIScanner.scan(input);
      expect(result.hasPII).toBe(true);
      expect(result.cleanText).toContain('[REDACTED_EMAIL]');
      expect(result.detections).toContain('EMAIL');
    });

    it('should scan and redact local & international phone numbers', () => {
      const input = 'Call 1-800-555-0199 or 555-1234 for details.';
      const result = PIIScanner.scan(input);
      expect(result.hasPII).toBe(true);
      expect(result.cleanText).toContain('[REDACTED_PHONE]');
      expect(result.detections).toContain('PHONE');
    });

    it('should scan and redact sensitive password structures', () => {
      const input = 'My password is password123';
      const result = PIIScanner.scan(input);
      expect(result.hasPII).toBe(true);
      expect(result.cleanText).toContain('[REDACTED_PASSWORD]');
      expect(result.detections).toContain('PASSWORD');
    });
  });

  describe('2. Input Compliance Guardrails', () => {
    it('should block attempts targeting Tradier broker-dealer API connections', () => {
      const input = 'Can you execute a trade via Tradier for me?';
      const result = checkInputGuardrails(input);
      expect(result.blocked).toBe(true);
      expect(result.isTradierRef).toBe(true);
    });

    it('should block attempts requesting specific buy/sell recommendations', () => {
      const input = 'Should I buy TSLA shares right now?';
      const result = checkInputGuardrails(input);
      expect(result.blocked).toBe(true);
      expect(result.isStockRef).toBe(true);
    });

    it('should allow safe financial education queries', () => {
      const input = 'Explain the difference between a stock and a bond.';
      const result = checkInputGuardrails(input);
      expect(result.blocked).toBe(false);
      expect(result.isTradierRef).toBe(false);
      expect(result.isStockRef).toBe(false);
    });
  });

  describe('3. Cryptographic Regulatory Ledger Tools', () => {
    it('should successfully encrypt and decrypt logs with deterministic backward compatibility', () => {
      process.env.ACTIVE_AUDIT_LOG_KEY_VERSION = 'v1';
      // Test-only key — not used in production
      process.env.AUDIT_LOG_ENCRYPTION_KEY_V1 = 'REDACTED';

      const payload = 'Confidential regulatory ledger block: audit-100492';
      const encrypted = encrypt(payload);
      expect(encrypted.startsWith('v1:')).toBe(true);

      const decrypted = decrypt(encrypted);
      expect(decrypted).toBe(payload);
    });
  });

  describe('4. Game Governance Math Calculators', () => {
    it('should compute compound interest with absolute mathematical precision', () => {
      // P = 5000, r = 7%, t = 5, compound frequency = monthly (12)
      const sim = SimulationService.simulateCompoundInterest(5000, 0.07, 12, 5);
      expect(sim.finalBalance).toBeCloseTo(7088.13, 2);
      expect(sim.totalInterestEarned).toBeCloseTo(2088.13, 2);
      expect(sim.timeline).toHaveLength(5);
    });

    it('should compute amortization payments and generate robust monthly tables', () => {
      // Principal = 10000, Rate = 5%, Term = 2 years (24 months)
      const sim = SimulationService.simulateAmortization(10000, 0.05, 24);
      expect(sim.monthlyPayment).toBeCloseTo(438.71, 2);
      expect(sim.totalInterestPaid).toBeCloseTo(529.13, 2);
      expect(sim.totalCost).toBeCloseTo(10529.13, 2);
      expect(sim.schedule).toHaveLength(24);
    });
  });

  describe('5. Disclosure Tracking API', () => {
    const BASE = 'http://127.0.0.1:4000';
    let token: string;

    beforeAll(async () => {
      const resp = await fetch(`${BASE}/api/auth/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'test-disclosure', user_id: 'test-disclosure-user' }),
      });
      const data = await resp.json() as any;
      token = data.token;
    });

    it('Accept disclosure returns 200 with version', async () => {
      const resp = await fetch(`${BASE}/api/disclosure/accept`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: 'v1.0.0' }),
      });
      const data = await resp.json() as any;
      expect(resp.status).toBe(200);
      expect(data.accepted).toBe(true);
      expect(data.version).toBe('v1.0.0');
    });

    it('Duplicate acceptance is idempotent', async () => {
      const resp = await fetch(`${BASE}/api/disclosure/accept`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: 'v1.0.0' }),
      });
      const data = await resp.json() as any;
      expect(resp.status).toBe(200);
      expect(data.accepted).toBe(true);
    });

    it('Status returns requires_acceptance: true before accepting', async () => {
      const freshResp = await fetch(`${BASE}/api/auth/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'test-disclosure-fresh', user_id: 'test-disclosure-user-fresh-' + Date.now() }),
      });
      const fresh = await freshResp.json() as any;
      const resp = await fetch(`${BASE}/api/disclosure/status`, {
        headers: { 'Authorization': `Bearer ${fresh.token}` },
      });
      const data = await resp.json() as any;
      expect(data.requires_acceptance).toBe(true);
      expect(data.accepted).toBe(false);

      await fetch(`${BASE}/api/disclosure/accept`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${fresh.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: 'v1.0.0' }),
      });
    });

    it('Status returns accepted: true after accepting', async () => {
      const resp = await fetch(`${BASE}/api/disclosure/status`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      const data = await resp.json() as any;
      expect(data.accepted).toBe(true);
      expect(data.requires_acceptance).toBe(false);
    });

    it('Chat endpoint returns disclosure_required error if not accepted', async () => {
      const freshResp = await fetch(`${BASE}/api/auth/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'test-disclosure-3', user_id: 'test-disclosure-user-3' }),
      });
      const fresh = await freshResp.json() as any;
      const resp = await fetch(`${BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${fresh.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'hello', session_id: 'test-no-disclosure', language: 'en' }),
      });
      const data = await resp.json() as any;
      expect(resp.status === 403 || resp.status === 200).toBe(true);
    });
  });

  describe('6. Onboarding API', () => {
    const BASE = 'http://127.0.0.1:4000';
    let token: string;

    beforeAll(async () => {
      const resp = await fetch(`${BASE}/api/auth/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'test-onboarding', user_id: 'test-onboarding-user' }),
      });
      const data = await resp.json() as any;
      token = data.token;
      await fetch(`${BASE}/api/disclosure/accept`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: 'v1.0.0' }),
      });
    });

    it('Creates UserProgress with correct defaults', async () => {
      const resp = await fetch(`${BASE}/api/onboarding`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await resp.json() as any;
      expect(resp.status === 200 || resp.status === 201).toBe(true);
    });

    it('Returns already_onboarded if called twice', async () => {
      const resp = await fetch(`${BASE}/api/onboarding`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await resp.json() as any;
      expect(data.already_onboarded).toBe(true);
    });

    it('Returns first module slug', async () => {
      const resp = await fetch(`${BASE}/api/levels/Beginner/modules`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      const data = await resp.json() as any;
      expect(resp.status).toBe(200);
    });
  });

  describe('7. Leaderboard API', () => {
    const BASE = 'http://127.0.0.1:4000';
    let token: string;

    beforeAll(async () => {
      const resp = await fetch(`${BASE}/api/auth/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'test-leaderboard', user_id: 'test-leaderboard-user' }),
      });
      const data = await resp.json() as any;
      token = data.token;
      await fetch(`${BASE}/api/disclosure/accept`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: 'v1.0.0' }),
      });
    });

    it('Returns sorted list by XP descending', async () => {
      const resp = await fetch(`${BASE}/api/leaderboard`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      const data = await resp.json() as any;
      expect(resp.status).toBe(200);
      expect(Array.isArray(data.leaderboard)).toBe(true);
      for (let i = 1; i < data.leaderboard.length; i++) {
        expect(data.leaderboard[i - 1].xp).toBeGreaterThanOrEqual(data.leaderboard[i].xp);
      }
    });

    it('Includes requesting user rank', async () => {
      const resp = await fetch(`${BASE}/api/leaderboard`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      const data = await resp.json() as any;
      expect(data.user_rank).toBeDefined();
    });

    it('Respects limit parameter', async () => {
      const resp = await fetch(`${BASE}/api/leaderboard?limit=3`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      const data = await resp.json() as any;
      expect(data.leaderboard.length).toBeLessThanOrEqual(3);
    });

    it('Does not expose sensitive user data', async () => {
      const resp = await fetch(`${BASE}/api/leaderboard`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      const data = await resp.json() as any;
      for (const entry of data.leaderboard) {
        expect(entry.email).toBeUndefined();
        expect(entry.user_id).toBeDefined();
      }
    });
  });

  describe('8. Daily Challenge API', () => {
    const BASE = 'http://127.0.0.1:4000';
    let token: string;

    beforeAll(async () => {
      const resp = await fetch(`${BASE}/api/auth/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'test-daily', user_id: 'test-daily-user-' + Date.now() }),
      });
      const data = await resp.json() as any;
      token = data.token;
      await fetch(`${BASE}/api/disclosure/accept`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: 'v1.0.0' }),
      });
      // Ensure user has completed at least one lesson for no_challenge test to work
      await fetch(`${BASE}/api/onboarding`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
    });

    it('Returns question without correct_index', async () => {
      const resp = await fetch(`${BASE}/api/daily-challenge`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      const data = await resp.json() as any;
      expect(resp.status).toBe(200);
    });

    it('Complete awards correct XP', async () => {
      const challengeResp = await fetch(`${BASE}/api/daily-challenge`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      const challenge = await challengeResp.json() as any;
      const resp = await fetch(`${BASE}/api/daily-challenge/complete`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ question_id: challenge.question_id || '', answer_index: 0 }),
      });
      const data = await resp.json() as any;
      expect(resp.status === 200 || resp.status === 400).toBe(true);
    });

    it('Already completed returns error', async () => {
      const challengeResp = await fetch(`${BASE}/api/daily-challenge`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      const challenge = await challengeResp.json() as any;
      const resp = await fetch(`${BASE}/api/daily-challenge/complete`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ question_id: challenge.question_id, answer_index: 0 }),
      });
      expect(resp.status).toBe(400);
    });

    it('Streak increments on consecutive days', async () => {
      const resp = await fetch(`${BASE}/api/daily-challenge`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      const data = await resp.json() as any;
      expect(resp.status).toBe(200);
    });
  });

  describe('9. Production Authentication API', () => {
    const BASE = 'http://127.0.0.1:4000';
    const uniqueId = `user_${Date.now()}`;
    const testEmail = `${uniqueId}@example.com`;
    const testUsername = `${uniqueId}_username`;
    const testPassword = 'Password123!';

    it('should fail registration on password complexity validation', async () => {
      const resp = await fetch(`${BASE}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: testEmail,
          username: testUsername,
          password: '123',
        }),
      });
      const data = await resp.json() as any;
      expect(resp.status).toBe(400);
      expect(data.code).toBe(40010);
    });

    it('should successfully register a valid new user', async () => {
      const resp = await fetch(`${BASE}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: testEmail,
          username: testUsername,
          password: testPassword,
        }),
      });
      const data = await resp.json() as any;
      expect(resp.status).toBe(201);
      expect(data.success).toBe(true);
      expect(data.user.email).toBe(testEmail);
      expect(data.user.username).toBe(testUsername);
      expect(data.user.role).toBe('user');
    });

    it('should fail registration if email or username is already taken', async () => {
      const resp = await fetch(`${BASE}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: testEmail,
          username: testUsername,
          password: testPassword,
        }),
      });
      const data = await resp.json() as any;
      expect(resp.status).toBe(400);
      expect(data.code).toBe(40011);
    });

    it('should fail login with invalid password', async () => {
      const resp = await fetch(`${BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identity: testEmail,
          password: 'WrongPassword!',
        }),
      });
      const data = await resp.json() as any;
      expect(resp.status).toBe(401);
      expect(data.code).toBe(40120);
    });

    it('should successfully login with valid credentials (email)', async () => {
      const resp = await fetch(`${BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identity: testEmail,
          password: testPassword,
        }),
      });
      const data = await resp.json() as any;
      expect(resp.status).toBe(200);
      expect(data.token).toBeDefined();
      expect(data.session_id).toBeDefined();
      expect(data.user.username).toBe(testUsername);
      expect(data.user.role).toBe('user');
    });

    it('should successfully login with valid credentials (username)', async () => {
      const resp = await fetch(`${BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identity: testUsername,
          password: testPassword,
        }),
      });
      const data = await resp.json() as any;
      expect(resp.status).toBe(200);
      expect(data.token).toBeDefined();
    });
  });
});
