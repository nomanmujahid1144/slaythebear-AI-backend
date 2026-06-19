import mongoose from 'mongoose';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { AuditLog } from '../src/models/AuditLog';
import { Level } from '../src/models/Level';
import { Lesson } from '../src/models/Lesson';
import { decrypt } from '../src/utils/crypto';

dotenv.config();

const MONGO_URI = process.env.DRILL_MONGO_URL || 'mongodb://127.0.0.1:27017/slaythebear_drill';

// Fallback decrypt that tries current env keys, test suite keys, and key rotation test keys
function safeDecrypt(payload: string): any {
  if (typeof payload !== 'string' || !payload.includes(':')) {
    return payload; // Already decrypted or plain
  }

  // Keys to try, newest version first. The drill DB is a restore of production
  // data, so it was encrypted with whatever keys are configured in the
  // environment. Never hardcode keys here — set them via .env / env vars.
  const candidateKeys = [
    process.env.AUDIT_LOG_ENCRYPTION_KEY_V2,
    process.env.AUDIT_LOG_ENCRYPTION_KEY_V1,
    process.env.AUDIT_LOG_ENCRYPTION_KEY,
  ].filter((k): k is string => typeof k === 'string' && k.length >= 32);

  const originalConsoleError = console.error;
  console.error = () => {}; // Suppress decryption noise for candidate tries

  try {
    for (const key of candidateKeys) {
      try {
        const decrypted = decrypt(payload, key);
        // If decryption succeeded, the output won't have the error key from utility failure catch
        if (decrypted && typeof decrypted === 'object' && !('error' in decrypted)) {
          return decrypted;
        }
        if (typeof decrypted === 'string' && !decrypted.includes('error')) {
          return decrypted;
        }
      } catch (err) {
        // Try next key
      }
    }
  } finally {
    console.error = originalConsoleError; // Restore original console.error
  }

  // Log debug information to help pinpoint why it failed
  console.warn(`[DEBUG] Decryption failed for payload starting with: "${payload.substring(0, 80)}..."`);
  console.warn(`[DEBUG] Tried ${candidateKeys.length} candidate keys:`, candidateKeys.map(k => `${k.substring(0, 6)}...`));

  // Return fallback if all fail
  return { error: 'Decryption failed for all candidate keys.' };
}

async function runDrillVerification() {
  console.log('=====================================================================');
  console.log('🧪 AUTOMATED BACKUP RESTORE DRILL VERIFICATION SUITE');
  console.log(`📡 Connecting to target drill database: ${MONGO_URI}`);
  console.log('=====================================================================\n');

  try {
    await mongoose.connect(MONGO_URI);
    console.log('🟢 Connected to MongoDB.');

    // 1. Validate Core Data Collections Presence
    const levelsCount = await Level.countDocuments();
    const lessonsCount = await Lesson.countDocuments();
    console.log(`📊 DB Stats - Levels: ${levelsCount}, Lessons: ${lessonsCount}`);

    if (levelsCount === 0 || lessonsCount === 0) {
      throw new Error('❌ Drill verification failed: Seed collections (levels/lessons) are empty.');
    }
    console.log('✅ Collections verification passed.');

    // 2. Validate Cryptographic Ledger Chain Integrity
    // Use .lean() to prevent automatic decryption in schema hooks
    const logs = await AuditLog.find({}, {
      _id: 1,
      user_id: 1,
      session_id: 1,
      endpoint: 1,
      previous_hash: 1,
      current_hash: 1,
      timestamp: 1
    }).sort({ timestamp: 1 }).lean();

    if (logs.length === 0) {
      console.log('ℹ️ Ledger is empty (no user interactions logged). Chain validation skipped.');
      console.log('\n🎉 RESTORE DRILL INTEGRITY CHECK PASSED SUCCESFULLY!');
      return;
    }

    console.log(`🔗 Verifying cryptographic chain link consistency for ${logs.length} blocks...`);
    const genesisHash = 'slay-the-bear-genesis-block-hash-00000000000000000000000000000000';
    const seenHashes = new Set<string>([genesisHash]);
    const deferredLogs = new Map<string, any[]>();

    const resolveDeferred = (parentHash: string) => {
      const list = deferredLogs.get(parentHash);
      if (!list) return;
      deferredLogs.delete(parentHash);
      for (const log of list) {
        seenHashes.add(log.current_hash);
        resolveDeferred(log.current_hash);
      }
    };

    for (let i = 0; i < logs.length; i++) {
      const log = logs[i];
      if (!log.current_hash) continue;
      const parentHash = log.previous_hash || genesisHash;

      if (seenHashes.has(parentHash)) {
        seenHashes.add(log.current_hash);
        resolveDeferred(log.current_hash);
      } else {
        if (!deferredLogs.has(parentHash)) {
          deferredLogs.set(parentHash, []);
        }
        deferredLogs.get(parentHash)!.push({ ...log, originalIndex: i });
      }
    }

    if (deferredLogs.size > 0) {
      let firstDeferredLog: any = null;
      for (const list of deferredLogs.values()) {
        for (const log of list) {
          if (firstDeferredLog === null || log.originalIndex < firstDeferredLog.originalIndex) {
            firstDeferredLog = log;
          }
        }
      }
      throw new Error(`❌ Chain broken! Link mismatch at block index ${firstDeferredLog?.originalIndex}. previous_hash points to missing block.`);
    }
    console.log('✅ Cryptographic hash linkage check passed.');

    // 3. Perform Deep Payload Recalculation Check for Last 50 Blocks
    console.log('🧪 Checking deterministic hash recalculation for tail blocks...');
    const hashedLogs = logs.filter(l => !!l.current_hash);
    const checkCount = Math.min(hashedLogs.length, 50);
    const recentHashedHeaders = hashedLogs.slice(-checkCount);
    const idsToFetch = recentHashedHeaders.map(l => l._id);
    
    // Fetch full records with .lean() to prevent automatic decryption
    const fullLogs = await AuditLog.find({ _id: { $in: idsToFetch } }).lean();
    const fullLogsMap = new Map(fullLogs.map(l => [l._id.toString(), l]));

    for (const header of recentHashedHeaders) {
      const fullLog = fullLogsMap.get(header._id.toString());
      if (!fullLog) continue;

      const blockPrevHash = fullLog.previous_hash || genesisHash;
      
      // Decrypt request & response body manually with candidate keys fallback
      const decryptedRequest = safeDecrypt(fullLog.request_body as unknown as string);
      const decryptedResponse = safeDecrypt(fullLog.response_body as unknown as string);

      if (decryptedRequest && typeof decryptedRequest === 'object' && 'error' in decryptedRequest) {
        throw new Error(`❌ Decryption failed for block with hash ${fullLog.current_hash?.substring(0, 8)}... - unable to verify hash without secret key.`);
      }

      const hashPayload = [
        blockPrevHash,
        fullLog.user_id,
        fullLog.session_id,
        fullLog.endpoint,
        JSON.stringify(decryptedRequest || {}),
        JSON.stringify(decryptedResponse || {}),
        fullLog.timestamp ? new Date(fullLog.timestamp).toISOString() : new Date().toISOString(),
      ].join('|');

      const expectedHash = crypto.createHash('sha256').update(hashPayload).digest('hex');
      if (fullLog.current_hash !== expectedHash) {
        throw new Error(`❌ Hash mismatch! Expected "${expectedHash}" but database stored "${fullLog.current_hash}". Data has been modified at rest.`);
      }
    }

    console.log('✅ Deep payload hash verification passed.');
    console.log('\n🎉 RESTORE DRILL INTEGRITY CHECK PASSED SUCCESFULLY!');

  } catch (error: any) {
    console.error('\n🚨 RESTORE DRILL INTEGRITY CHECK FAILED:', error.message);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    console.log('🔌 Disconnected from MongoDB.');
  }
}

runDrillVerification();
