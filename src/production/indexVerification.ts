import mongoose from 'mongoose';
import AuditLog from '../models/AuditLog';
import XPLedger from '../models/XPLedger';
import Quiz from '../models/Quiz';
import MarketQuote from '../models/MarketQuote';
import UserProgress from '../models/UserProgress';
import { SimulatorAccount } from '../models/SimulatorAccount';
import Disclosure from '../models/Disclosure';

/**
 * Safely ensures an index on a Mongoose model collection, catching any duplicate/conflicting index warnings.
 */
const ensureIndex = async (model: any, indexSpec: any, indexOptions?: any): Promise<void> => {
  try {
    await model.collection.createIndex(indexSpec, indexOptions);
  } catch (err: any) {
    console.warn(`[INDEXING-WARN] Index check skipped/warning on collection "${model.collection.name}":`, err.message || err);
  }
};

/**
 * Verifies and establishes compound indexes on all key query paths when enabled.
 */
export const verifyMongoIndexes = async (): Promise<void> => {
  if (process.env.MONGO_INDEXING_ENABLED !== 'true') {
    console.log('[INDEXING] MongoDB index verification is disabled via environment variables.');
    return;
  }

  console.log('[INDEXING] Starting MongoDB index verification & compound index creation...');

  const db = mongoose.connection.db;
  if (!db) {
    console.error('[INDEXING-ERROR] Database connection is not fully initialized. Index verification aborted.');
    return;
  }

  // 1. AuditLog: optimize compound queries by user_id and reverse chronological order
  console.log('[INDEXING] Ensuring compound index for AuditLog: { user_id: 1, timestamp: -1 }');
  await ensureIndex(AuditLog, { user_id: 1, timestamp: -1 });
  await ensureIndex(AuditLog, { timestamp: -1, _id: -1 });

  // 2. XPLedger: optimize user ledger lookups
  console.log('[INDEXING] Ensuring compound index for XPLedger: { user_id: 1, timestamp: -1 }');
  await ensureIndex(XPLedger, { user_id: 1, timestamp: -1 });
  await ensureIndex(XPLedger, { user_id: 1, quiz_id: 1 }, { unique: true, partialFilterExpression: { quiz_id: { $type: "string" } } });

  // 3. Quiz: optimize quiz_id lookup
  console.log('[INDEXING] Ensuring index for Quiz: { quiz_id: 1 }');
  await ensureIndex(Quiz, { quiz_id: 1 });

  // 4. MarketQuote: optimize symbol index
  console.log('[INDEXING] Ensuring index for MarketQuote: { symbol: 1 }');
  await ensureIndex(MarketQuote, { symbol: 1 });

  // 5. UserProgress: optimize user progress mapping
  console.log('[INDEXING] Ensuring index for UserProgress: { user_id: 1 }');
  await ensureIndex(UserProgress, { user_id: 1 });

  // 6. SimulatorAccount: optimize user_id mapping
  console.log('[INDEXING] Ensuring index for SimulatorAccount: { user_id: 1 }');
  await ensureIndex(SimulatorAccount, { user_id: 1 });

  // 7. Disclosure: optimize compound index for fetching most recent active disclosure
  console.log('[INDEXING] Ensuring compound index for Disclosure: { active: 1, created_at: -1 }');
  await ensureIndex(Disclosure, { active: 1, created_at: -1 });

  console.log('[INDEXING] MongoDB compound index verification completed.');
};

export default verifyMongoIndexes;
