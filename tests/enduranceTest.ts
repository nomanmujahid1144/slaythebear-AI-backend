import { spawn, execSync, ChildProcess } from 'child_process';
import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

// Config
const PORT = '4006';
const BASE_URL = `http://127.0.0.1:${PORT}/api`;
const JWT_SECRET = process.env.JWT_SECRET || 'slay-the-bear-compliance-super-secret-key-change-me';
const RUN_SUFFIX = Math.random().toString(36).substring(2, 8);

const RESULTS_DIR = path.join(__dirname, 'results');
if (!fs.existsSync(RESULTS_DIR)) {
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
}

// Warmup and simulation datasets
const QUESTIONS = [
  'What is compound interest?',
  'Explain how inflation affects savings.',
  'What is the difference between a stock and a bond?'
];

const LESSON_SLUGS = [
  'building-a-budget',
  'emergency-funds',
  'saving-strategies',
  'financial-habits'
];

// Telemetry Stats
interface RouteStat {
  min: number;
  max: number;
  sum: number;
  count: number;
}

interface EnduranceStats {
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  setupFailures: number;
  latencyMin: number;
  latencyMax: number;
  latencySum: number;
  latencyCount: number;
  
  // Sliding window (15s) for breakdown detection
  windowSuccesses: number;
  windowFailures: number;
  windowLatencySum: number;
  windowLatencyCount: number;

  byRoute: Record<string, RouteStat>;
}

const stats: EnduranceStats = {
  totalRequests: 0,
  successfulRequests: 0,
  failedRequests: 0,
  setupFailures: 0,
  latencyMin: Infinity,
  latencyMax: 0,
  latencySum: 0,
  latencyCount: 0,
  
  windowSuccesses: 0,
  windowFailures: 0,
  windowLatencySum: 0,
  windowLatencyCount: 0,

  byRoute: {}
};

const state = {
  testRunning: true,
  currentTargetVUs: 0
};

// Helper functions
function generateMockToken(userId: string): string {
  return jwt.sign({ sub: userId, email: `${userId}@slaythebear.com` }, JWT_SECRET, { expiresIn: '1h' });
}

function parseDurationArg(): number {
  const defaultDurationMs = 15 * 60 * 1000; // 15 minutes default
  const arg = process.argv.find((a) => a.startsWith('--duration='));
  if (!arg) return defaultDurationMs;
  const val = arg.split('=')[1];
  if (val.endsWith('s')) return parseInt(val.slice(0, -1), 10) * 1000;
  if (val.endsWith('m')) return parseInt(val.slice(0, -1), 10) * 60 * 1000;
  return parseInt(val, 10) * 1000;
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function recordMetric(route: string, latency: number, success: boolean) {
  stats.totalRequests++;
  if (success) {
    stats.successfulRequests++;
    stats.windowSuccesses++;
  } else {
    stats.failedRequests++;
    stats.windowFailures++;
  }

  stats.latencyCount++;
  stats.latencySum += latency;
  stats.windowLatencyCount++;
  stats.windowLatencySum += latency;
  if (latency < stats.latencyMin) stats.latencyMin = latency;
  if (latency > stats.latencyMax) stats.latencyMax = latency;

  if (!stats.byRoute[route]) {
    stats.byRoute[route] = { min: Infinity, max: 0, sum: 0, count: 0 };
  }
  const rStat = stats.byRoute[route];
  rStat.count++;
  rStat.sum += latency;
  if (latency < rStat.min) rStat.min = latency;
  if (latency > rStat.max) rStat.max = latency;
}

function resetWindowStats() {
  stats.windowSuccesses = 0;
  stats.windowFailures = 0;
  stats.windowLatencySum = 0;
  stats.windowLatencyCount = 0;
}

function getServerStats(pid: number): { cpu: number; rssMb: number } {
  try {
    const stdout = execSync(`ps -p ${pid} -o %cpu,rss --no-headers`).toString().trim();
    if (!stdout) return { cpu: 0, rssMb: 0 };
    const parts = stdout.split(/\s+/);
    const cpu = parseFloat(parts[0]) || 0;
    const rss = (parseInt(parts[1], 10) || 0) / 1024; // KB to MB
    return { cpu, rssMb: rss };
  } catch {
    return { cpu: 0, rssMb: 0 };
  }
}

async function setupUser(userId: string, token: string) {
  // 1. Session Init
  const res1 = await fetch(`${BASE_URL}/auth/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: userId })
  });
  if (!res1.ok) throw new Error(`auth/session failed: ${res1.status}`);

  // 2. Accept Disclosures
  const res2 = await fetch(`${BASE_URL}/disclosure/accept`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({ version: 'v1.0.0' })
  });
  if (!res2.ok) throw new Error(`disclosure/accept failed: ${res2.status}`);

  // 3. Complete Onboarding
  const res3 = await fetch(`${BASE_URL}/onboarding`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({ language: 'en' })
  });
  if (!res3.ok) throw new Error(`onboarding failed: ${res3.status}`);
}

async function runWorker(vuIndex: number) {
  const userId = `endurance_user_${vuIndex}_${RUN_SUFFIX}`;
  const token = generateMockToken(userId);
  const sessionId = `endurance_session_${vuIndex}_${RUN_SUFFIX}`;

  let setupSuccess = false;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await setupUser(userId, token);
      setupSuccess = true;
      break;
    } catch {
      await new Promise(r => setTimeout(r, 200));
    }
  }

  if (!setupSuccess) {
    stats.setupFailures++;
    return;
  }

  while (state.testRunning) {
    if (vuIndex >= state.currentTargetVUs) {
      await new Promise(r => setTimeout(r, 100));
      continue;
    }

    const actionRand = Math.random();
    let route = 'progress';
    let method = 'GET';
    let url = `${BASE_URL}/progress`;
    let body: any = null;

    if (actionRand < 0.40) {
      // Chat (Warmed prompts for Semantic Cache routing)
      route = 'chat';
      method = 'POST';
      url = `${BASE_URL}/chat`;
      body = {
        message: pick(QUESTIONS),
        session_id: sessionId
      };
    } else if (actionRand < 0.70) {
      // Complete Lesson
      route = 'complete-lesson';
      method = 'POST';
      url = `${BASE_URL}/lessons/${pick(LESSON_SLUGS)}/complete`;
    } else if (actionRand < 0.90) {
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
        ]
      };
    } else {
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
          'Authorization': `Bearer ${token}`,
          'x-bypass-rate-limit': 'true'
        }
      };
      if (body) fetchOptions.body = JSON.stringify(body);

      const res = await fetch(url, fetchOptions);
      const latency = Date.now() - start;
      
      // Consume body
      await res.json().catch(() => {});
      recordMetric(route, latency, res.ok);
    } catch {
      const latency = Date.now() - start;
      recordMetric(route, latency, false);
    }

    await new Promise(r => setTimeout(r, 50 + Math.random() * 150));
  }
}

async function runEnduranceTest() {
  console.log('========================================================================');
  console.log('  SLAY THE BEAR — ENDURANCE AND BREAKDOWN STRESS SUITE');
  console.log('========================================================================\n');

  const phase1DurationMs = parseDurationArg();
  console.log(`  Phase 1 Duration: ${(phase1DurationMs / 1000 / 60).toFixed(1)} minutes`);
  console.log(`  Max Concurrency (Phase 1): 250 VUs`);
  console.log(`  Port: ${PORT} | Suffix: ${RUN_SUFFIX}\n`);

  // Start the server process
  console.log('  [SETUP] Starting server process...');
  const serverLogPath = path.join(RESULTS_DIR, 'endurance-server.log');
  const serverLogStream = fs.createWriteStream(serverLogPath);

  const serverProcess = spawn('node', ['dist/index.js'], {
    env: {
      ...process.env,
      PORT: PORT,
      NODE_ENV: 'test',
      RATE_LIMITER_ENABLED: 'false',
      CACHE_ENABLED: 'true',
      JWT_SECRET: JWT_SECRET,
      AUDIT_LOG_ENCRYPTION_KEY: 'b'.repeat(64)
    }
  });

  serverProcess.stdout.pipe(serverLogStream);
  serverProcess.stderr.pipe(serverLogStream);

  const cleanExit = () => {
    if (!serverProcess.killed) {
      console.log(`\n  [CLEANUP] Terminating server process (PID ${serverProcess.pid})...`);
      serverProcess.kill('SIGKILL');
    }
  };

  process.on('exit', cleanExit);
  process.on('SIGINT', () => { cleanExit(); process.exit(1); });
  process.on('SIGTERM', () => { cleanExit(); process.exit(1); });

  // Poll server health until ready
  let ready = false;
  for (let i = 1; i <= 30; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/health`);
      if (res.ok) {
        ready = true;
        console.log(`  [OK] Server is ready after ${i} seconds.`);
        break;
      }
    } catch {
      // Ignore and wait
    }
    await new Promise(r => setTimeout(r, 1000));
  }

  if (!ready) {
    console.error('  [FATAL] Server did not become healthy in 30s. Check endurance-server.log.');
    process.exit(1);
  }

  // Connect to mongoose for cleanup later
  await mongoose.connect(process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/slaythebear');

  // Warm up semantic cache
  console.log('  [SETUP] Warming up Semantic Cache...');
  const warmToken = generateMockToken(`warmup_user_${RUN_SUFFIX}`);
  await setupUser(`warmup_user_${RUN_SUFFIX}`, warmToken);
  for (const q of QUESTIONS) {
    await fetch(`${BASE_URL}/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${warmToken}`
      },
      body: JSON.stringify({ message: q, session_id: `warm_sess_${RUN_SUFFIX}` })
    });
  }

  // Pre-spin workers to support Phase 1 and Phase 2 (Up to 1500 concurrent loops)
  const maxVUs = process.env.MAX_VUS ? parseInt(process.env.MAX_VUS, 10) : 1500;
  console.log(`  [SETUP] Initializing ${maxVUs} async workers (on-demand standby)...`);
  const workerPromises = Array.from({ length: maxVUs }, (_, idx) => runWorker(idx));

  // ────────────────────────────────────────────────────────────────────────
  // PHASE 1: Normal Load (15 Minutes)
  // ────────────────────────────────────────────────────────────────────────
  console.log('\n========================================================================');
  console.log('  PHASE 1: RUNNING NORMAL LOAD (250 VUs)');
  console.log('========================================================================');

  const startTime = Date.now();
  let phase1Running = true;

  const reporterInterval = setInterval(() => {
    const elapsedSec = (Date.now() - startTime) / 1000;
    
    // Ramp up VUs to 250 in 60 seconds, then stay flat
    if (elapsedSec < 60) {
      state.currentTargetVUs = Math.floor((elapsedSec / 60) * 250);
    } else {
      state.currentTargetVUs = 250;
    }

    const sysStats = getServerStats(serverProcess.pid || 0);
    const avgLat = stats.latencyCount > 0 ? Math.round(stats.latencySum / stats.latencyCount) : 0;
    console.log(`[P1 - ${(elapsedSec / 60).toFixed(1)}m] VUs: ${state.currentTargetVUs} | Requests: ${stats.totalRequests} | OK: ${stats.successfulRequests} | Fail: ${stats.failedRequests} | Latency: ${avgLat}ms | CPU: ${sysStats.cpu.toFixed(1)}% | RAM: ${sysStats.rssMb.toFixed(1)} MB`);
  }, 10000);

  // Run Phase 1
  await new Promise(r => setTimeout(r, phase1DurationMs));
  clearInterval(reporterInterval);
  phase1Running = false;

  console.log('\n  [PHASE 1 COMPLETED] Writing normal load report log...');
  const phase1StatsSummary = {
    test: 'Slay The Bear Endurance Test',
    phase: 'Normal Load',
    duration_ms: Date.now() - startTime,
    concurrency_target: 250,
    total_requests: stats.totalRequests,
    successful_requests: stats.successfulRequests,
    failed_requests: stats.failedRequests,
    setup_failures: stats.setupFailures,
    overall_avg_latency_ms: stats.latencyCount > 0 ? Math.round(stats.latencySum / stats.latencyCount) : 0,
    min_latency_ms: stats.latencyMin,
    max_latency_ms: stats.latencyMax,
    route_breakdown: stats.byRoute
  };

  const p1LogPath = path.join(RESULTS_DIR, 'endurance-normal-phase.json');
  fs.writeFileSync(p1LogPath, JSON.stringify(phase1StatsSummary, null, 2));
  console.log(`  [OK] Normal load log written to ${p1LogPath}`);

  // ────────────────────────────────────────────────────────────────────────
  // PHASE 2: Stress / Breakdown Phase (Higher Load until Failure)
  // ────────────────────────────────────────────────────────────────────────
  console.log('\n========================================================================');
  console.log('  PHASE 2: STRESS / BREAKDOWN PHASE (Increasing load until failure)');
  console.log('========================================================================');

  resetWindowStats();
  state.currentTargetVUs = 250; // Start stress from 250 VUs

  let phase2StartTime = Date.now();
  let failureReason = '';
  let breakingPointVUs = 0;
  let peakRps = 0;
  let windowRequestsBeforeBreakdown = 0;
  let stableAtMaxVUsIntervals = 0;

  // Monitor loop running every 5 seconds
  while (state.testRunning) {
    await new Promise(r => setTimeout(r, 5000));
    
    const elapsedP2Sec = (Date.now() - phase2StartTime) / 1000;
    
    // Increment target VUs by 50 VUs every 15 seconds
    state.currentTargetVUs = 250 + Math.floor(elapsedP2Sec / 15) * 50;

    if (state.currentTargetVUs >= maxVUs) {
      state.currentTargetVUs = maxVUs;
    }

    const windowTotal = stats.windowSuccesses + stats.windowFailures;
    const windowErrorRate = windowTotal > 0 ? (stats.windowFailures / windowTotal) : 0;
    const windowAvgLatency = stats.windowLatencyCount > 0 ? (stats.windowLatencySum / stats.windowLatencyCount) : 0;
    const sysStats = getServerStats(serverProcess.pid || 0);

    const rps = windowTotal / 5; // 5-second interval
    if (rps > peakRps) {
      peakRps = rps;
      windowRequestsBeforeBreakdown = windowTotal;
    }

    console.log(`[P2 - ${elapsedP2Sec.toFixed(0)}s] Concurrency: ${state.currentTargetVUs} VUs | RPS: ${rps.toFixed(1)} req/s | Window Errors: ${(windowErrorRate * 100).toFixed(1)}% | Window Latency: ${Math.round(windowAvgLatency)}ms | CPU: ${sysStats.cpu.toFixed(1)}% | RAM: ${sysStats.rssMb.toFixed(1)} MB`);

    // Failure triggers:
    // 1. Check if server process is dead
    try {
      process.kill(serverProcess.pid || 0, 0);
    } catch {
      failureReason = 'Server process crashed (SIGKILL / Out of Memory)';
      breakingPointVUs = state.currentTargetVUs;
      break;
    }

    // 2. Check if error rate is > 10%
    if (windowErrorRate > 0.10 && windowTotal > 10) {
      failureReason = `High error rate: ${(windowErrorRate * 100).toFixed(1)}% (Limit: 10%)`;
      breakingPointVUs = state.currentTargetVUs;
      break;
    }

    // 3. Check if average latency is > 15,000ms
    if (windowAvgLatency > 15000) {
      failureReason = `Extremely high response latency: ${Math.round(windowAvgLatency)}ms (Limit: 15,000ms)`;
      breakingPointVUs = state.currentTargetVUs;
      break;
    }

    // Exit condition if server is completely stable at maximum VUs
    if (state.currentTargetVUs === maxVUs) {
      stableAtMaxVUsIntervals++;
      if (stableAtMaxVUsIntervals >= 3) {
        failureReason = 'Passed peak stress without breakdown';
        breakingPointVUs = maxVUs;
        break;
      }
    }

    // Reset window counters for the next interval
    resetWindowStats();
  }

  const survived = failureReason === 'Passed peak stress without breakdown';

  console.log('\n========================================================================');
  if (survived) {
    console.log('  [STRESS TEST PASSED] Server survived peak stress!');
    console.log(`  Status: ${failureReason}`);
    console.log(`  Peak Concurrency Survived: ${breakingPointVUs} VUs`);
  } else {
    console.log('  [BREAKDOWN DETECTED] Server collapsed!');
    console.log(`  Reason: ${failureReason}`);
    console.log(`  Breaking Point Concurrency: ${breakingPointVUs} VUs`);
  }
  console.log(`  Peak Throughput Achieved: ${peakRps.toFixed(1)} requests/sec`);
  console.log('========================================================================');

  // Stop workers
  state.testRunning = false;

  const breakdownStatsSummary = {
    test: 'Slay The Bear Endurance Test',
    phase: 'Breakdown Phase',
    duration_p2_ms: Date.now() - phase2StartTime,
    failure_reason: failureReason,
    breaking_point_vus: breakingPointVUs,
    peak_throughput_rps: peakRps,
    total_simulation_requests: stats.totalRequests,
    total_successful_requests: stats.successfulRequests,
    total_failed_requests: stats.failedRequests
  };

  const p2LogPath = path.join(RESULTS_DIR, 'endurance-breakdown-phase.json');
  fs.writeFileSync(p2LogPath, JSON.stringify(breakdownStatsSummary, null, 2));
  console.log(`  [OK] Breakdown report written to ${p2LogPath}`);

  // Cleanup seeded users
  console.log('\n  [CLEANUP] Cleaning up mock database users...');
  try {
    const rawDb = mongoose.connection.db;
    if (rawDb) {
      const progressDel = await rawDb.collection('userprogresses').deleteMany({ user_id: { $regex: /^endurance_user_/ } });
      const quizDel = await rawDb.collection('quizattempts').deleteMany({ user_id: { $regex: /^endurance_user_/ } });
      const xpDel = await rawDb.collection('xpledgers').deleteMany({ user_id: { $regex: /^endurance_user_/ } });
      const discDel = await rawDb.collection('disclosureacceptances').deleteMany({ user_id: { $regex: /^endurance_user_/ } });

      console.log(`   - Deleted ${progressDel.deletedCount} UserProgress entries.`);
      console.log(`   - Deleted ${quizDel.deletedCount} QuizAttempt entries.`);
      console.log(`   - Deleted ${xpDel.deletedCount} XPLedger entries.`);
      console.log(`   - Deleted ${discDel.deletedCount} DisclosureAcceptance entries.`);
    }
  } catch (err: any) {
    console.warn(`   - Database cleanup warnings: ${err.message}`);
  }

  // Disconnect db
  await mongoose.disconnect();

  // Kill server explicitly
  cleanExit();

  console.log('\n  [VERDICT] Endurance Test suite run completed.');
  process.exit(0);
}

runEnduranceTest().catch(err => {
  console.error('[CRITICAL] Exception in Endurance runner:', err);
  process.exit(1);
});
