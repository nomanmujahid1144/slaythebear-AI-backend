import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import assert from 'assert';
import path from 'path';

dotenv.config({ path: '/media/tims/Other/Slay The Bear/.env' });

const PORT = process.env.PORT || '4000';
const JWT_SECRET = process.env.JWT_SECRET || 'REDACTED';
const TARGET_URL = `http://127.0.0.1:${PORT}/api/chat`;

// Helper to generate a valid JWT token for a specific user ID
function generateMockToken(userId: string): string {
  return jwt.sign({ sub: userId, email: `${userId}@slaythebear.com` }, JWT_SECRET, { expiresIn: '1h' });
}

async function runConcurrencyLoadTest() {
  console.log('Slay the Bear - 250 concurrent user load test\n');

  console.log(`Target endpoint: ${TARGET_URL}`);
  console.log('Simulating 250 concurrent clients signing in and starting chat sessions...');

  // Step 1: Pre-generate 250 distinct user JWT tokens
  const usersCount = 250;
  const userTokens: string[] = [];
  for (let i = 1; i <= usersCount; i++) {
    userTokens.push(generateMockToken(`user_load_${i}`));
  }
  console.log(`Signed ${usersCount} distinct JWT session tokens for load clients.`);

  // Step 2: Warm up the semantic cache (1 single request to establish the cached answer)
  console.log('\nPhase 1: Warming up the Redis semantic cache...');
  const warmUpMessage = 'What is compound interest?';

  try {
    const warmUpResponse = await fetch(TARGET_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${userTokens[0]}`,
      },
      body: JSON.stringify({
        message: warmUpMessage,
        session_id: 'warmup_session_99',
      }),
    });

    if (!warmUpResponse.ok) {
      const errorText = await warmUpResponse.text();
      console.warn(`Cache warm-up failed or returned status: ${warmUpResponse.status}: ${errorText}`);
      console.log('Note: if LLM API keys are invalid/mocked, requests fall back to the local circuit breaker / locales, which is also fast.');
    } else {
      const warmUpData = await warmUpResponse.json();
      console.log('Cache warmed.');
    }
  } catch (err) {
    console.warn('Server warmup failed. Ensure dev server is running on port 4000 before running this load test.');
    console.error(err);
    process.exit(1);
  }

  // Step 3: Fire 250 parallel requests
  console.log(`\nPhase 2: Launching ${usersCount} simultaneous parallel requests via Promise.all()...`);
  const startTime = Date.now();

  const requestPromises = userTokens.map(async (token, index) => {
    const userId = `user_load_${index + 1}`;
    const start = Date.now();
    try {
      const response = await fetch(TARGET_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          message: 'What is compound interest?',
          session_id: `session_load_${index + 1}`,
        }),
      });

      const responseTime = Date.now() - start;
      const status = response.status;
      const circuitHeader = response.headers.get('X-Circuit-Status') || 'UNKNOWN';

      let body: any = null;
      if (response.ok) {
        body = await response.json();
      } else {
        await response.text(); // Consume body
      }

      return { success: response.ok, status, responseTime, circuitHeader, userId };
    } catch (err) {
      return { success: false, status: 0, responseTime: Date.now() - start, circuitHeader: 'FAILED', userId };
    }
  });

  // Wait for all 250 requests to complete
  const results = await Promise.all(requestPromises);
  const totalDuration = Date.now() - startTime;

  // Step 4: Analyze results
  console.log('\nPhase 3: Analyzing concurrency load performance...');

  let successCount = 0;
  let throttleCount = 0; // 429 status
  let failCount = 0;
  let totalLatency = 0;
  const circuitHeaders: Record<string, number> = {};

  results.forEach((r) => {
    if (r.success) {
      successCount++;
    } else if (r.status === 429) {
      throttleCount++;
    } else {
      failCount++;
    }
    totalLatency += r.responseTime;
    circuitHeaders[r.circuitHeader] = (circuitHeaders[r.circuitHeader] || 0) + 1;
  });

  const averageLatency = Math.round(totalLatency / usersCount);

  console.log('---------------------------------------------------------------------');
  console.log(`Total time for all ${usersCount} parallel connections: ${totalDuration}ms`);
  console.log(`Average response latency per user: ${averageLatency}ms`);
  console.log(`Successful responses (HTTP 200): ${successCount}`);
  console.log(`Throttled requests (HTTP 429): ${throttleCount} (should be 0 - distinct users)`);
  console.log(`Failed / network dropped requests: ${failCount}`);
  console.log('---------------------------------------------------------------------');
  console.log('Circuit status headers detected:', circuitHeaders);
  console.log('---------------------------------------------------------------------');

  try {
    assert.strictEqual(successCount, usersCount, 'All 250 requests must resolve successfully under load!');
    assert.strictEqual(throttleCount, 0, 'Zero requests should be throttled as users are distinct');
    console.log('\n250 concurrent load test passed.');
  } catch (error: any) {
    console.error('\nPerformance alert: degradation detected:', error.message || error);
    process.exit(1);
  }
}

runConcurrencyLoadTest();
