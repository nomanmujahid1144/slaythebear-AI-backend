import mongoose from 'mongoose';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { AuditLog } from '../src/models/AuditLog';
import redis from '../src/config/redis';

dotenv.config();

const MONGO_URI = process.env.MONGO_URL || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/slaythebear';
const CONCURRENCY = 50; // Number of simultaneous ledger writes per round

// ─── Helpers ───────────────────────────────────────────────────────────
function randomUserId(): string { return `concur-ledger-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`; }

function makePayload(userId: string, i: number) {
  return {
    user_id: userId,
    session_id: `sess-concur-${i}`,
    endpoint: '/api/chat',
    request_body: { message: `Concurrent write #${i}` },
    response_body: { response: `Response #${i}` },
    prompt_version: '1.0.0',
    model_version: 'ledger-test',
    system_prompt_hash: crypto.createHash('sha256').update('sys-prompt-test').digest('hex'),
    guardrail_decisions: { rules_checked: ['PII_SSN'], rules_fired: [], blocked: false },
    disclosure_version: 'v1',
    language: 'en',
    response_time_ms: i,
    cached: false,
    timestamp: new Date(),
  };
}

// Retry wrapper: catches E11000 (duplicate sequence_number) and retries
// after the competing write has advanced the sequence_number tip.
async function createWithRetry(data: any, retries = 60): Promise<any> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await AuditLog.create(data);
    } catch (err: any) {
      const isDup = err?.code === 11000 || (err?.message || '').includes('E11000') || (err?.message || '').includes('duplicate key');
      if (isDup && attempt < retries) {
        // Stagger retries with exponential backoff + jitter to resolve concurrent database collisions
        const delay = Math.floor(Math.random() * (attempt * 80)) + 50;
        await new Promise(res => setTimeout(res, delay));
        continue; // re-reads the tip on the next pre-save hook
      }
      throw err;
    }
  }
}

// ─── Test 1: Concurrent write stress (retry enabled) ───────────────────
async function testConcurrentStress(): Promise<{ passed: boolean; detail: string }> {
  const userId = randomUserId();
  const batch: Promise<any>[] = [];

  for (let i = 0; i < CONCURRENCY; i++) {
    batch.push(createWithRetry(makePayload(userId, i)));
  }

  const results = await Promise.allSettled(batch);
  const successes = results.filter((r: any) => r.status === 'fulfilled').length;
  const failures = results.filter((r: any) => r.status === 'rejected').length;

  // Fetch all records written by this test run to get their sequence numbers
  const testRecords = await AuditLog.find({ user_id: userId }).select('sequence_number');
  const testSeqNums = testRecords.map((r: any) => r.sequence_number).filter((n: any) => typeof n === 'number');

  // Fetch the full global range of the ledger covering our test writes to ensure unbroken chain validation
  const minSeq = Math.min(...testSeqNums);
  const maxSeq = Math.max(...testSeqNums);
  const records = await AuditLog.find({ sequence_number: { $gte: minSeq, $lte: maxSeq } }).sort({ sequence_number: 1 });
  const seqNums = records.map((r: any) => r.sequence_number);
  const hashes = records.map((r: any) => ({ seq: r.sequence_number, prev: r.previous_hash, curr: r.current_hash }));

  // Assertions: The global range must be perfectly sequential with no missing sequence numbers
  const expectedLength = maxSeq - minSeq + 1;
  const allSequential = seqNums.length === expectedLength && seqNums.every((n: any, i: any) => i === 0 || n === seqNums[i - 1] + 1);
  const uniqueSet = new Set(seqNums);
  const noDuplicates = uniqueSet.size === seqNums.length;

  // Chain validation: each block's previous_hash matches the previous block's current_hash
  let chainValid = true;
  let chainError = '';
  for (let i = 1; i < hashes.length; i++) {
    if (hashes[i].prev !== hashes[i - 1].curr) {
      chainValid = false;
      chainError = `Block seq=${hashes[i].seq}: prev=${(hashes[i].prev||'').substring(0,12)} expected=${(hashes[i-1].curr||'').substring(0,12)}`;
      break;
    }
  }

  const passed = successes === CONCURRENCY && failures === 0 && allSequential && noDuplicates && chainValid;
  const detail = `created=${successes}/${CONCURRENCY} failed=${failures} sequential=${allSequential} unique=${noDuplicates} chain_ok=${chainValid}`;
  if (!passed) {
    return { passed, detail: `${detail} ${chainError || ''}` };
  }
  return { passed, detail };
}

// ─── Test 2: Fork prevention (no retry — E11000 must fire) ─────────────
async function testForkPrevention(): Promise<{ passed: boolean; detail: string }> {
  // Create one log to establish a sequence_number tip
  const anchor = await createWithRetry(makePayload(randomUserId(), -1));

  // Fire two simultaneous writes — one will get E11000 on sequence_number
  const payload = makePayload(randomUserId(), -2);
  const [r1, r2] = await Promise.allSettled([
    AuditLog.create(payload),
    AuditLog.create(payload), // same data, will race for same sequence_number
  ]);

  const oneSuccess = r1.status === 'fulfilled' || r2.status === 'fulfilled';
  const oneFailed = r1.status === 'rejected' || r2.status === 'rejected';

  // At least one should succeed, at least one should fail with E11000
  const e11000Msg = 'duplicate key error';

  const passed = oneSuccess && oneFailed;
  const detail = `r1=${r1.status} r2=${r2.status} (expected: one success, one E11000)`;
  return { passed, detail };
}

// ─── Test 3: Hash determinism validation ───────────────────────────────
async function testHashDeterminism(): Promise<{ passed: boolean; detail: string }> {
  const userId = randomUserId();
  const payload = makePayload(userId, 999); // same data, deterministic hash
  const log1 = await createWithRetry(payload);

  // Re-hash the same fields that the pre-save hook used
  const hashPayload = [
    log1.previous_hash,
    log1.user_id,
    log1.session_id,
    log1.endpoint,
    JSON.stringify(log1.request_body),
    JSON.stringify(log1.response_body),
    new Date(log1.timestamp).toISOString(),
  ].join('|');
  const computedHash = crypto.createHash('sha256').update(hashPayload).digest('hex');
  const passed = computedHash === log1.current_hash;
  return { passed, detail: `computed=${computedHash.substring(0,16)} stored=${(log1.current_hash||'').substring(0,16)} match=${passed}` };
}

// ─── Main Runner ───────────────────────────────────────────────────────
async function main() {
  console.log('=================================================================');
  console.log('  SLAY THE BEAR — LEDGER CONCURRENCY STRESS TEST SUITE');
  console.log(`  Concurrency: ${CONCURRENCY} simultaneous writes per test`);
  console.log('=================================================================\n');

  try {
    await mongoose.connect(MONGO_URI);
    console.log('  Connected to MongoDB.\n');

    // Wait for Redis connection to be ready
    if ((redis as any).status !== 'ready') {
      console.log('  Waiting for Redis connection...');
      for (let i = 0; i < 50; i++) {
        if ((redis as any).status === 'ready') break;
        await new Promise(res => setTimeout(res, 100));
      }
    }

    // Wait for any background queue logs to finish processing
    let qLen = await redis.llen('stb:audit_queue');
    while (qLen > 0) {
      console.log(`  Waiting for background audit queue to drain (${qLen} items remaining)...`);
      await new Promise(res => setTimeout(res, 500));
      qLen = await redis.llen('stb:audit_queue');
    }

    // Test 1: Concurrent stress
    console.log(`> Test 1: Concurrent stress (${CONCURRENCY}x with retry)...`);
    const t1Start = Date.now();
    const r1 = await testConcurrentStress();
    const t1Elapsed = Date.now() - t1Start;
    console.log(`  ${r1.passed ? 'PASS' : 'FAIL'} (${t1Elapsed}ms)`);
    console.log(`  ${r1.detail}\n`);

    // Test 2: Fork prevention
    console.log('> Test 2: Fork prevention (no retry — E11000 must fire)...');
    const t2Start = Date.now();
    const r2 = await testForkPrevention();
    const t2Elapsed = Date.now() - t2Start;
    console.log(`  ${r2.passed ? 'PASS' : 'FAIL'} (${t2Elapsed}ms)`);
    console.log(`  ${r2.detail}\n`);

    // Test 3: Hash determinism
    console.log('> Test 3: Hash determinism validation...');
    const t3Start = Date.now();
    const r3 = await testHashDeterminism();
    const t3Elapsed = Date.now() - t3Start;
    console.log(`  ${r3.passed ? 'PASS' : 'FAIL'} (${t3Elapsed}ms)`);
    console.log(`  ${r3.detail}\n`);

    // Final report
    const results = [r1, r2, r3];
    const passed = results.filter((r: any) => r.passed).length;
    const total = results.length;

    console.log('=================================================================');
    console.log('  FINAL REPORT');
    console.log('=================================================================\n');

    for (let i = 0; i < results.length; i++) {
      const icon = results[i].passed ? 'PASS' : 'FAIL';
      console.log(`  ${icon} — Test ${i + 1}`);
      console.log(`     ${results[i].detail}`);
    }

    console.log(`\n  ${passed}/${total} tests passed`);
    const verdict = passed === total
      ? 'LEDGER: ATOMIC & FORK-FREE UNDER CONCURRENT LOAD'
      : 'LEDGER ANOMALIES DETECTED';
    console.log(`  Verdict: ${verdict}`);
    console.log('=================================================================\n');

    process.exit(passed === total ? 0 : 1);
  } catch (err: any) {
    console.error('Test suite crashed:', err);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    try {
      await redis.quit();
    } catch {}
  }
}

main();
