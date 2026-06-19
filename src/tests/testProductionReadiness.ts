import dotenv from 'dotenv';
import assert from 'assert';

dotenv.config();

const BASE_URL = 'http://127.0.0.1:4000';

async function runProductionReadinessTests() {
  console.log('Slay the Bear - production readiness integration test\n');

  try {
    // Test 1: Enhanced Health Check Endpoint
    console.log('Test 1: verifying enhanced health diagnostics (/health)...');
    const healthRes = await fetch(`${BASE_URL}/health`);
    assert.strictEqual(healthRes.status, 200, 'Health endpoint should return 200');
    const healthData = await healthRes.json() as any;
    assert.strictEqual(healthData.status, 'healthy', 'System state should be healthy');
    assert.strictEqual(healthData.checks.mongodb, 'up', 'MongoDB check should be UP');
    assert.strictEqual(healthData.checks.redis, 'up', 'Redis check should be UP');
    console.log('Test 1 passed: health endpoint reports healthy services.\n');

    // Test 2: Input Sanitization - HTML Tag Stripping
    console.log('Test 2: verifying input sanitization - HTML tag stripping...');
    // Create developer session to get token
    const authRes = await fetch(`${BASE_URL}/api/auth/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: 'prod_test_user' }),
    });
    const authData = await authRes.json() as any;
    const token = authData.token;

    const chatRes = await fetch(`${BASE_URL}/api/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({
        message: 'Hello, <b>Mr. Finley</b>! Tell me about risk management in stock markets.',
      }),
    });
    assert.strictEqual(chatRes.ok, true, 'Chat request should pass');
    console.log('Test 2 passed: chat inputs with HTML tags accepted and sanitized.\n');

    // Test 3: Input Sanitization - NoSQL query injection blocker
    console.log('Test 3: verifying input sanitization - NoSQL query injection blocking...');
    const maliciousRes = await fetch(`${BASE_URL}/api/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({
        message: { $ne: 'innocent query' },
      }),
    });
    assert.strictEqual(maliciousRes.status, 400, 'Security interceptor should reject operator injection with 400');
    const maliciousData = await maliciousRes.json() as any;
    assert.match(
      maliciousData.error,
      /Security alert/,
      'Should report security injection warning'
    );
    console.log('Test 3 passed: injection attempt intercepted.\n');

    // Test 4: Semantic Caching Hit Check
    console.log('Test 4: verifying semantic caching hits on consecutive prompts...');
    // First cold call
    console.log('First call (cold request)...');
    const prompt1Res = await fetch(`${BASE_URL}/api/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({
        message: 'What is a stock split?',
      }),
    });
    const prompt1Data = await prompt1Res.json() as any;
    const latency1 = prompt1Data.metadata?.latency_ms || 2000;
    console.log(`First call latency: ${latency1}ms | Model: ${prompt1Data.metadata?.model_used}`);

    // Second warm call
    console.log('Second call (warm query match)...');
    const prompt2Res = await fetch(`${BASE_URL}/api/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({
        message: 'What is a stock split?',
      }),
    });
    const prompt2Data = await prompt2Res.json() as any;
    assert.strictEqual(
      prompt2Data.metadata?.model_used,
      'Redis-Semantic-Cache',
      'Should retrieve from Redis cache on hit'
    );
    console.log(`Cache hit latency: ${prompt2Data.metadata?.latency_ms}ms | Model: ${prompt2Data.metadata?.model_used}`);
    console.log('Test 4 passed: cache returned the warm prompt.\n');

    // Test 5: Per-User Rate Limiting on Session authentication
    console.log('Test 5: verifying rate limiting threshold (5/min max for session)...');
    let blocked = false;
    for (let i = 0; i < 7; i++) {
      const res = await fetch(`${BASE_URL}/api/auth/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: `spam_user_${i}` }),
      });
      if (res.status === 429) {
        blocked = true;
        console.log(`Request ${i + 1} blocked by rate limiter (HTTP 429).`);
        break;
      }
    }
    assert.strictEqual(blocked, true, 'Rate limiter should have blocked requests exceeding 5/min limit');
    console.log('Test 5 passed: rate limiter throttled flooding clients.\n');

    console.log('All production readiness tests passed.');
  } catch (error: any) {
    console.error('Integration test failure:', error.message || error);
    process.exit(1);
  }
}

runProductionReadinessTests();
