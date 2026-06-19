import assert from 'assert';
import dotenv from 'dotenv';
import redis from '../config/redis';
import { LLMService } from '../services/llmService';
import { createRateLimiter } from '../middleware/enhancedRateLimiter';

dotenv.config();

// Stub express Request/Response for rate limiter middleware testing
function mockExpressObjects() {
  const req = {
    ip: '127.0.0.1',
    user_id: 'usr_chaos_test_99',
  } as any;

  let statusCode = 200;
  const headers: Record<string, any> = {};

  const res = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(body: any) {
      this.body = body;
      return this;
    },
    setHeader(name: string, value: any) {
      headers[name] = value;
      return this;
    },
    body: null as any,
  } as any;

  return { req, res, getStatus: () => statusCode, getHeaders: () => headers };
}

async function runChaosDrills() {
  console.log('Slay the Bear - resilience and chaos engineering drills\n');

  // Preserve production env to restore later
  const originalAnthropicKey = process.env.ANTHROPIC_API_KEY;
  const originalLlmKey = process.env.LLM_API_KEY;

  try {
    // Drill 1: simulated Redis outage (fail-open verification)
    console.log('Drill 1: simulating a Redis crash/disconnect...');

    // Disconnect Redis to simulate a server blackout
    await redis.disconnect();
    console.log('Redis disconnected. Simulating offline server state.');

    // 1. Test Rate Limiter under outage
    console.log('Triggering rate limiter middleware while Redis is offline...');
    const { req, res, getStatus } = mockExpressObjects();
    const rateLimiter = createRateLimiter(5, 'chat_chaos_drill');

    let nextCalled = false;
    const next = () => {
      nextCalled = true;
    };

    // Execute limiter
    await rateLimiter(req, res, next);

    assert.strictEqual(nextCalled, true, 'Rate Limiter must fail open and call next() if Redis is offline');
    assert.strictEqual(getStatus(), 200, 'Response status must remain unchanged (no 429 triggered)');
    console.log('Rate limiter failed open under the Redis outage.\n');

    // 2. Test Semantic Caching under outage
    console.log('Executing a chat completion query to verify cache resilience...');

    // Set environment flag
    process.env.CACHE_ENABLED = 'true';
    process.env.CIRCUIT_BREAKER_ENABLED = 'false'; // Keep breaker off for this specific test

    // Temporarily point LLM API keys to stub to prevent external request fees
    process.env.ANTHROPIC_API_KEY = '';
    process.env.LLM_API_KEY = '';

     const startTime = Date.now();
    const result = await LLMService.executeChat(
      'You are Mr. Finley, an educational teacher.',
      [],
      'Hello, what is market risk?',
      { skipCache: false }
    );
    const duration = Date.now() - startTime;

    console.log(`Execution completed in ${duration}ms.`);
    console.log(`Model used: ${result.modelUsed}`);

    // Check that we got the safe default error redirection rather than a connection crash
    assert.strictEqual(result.modelUsed, 'Fallback-Error-Redirection', 'System must fallback gracefully if Redis and LLMs are offline');
    console.log('Semantic cache module caught the Redis errors and bypassed the cache.\n');

    // Drill 2: upstream API revocation and circuit breaker tripping
    console.log('Drill 2: simulating upstream API key revocation...');

    // Enable Circuit Breaker
    process.env.CIRCUIT_BREAKER_ENABLED = 'true';

    // Explicitly invalidate keys
    process.env.ANTHROPIC_API_KEY = '';
    process.env.LLM_API_KEY = 'invalid_revoked_key_stb_2026';

     console.log('Triggering consecutive failed completions to trip the circuit breaker (threshold = 3)...');

    for (let i = 1; i <= 3; i++) {
      console.log(`Attempt ${i}: sending request...`);
      const response = await LLMService.executeChat(
        'Educational prompt',
        [],
        'Testing high-volume outage simulation'
      );
      console.log(`   Response Model: ${response.modelUsed} | Circuit Open: ${response.circuitOpen}`);
    }

    console.log('\nSending 4th request. Circuit breaker should now be open...');
    const finalResponse = await LLMService.executeChat(
      'Educational prompt',
      [],
      'This should trigger immediate local deflection'
    );

    console.log(`Model response: "${finalResponse.content.substring(0, 50)}..."`);
    console.log(`Model used: ${finalResponse.modelUsed}`);
    console.log(`Circuit status flag: ${finalResponse.circuitOpen}`);

    assert.strictEqual(finalResponse.modelUsed, 'Circuit-Breaker-Fallback', 'Breaker must return Circuit-Breaker-Fallback when open');
    assert.strictEqual(finalResponse.circuitOpen, true, 'circuitOpen response flag must be true');
    console.log('Circuit breaker tripped and deflected subsequent requests locally.\n');

    console.log('All resilience and chaos drills passed.');
  } catch (err: any) {
    console.error('Chaos drill failure:', err.message || err);
    process.exit(1);
  } finally {
    // Cleanup: restore production connections and keys
    console.log('\nCleaning up: reconnecting Redis and restoring keys...');

    // Reconnect Redis to keep database functional
    try {
      await redis.connect();
      console.log('Redis reconnected.');
    } catch (e) {
      // If already connected
    }

    process.env.ANTHROPIC_API_KEY = originalAnthropicKey;
    process.env.LLM_API_KEY = originalLlmKey;
    console.log('Environment keys restored.');
  }
}

// Exit explicitly on success — the suite holds open Redis/Mongo handles that
// would otherwise keep the event loop alive and stall the master runner.
// (Failures already exit(1) inside the catch block.)
runChaosDrills().then(() => process.exit(0));
