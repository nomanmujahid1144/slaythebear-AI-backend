import mongoose from 'mongoose';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { AuditLog } from '../models/AuditLog';

dotenv.config();

const MONGO_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/slay-the-bear';

async function testLedger() {
  console.log('Slay the Bear - cryptographic ledger chain integrity test\n');

  try {
    // Connect to database
    await mongoose.connect(MONGO_URI);
    console.log('Connected to MongoDB.');

    // Instead of deleting (which is blocked by our immutable schema), we find the existing last log in DB to verify our chain starting link
    const startingLog = await AuditLog.findOne().sort({ sequence_number: -1, timestamp: -1, _id: -1 });
    const startingHash = startingLog && startingLog.current_hash
      ? startingLog.current_hash
      : 'slay-the-bear-genesis-block-hash-00000000000000000000000000000000';
    console.log(`Starting chain from reference hash: ${startingHash.substring(0, 10)}...\n`);

    // 1. Create a sequence of 3 audit logs
    console.log('Generating 3 sequential audit logs...');

    const log1 = await AuditLog.create({
      user_id: 'test_user_alpha',
      session_id: 'sess-111111',
      endpoint: '/api/chat',
      request_body: { message: 'First message in chain' },
      response_body: { response: 'First response' },
      prompt_version: '1.0.0',
      model_version: 'gpt-4o-mini',
      system_prompt_hash: crypto.createHash('sha256').update('sys-prompt-1').digest('hex'),
      guardrail_decisions: {
        rules_checked: ['PII_SSN', 'COMPLIANCE_TICKER'],
        rules_fired: [],
        blocked: false
      },
      disclosure_version: 'v1',
      language: 'en',
      response_time_ms: 120,
      cached: false,
      timestamp: new Date()
    });

    console.log(`[BLOCK 1] Created. Hash: ${log1.current_hash?.substring(0, 10)}... (prev: ${log1.previous_hash?.substring(0, 10)}...)`);

    const log2 = await AuditLog.create({
      user_id: 'test_user_beta',
      session_id: 'sess-222222',
      endpoint: '/api/chat',
      request_body: { message: 'Second message in chain' },
      response_body: { response: 'Second response' },
      prompt_version: '1.0.0',
      model_version: 'gpt-4o-mini',
      system_prompt_hash: crypto.createHash('sha256').update('sys-prompt-1').digest('hex'),
      guardrail_decisions: {
        rules_checked: ['PII_SSN', 'COMPLIANCE_TICKER'],
        rules_fired: [],
        blocked: false
      },
      disclosure_version: 'v1',
      language: 'en',
      response_time_ms: 95,
      cached: false,
      timestamp: new Date()
    });

    console.log(`[BLOCK 2] Created. Hash: ${log2.current_hash?.substring(0, 10)}... (prev: ${log2.previous_hash?.substring(0, 10)}...)`);

    const log3 = await AuditLog.create({
      user_id: 'test_user_gamma',
      session_id: 'sess-333333',
      endpoint: '/api/chat',
      request_body: { message: 'Third message in chain' },
      response_body: { response: 'Third response' },
      prompt_version: '1.0.0',
      model_version: 'gpt-4o-mini',
      system_prompt_hash: crypto.createHash('sha256').update('sys-prompt-1').digest('hex'),
      guardrail_decisions: {
        rules_checked: ['PII_SSN', 'COMPLIANCE_TICKER'],
        rules_fired: [],
        blocked: false
      },
      disclosure_version: 'v1',
      language: 'en',
      response_time_ms: 145,
      cached: false,
      timestamp: new Date()
    });

    console.log(`[BLOCK 3] Created. Hash: ${log3.current_hash?.substring(0, 10)}... (prev: ${log3.previous_hash?.substring(0, 10)}...)\n`);

    // 2. Validate cryptographic linking
    console.log('Running linking validation checks...');

    // Check Genesis/Reference block hash
    if (log1.previous_hash !== startingHash) {
      throw new Error(`Reference block check failed. Block 1 previous_hash was "${log1.previous_hash}" instead of expected reference "${startingHash}".`);
    }
    console.log('Check 1: reference link established.');

    // Check link 1 -> 2
    if (log2.previous_hash !== log1.current_hash) {
      throw new Error(`Chain broken. Block 2 previous_hash "${log2.previous_hash}" does not match Block 1 current_hash "${log1.current_hash}".`);
    }
    console.log('Check 2: Block 2 chains to Block 1 current_hash.');

    // Check link 2 -> 3
    if (log3.previous_hash !== log2.current_hash) {
      throw new Error(`Chain broken. Block 3 previous_hash "${log3.previous_hash}" does not match Block 2 current_hash "${log2.current_hash}".`);
    }
    console.log('Check 3: Block 3 chains to Block 2 current_hash.');

    // 3. Verify Deterministic hashing
    console.log('\nVerifying hash payloads deterministically...');

    const payload = [
      log2.previous_hash,
      log2.user_id,
      log2.session_id,
      log2.endpoint,
      JSON.stringify(log2.request_body),
      JSON.stringify(log2.response_body),
      new Date(log2.timestamp).toISOString()
    ].join('|');

    const expectedHash = crypto.createHash('sha256').update(payload).digest('hex');
    if (expectedHash !== log2.current_hash) {
      throw new Error(`Hash mismatch. Expected "${expectedHash}" but got "${log2.current_hash}".`);
    }
    console.log('Check 4: deterministic payload validation verified.');

    // 4. Test mutation constraints (immutable ledger)
    console.log('\nTesting immutable append-only constraints...');

    try {
      log2.response_time_ms = 999;
      await log2.save();
      throw new Error('FAIL: Mutation was allowed!');
    } catch (err: any) {
      if (err.message.includes('immutable append-only records')) {
        console.log('Check 5: blocked save() mutation on active block.');
      } else {
        throw err;
      }
    }

    try {
      await AuditLog.updateOne({ _id: log2._id }, { user_id: 'hacker' });
      throw new Error('FAIL: updateOne mutation was allowed!');
    } catch (err: any) {
      if (err.message.includes('immutable append-only records')) {
        console.log('Check 6: blocked query-level updateOne() mutation.');
      } else {
        throw err;
      }
    }

    try {
      await AuditLog.deleteOne({ _id: log2._id });
      throw new Error('FAIL: deleteOne operation was allowed!');
    } catch (err: any) {
      if (err.message.includes('immutable append-only records')) {
        console.log('Check 7: blocked query-level deleteOne() mutation.');
      } else {
        throw err;
      }
    }

    console.log('\nAll cryptographic ledger chain integrity tests passed.\n');

  } catch (err: any) {
    console.error('Integrity test suite failed:', err.message);
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB.');
  }
}

testLedger();
