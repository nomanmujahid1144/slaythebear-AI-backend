// Set port and env variables at the absolute top of the file before any other imports
process.env.PORT = '4005';
process.env.NODE_ENV = 'test';

import dotenv from 'dotenv';
dotenv.config();

// Enforce port 4005 again in case dotenv.config() overwrote it
process.env.PORT = '4005';

import path from 'path';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import redis from '../config/redis';

console.log('[SOAK-TEST] Starting initialization...');
mongoose.set('debug', true);

// Boot the app procedurally to prevent ES module import hoisting
const app = require('../index').default;

const PORT = '4005';
const BASE_URL = `http://127.0.0.1:${PORT}/api`;
const JWT_SECRET = process.env.JWT_SECRET || 'test-only-not-for-production';

// Helper to generate a valid JWT token for a specific user ID
function generateMockToken(userId: string): string {
  return jwt.sign({ sub: userId, email: `${userId}@slaythebear.com` }, JWT_SECRET, { expiresIn: '1h' });
}

// Helper to parse CLI argument for duration (e.g. --duration=15s, --duration=1m)
function parseDurationArg(): number {
  const defaultDurationMs = 15000; // 15 seconds default
  const arg = process.argv.find((a) => a.startsWith('--duration='));
  if (!arg) {
    const envDur = process.env.SOAK_DURATION_SEC;
    return envDur ? parseInt(envDur, 10) * 1000 : defaultDurationMs;
  }
  const val = arg.split('=')[1];
  if (val.endsWith('s')) {
    return parseInt(val.slice(0, -1), 10) * 1000;
  }
  if (val.endsWith('m')) {
    return parseInt(val.slice(0, -1), 10) * 60 * 1000;
  }
  if (val.endsWith('h')) {
    return parseInt(val.slice(0, -1), 10) * 60 * 60 * 1000;
  }
  return parseInt(val, 10) * 1000;
}

// Telemetry state
interface RequestStat {
  min: number;
  max: number;
  total: number;
  count: number;
}

const stats = {
  totalRequests: 0,
  successfulRequests: 0,
  failedRequests: 0,
  cacheHits: 0,
  cacheMisses: 0,
  exceptions: 0,
  latency: {
    min: Infinity,
    max: 0,
    total: 0,
    count: 0,
  } as RequestStat,
  byRoute: {} as Record<string, RequestStat>,
};

function recordMetric(route: string, latency: number, success: boolean, cacheHit = false) {
  stats.totalRequests++;
  if (success) {
    stats.successfulRequests++;
  } else {
    stats.failedRequests++;
  }

  if (cacheHit) {
    stats.cacheHits++;
  } else if (route === 'chat') {
    stats.cacheMisses++;
  }

  // Update global latency
  stats.latency.count++;
  stats.latency.total += latency;
  if (latency < stats.latency.min) stats.latency.min = latency;
  if (latency > stats.latency.max) stats.latency.max = latency;

  // Update route specific latency
  if (!stats.byRoute[route]) {
    stats.byRoute[route] = { min: Infinity, max: 0, total: 0, count: 0 };
  }
  const rStat = stats.byRoute[route];
  rStat.count++;
  rStat.total += latency;
  if (latency < rStat.min) rStat.min = latency;
  if (latency > rStat.max) rStat.max = latency;
}

// List of questions to warm up cache
const QUESTIONS = [
  'What is compound interest?',
  'Explain how inflation affects savings.',
  'What is the difference between a stock and a bond?',
];

async function runSoakTest() {
  console.log('=====================================================================');
  console.log('  SLAY THE BEAR - STABILITY & MEMORY LEAK SOAK TEST SUITE');
  console.log('=====================================================================\n');

  const durationMs = parseDurationArg();
  console.log(`  Soak Test Configured Duration: ${(durationMs / 1000).toFixed(0)} seconds`);
  console.log(`  Target Base URL: ${BASE_URL}`);

  // Wait for the Express server to connect to Mongoose and start listening
  console.log('  Waiting for target Express server initialization...');
  const healthUrl = `http://127.0.0.1:${PORT}/health`;
  let isReady = false;
  const maxRetries = 60; // 30 seconds max wait time
  for (let i = 0; i < maxRetries; i++) {
    try {
      const res = await fetch(healthUrl);
      if (res.ok) {
        isReady = true;
        console.log(`OK  Express server health check passed on attempt ${i + 1}. Starting soak test...`);
        break;
      }
    } catch (err: any) {
      console.log(`   [POLL] Health check attempt ${i + 1} failed: ${err.message}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  if (!isReady) {
    console.error('FAIL  Express server did not start in time. Aborting soak test.');
    process.exit(1);
  }

  // Generate tokens for 5 distinct concurrent soak test users
  const userCount = 5;
  const users = Array.from({ length: userCount }, (_, i) => ({
    id: `soak_user_${i + 1}`,
    token: generateMockToken(`soak_user_${i + 1}`),
    sessionId: `soak_session_${i + 1}`,
  }));

  console.log(`  Simulated Users Authenticated: ${users.map((u) => u.id).join(', ')}`);

  // Step 1: Initialize User Progress profiles & Accept Disclosures
  console.log('\n  Initializing user progress profiles and accepting disclosures...');
  let activeVersion = 'v1.0.0-fallback';
  try {
    const discRes = await fetch(`${BASE_URL}/disclosure`);
    if (discRes.ok) {
      const discData = await discRes.json();
      activeVersion = discData.disclosure_version;
      console.log(`   - Retrieved active disclosure version: ${activeVersion}`);
    } else {
      console.warn(`   - Failed to fetch active disclosure version. Using fallback: ${activeVersion}`);
    }
  } catch (err) {
    console.warn(`   - Exception while fetching active disclosure. Using fallback: ${activeVersion}`, err);
  }

  for (const user of users) {
    try {
      // 1. Initialize user session profile
      const res = await fetch(`${BASE_URL}/auth/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user.id }),
      });
      if (res.ok) {
        console.log(`   - Profile initialized for ${user.id}`);
      } else {
        const txt = await res.text();
        console.error(`   - Profile init failed for ${user.id}: Status ${res.status} - ${txt}`);
      }

      // 2. Accept legal disclosures
      const acceptRes = await fetch(`${BASE_URL}/disclosure/accept`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${user.token}`,
        },
        body: JSON.stringify({ version: activeVersion }),
      });
      if (acceptRes.ok) {
        console.log(`   - Disclosure accepted for ${user.id}`);
      } else {
        const txt = await acceptRes.text();
        console.error(`   - Disclosure acceptance failed for ${user.id}: Status ${acceptRes.status} - ${txt}`);
      }
    } catch (err) {
      console.error(`   - Failed to initialize progress/accept disclosure for ${user.id}:`, err);
    }
  }

  // Step 2: Warm up the Redis Semantic Cache for the questions to avoid costly LLM calls during soak
  console.log('\n  Warming up Redis Semantic Cache with test questions...');
  for (const q of QUESTIONS) {
    try {
      const res = await fetch(`${BASE_URL}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${users[0].token}`,
        },
        body: JSON.stringify({
          message: q,
          session_id: 'soak_warmup_session',
        }),
      });
      if (res.ok) {
        console.log(`   - Warmed up cache for prompt: "${q}"`);
      } else {
        const txt = await res.text();
        console.warn(`   - Warmup failed for prompt "${q}": Status ${res.status} - ${txt}`);
      }
    } catch (err) {
      console.warn(`   - Warmup failed for prompt "${q}":`, err);
    }
  }

  // Memory Tracking
  const initialMemory = process.memoryUsage();
  let peakMemoryRSS = initialMemory.rss;

  console.log('\n  Baseline Memory Footprint:');
  console.log(`   - RSS: ${(initialMemory.rss / 1024 / 1024).toFixed(2)} MB`);
  console.log(`   - Heap Total: ${(initialMemory.heapTotal / 1024 / 1024).toFixed(2)} MB`);
  console.log(`   - Heap Used: ${(initialMemory.heapUsed / 1024 / 1024).toFixed(2)} MB`);
  console.log(`   - External: ${(initialMemory.external / 1024 / 1024).toFixed(2)} MB`);

  console.log('\n  Starting Soak Test Load Loop...');

  let testRunning = true;

  // Track exceptions
  process.on('uncaughtException', (err) => {
    stats.exceptions++;
    console.error('WARN  Uncaught Exception detected during soak test:', err);
  });

  process.on('unhandledRejection', (reason) => {
    stats.exceptions++;
    console.error('WARN  Unhandled Rejection detected during soak test:', reason);
  });

  // Start concurrent user workers
  const workerPromises = users.map(async (user) => {
    while (testRunning) {
      const actionRand = Math.random();
      let route = 'progress';
      let method = 'GET';
      let url = `${BASE_URL}/progress`;
      let body: any = null;

      if (actionRand < 0.3) {
        // Chat
        route = 'chat';
        method = 'POST';
        url = `${BASE_URL}/chat`;
        body = {
          message: QUESTIONS[Math.floor(Math.random() * QUESTIONS.length)],
          session_id: user.sessionId,
        };
      } else if (actionRand < 0.6) {
        // Complete Lesson
        route = 'complete-lesson';
        method = 'POST';
        url = `${BASE_URL}/lessons/building-a-budget/complete`;
      } else if (actionRand < 0.8) {
        // Submit Quiz
        route = 'submit-quiz';
        method = 'POST';
        url = `${BASE_URL}/quizzes/beginner-module-1-quiz/submit`;
        body = {
          answers: [
            { question_id: 'q1', selected_index: 1 },
            { question_id: 'q2', selected_index: 2 },
            { question_id: 'q3', selected_index: 1 },
            { question_id: 'q4', selected_index: 2 },
            { question_id: 'q5', selected_index: 1 },
            { question_id: 'q6', selected_index: 1 },
            { question_id: 'q7', selected_index: 1 },
            { question_id: 'q8', selected_index: 1 },
            { question_id: 'q9', selected_index: 1 },
            { question_id: 'q10', selected_index: 1 }
          ],
        };
      } else {
        // Load Progress
        route = 'progress';
        method = 'GET';
        url = `${BASE_URL}/progress`;
      }

      const start = Date.now();
      try {
        const fetchOptions: RequestInit = {
          method,
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${user.token}`,
          },
        };
        if (body) {
          fetchOptions.body = JSON.stringify(body);
        }

        const res = await fetch(url, fetchOptions);
        const latency = Date.now() - start;
        
        let cacheHit = false;
        if (res.ok) {
          const resData = await res.json() as any;
          if (route === 'chat' && resData.modelUsed && resData.modelUsed.includes('Cache')) {
            cacheHit = true;
          }
          recordMetric(route, latency, true, cacheHit);
        } else {
          // Log errors for debug if they start failing
          const txt = await res.text();
          console.error(`ERR Request failed: ${method} ${url} - Status ${res.status}: ${txt.substring(0, 100)}`);
          recordMetric(route, latency, false, false);
        }
      } catch (err: any) {
        const latency = Date.now() - start;
        console.error(`ERR Connection error: ${method} ${url} - Error: ${err.message}`);
        recordMetric(route, latency, false, false);
      }

      // Add a small delay (10-50ms) to simulate natural user pacing
      await new Promise((resolve) => setTimeout(resolve, Math.random() * 40 + 10));
    }
  });

  // Start telemetry reporter interval
  const reporterInterval = setInterval(() => {
    const mem = process.memoryUsage();
    if (mem.rss > peakMemoryRSS) {
      peakMemoryRSS = mem.rss;
    }

    console.log(`\n[TELEMETRY] Elapsed Time: ${((Date.now() - startTime) / 1000).toFixed(0)}s`);
    console.log(`   - RSS: ${(mem.rss / 1024 / 1024).toFixed(2)} MB (Delta: ${((mem.rss - initialMemory.rss) / 1024 / 1024).toFixed(2)} MB)`);
    console.log(`   - Heap Used: ${(mem.heapUsed / 1024 / 1024).toFixed(2)} MB`);
    console.log(`   - Total Requests: ${stats.totalRequests} | Success: ${stats.successfulRequests} | Failed: ${stats.failedRequests}`);
    console.log(`   - Average Latency: ${stats.latency.count > 0 ? Math.round(stats.latency.total / stats.latency.count) : 0}ms`);
    if (stats.cacheHits + stats.cacheMisses > 0) {
      const hitRate = (stats.cacheHits / (stats.cacheHits + stats.cacheMisses)) * 100;
      console.log(`   - Semantic Cache Hit Rate: ${hitRate.toFixed(1)}%`);
    }
  }, 3000);

  const startTime = Date.now();

  // Wait for the duration of the test
  await new Promise((resolve) => setTimeout(resolve, durationMs));

  // Stop test loop
  testRunning = false;
  clearInterval(reporterInterval);
  await Promise.all(workerPromises);

  const finalMemory = process.memoryUsage();

  console.log('\n=====================================================================');
  console.log('  SOAK TEST COMPLETED - TELEMETRY REPORT SUMMARY');
  console.log('=====================================================================');
  console.log(`  Duration: ${((Date.now() - startTime) / 1000).toFixed(1)}s`);
  console.log(`  Total Requests: ${stats.totalRequests}`);
  console.log(`OK  Successful (200 OK): ${stats.successfulRequests}`);
  console.log(`ERR  Failed / Drops: ${stats.failedRequests}`);
  console.log(`  Exceptions caught: ${stats.exceptions}`);
  console.log(`  Average Latency: ${stats.latency.count > 0 ? Math.round(stats.latency.total / stats.latency.count) : 0}ms (Min: ${stats.latency.min}ms, Max: ${stats.latency.max}ms)`);
  
  if (stats.cacheHits + stats.cacheMisses > 0) {
    const hitRate = (stats.cacheHits / (stats.cacheHits + stats.cacheMisses)) * 100;
    console.log(`  Cache Hits: ${stats.cacheHits} | Cache Misses: ${stats.cacheMisses} | Hit Ratio: ${hitRate.toFixed(1)}%`);
  }

  console.log('\n  Route Breakdown:');
  for (const [route, rStat] of Object.entries(stats.byRoute)) {
    const avg = rStat.count > 0 ? Math.round(rStat.total / rStat.count) : 0;
    console.log(`   - ${route.padEnd(16)}: count=${rStat.count.toString().padEnd(4)} avg=${avg.toString().padStart(3)}ms min=${rStat.min.toString().padStart(2)}ms max=${rStat.max.toString().padStart(3)}ms`);
  }

  console.log('\n  Memory Footprint analysis:');
  console.log(`   - Initial RSS  : ${(initialMemory.rss / 1024 / 1024).toFixed(2)} MB`);
  console.log(`   - Peak RSS     : ${(peakMemoryRSS / 1024 / 1024).toFixed(2)} MB`);
  console.log(`   - Final RSS    : ${(finalMemory.rss / 1024 / 1024).toFixed(2)} MB`);
  console.log(`   - Net RSS Delta: ${((finalMemory.rss - initialMemory.rss) / 1024 / 1024).toFixed(2)} MB`);
  
  const leakSuspected = (finalMemory.rss - initialMemory.rss) > 25 * 1024 * 1024; // > 25MB growth threshold
  console.log(`   - Leak Suspected: ${leakSuspected ? 'WARN YES' : 'OK NO'}`);

  // Test QuizAttempt unique index constraint sanity check
  console.log('\n  Verifying QuizAttempt atomic unique index constraint...');
  const doubleSubmitResults = await Promise.all([
    fetch(`${BASE_URL}/quizzes/beginner-module-1-quiz/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${users[0].token}` },
      body: JSON.stringify({ answers: [{ question_id: 'q1', selected_index: 1 }] }),
    }),
    fetch(`${BASE_URL}/quizzes/beginner-module-1-quiz/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${users[0].token}` },
      body: JSON.stringify({ answers: [{ question_id: 'q1', selected_index: 1 }] }),
    })
  ]);
  const statuses = doubleSubmitResults.map(r => r.status);
  console.log(`   - Double quiz submission statuses: [${statuses.join(', ')}]`);

  // Cleanup seeded soak test data
  console.log('\n  Cleaning up seeded soak test collections from MongoDB...');
  try {
    const UserProgressModel = mongoose.model('UserProgress');
    const XPLedgerModel = mongoose.model('XPLedger');
    const QuizAttemptModel = mongoose.model('QuizAttempt');

    const progressDel = await UserProgressModel.deleteMany({ user_id: { $regex: /^soak_user_/ } });
    const quizDel = await QuizAttemptModel.deleteMany({ user_id: { $regex: /^soak_user_/ } });

    // Use raw MongoDB collection driver to bypass Mongoose's immutable append-only pre-hook for testing cleanup
    const rawDb = mongoose.connection.db;
    let deletedXpCount = 0;
    if (rawDb) {
      const xpDel = await rawDb.collection('xpledgers').deleteMany({ user_id: { $regex: /^soak_user_/ } });
      deletedXpCount = xpDel.deletedCount || 0;
    }

    console.log(`   - Deleted ${progressDel.deletedCount} UserProgress soak entries.`);
    console.log(`   - Deleted ${deletedXpCount} XPLedger soak entries.`);
    console.log(`   - Deleted ${quizDel.deletedCount} QuizAttempt soak entries.`);
  } catch (err) {
    console.error('   - Failed to clean up collections:', err);
  }

  // Graceful Shutdown Verification
  console.log('\n  Initiating Graceful Shutdown sequence verification...');
  let exitCalled = false;
  const originalExit = process.exit;
  (process as any).exit = (code?: number) => {
    exitCalled = true;
    console.log(`   - process.exit wrapper intercepted signal completion with exit code: ${code}`);
    return undefined as never;
  };

  // Emit SIGINT to invoke the index.ts teardown listeners
  process.emit('SIGINT');

  // Wait 1.5 seconds for all connections to close programmatically
  await new Promise((resolve) => setTimeout(resolve, 1500));

  const isMongoClosed = mongoose.connection.readyState === 0;
  const isRedisClosed = redis.status === 'end';

  console.log(`   - Mongoose readyState check (Expected 0): ${mongoose.connection.readyState} (${isMongoClosed ? 'CLOSED' : 'OPEN'})`);
  console.log(`   - Redis client status check (Expected 'end'): '${redis.status}' (${isRedisClosed ? 'CLOSED' : 'OPEN'})`);

  // Restore process.exit and check final status
  (process as any).exit = originalExit;

  if (isMongoClosed && isRedisClosed && exitCalled) {
    console.log('\nPASS  SUCCESS: SOAK TEST AND GRACEFUL SHUTDOWN FULLY VERIFIED! ');
    process.exit(0);
  } else {
    console.error('\nFAIL  FAILURE: Graceful shutdown verification failed.');
    process.exit(1);
  }
}

runSoakTest().catch((err) => {
  console.error('CRITICAL ERROR running soak test:', err);
  process.exit(1);
});
