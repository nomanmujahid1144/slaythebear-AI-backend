import { Schema, model, Model } from 'mongoose';
import { IAuditLogDocument } from '../types';
import crypto from 'crypto';
import { encryptAsync, decrypt } from '../utils/crypto';

const AuditLogSchema = new Schema<IAuditLogDocument>(
  {
    user_id: {
      type: String,
      required: true,
      index: true,
    },
    session_id: {
      type: String,
      required: true,
    },
    endpoint: {
      type: String,
      required: true,
    },
    request_body: {
      type: Schema.Types.Mixed,
      required: true,
    },
    response_body: {
      type: Schema.Types.Mixed,
      required: true,
    },
    prompt_version: {
      type: String,
      required: true,
    },
    model_version: {
      type: String,
      required: true,
    },
    system_prompt_hash: {
      type: String,
      required: true,
    },
    guardrail_decisions: {
      rules_checked: {
        type: [String],
        default: [],
      },
      rules_fired: {
        type: [String],
        default: [],
      },
      blocked: {
        type: Boolean,
        default: false,
        required: true,
      },
    },
    disclosure_version: {
      type: String,
      required: true,
    },
    language: {
      type: String,
      required: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
      required: true,
    },
    response_time_ms: {
      type: Number,
      required: true,
    },
    cached: {
      type: Boolean,
      default: false,
      required: true,
    },
    previous_hash: {
      type: String,
      required: false,
    },
    current_hash: {
      type: String,
      required: false,
    },
    // Monotonic ledger position. The unique index (declared below) is what
    // actually prevents chain forks: two concurrent inserts that compute the
    // same next sequence cannot both commit — the loser gets a duplicate-key
    // error and is retried by its writer against the now-advanced tip.
    sequence_number: {
      type: Number,
      required: false,
    },
  },
  {
    // No automatic timestamps (we use custom 'timestamp' field)
    timestamps: false,
    versionKey: false,
  }
);

// --- Append-Only Security Middleware & Hooks ---
// Prevent modifications of existing logs via save() and generate cryptographic hashes
AuditLogSchema.pre('save', async function (this: IAuditLogDocument, next: (err?: Error) => void) {
  if (!this.isNew) {
    return next(new Error('Audit logs are immutable append-only records and cannot be updated.'));
  }

  try {
    // 1. Query the latest sequenced ledger tip in a single operation to prevent race conditions/phantom reads.
    const lastLog = await (this.constructor as Model<IAuditLogDocument>)
      .findOne({ sequence_number: { $ne: null } })
      .sort({ sequence_number: -1 });

    let prevHash = 'slay-the-bear-genesis-block-hash-00000000000000000000000000000000';
    let nextSequence = 1;

    if (lastLog) {
      prevHash = lastLog.current_hash || prevHash;
      nextSequence = (lastLog.sequence_number || 0) + 1;
    } else {
      // Fallback for backward-compatibility if only unsequenced legacy logs exist
      const legacyLog = await (this.constructor as Model<IAuditLogDocument>)
        .findOne()
        .sort({ timestamp: -1, _id: -1 });
      if (legacyLog && legacyLog.current_hash) {
        prevHash = legacyLog.current_hash;
      }
    }

    this.previous_hash = prevHash;
    this.sequence_number = nextSequence;

    // Build unique block data payload for deterministic hashing (unchanged field set)
    const hashPayload = [
      prevHash,
      this.user_id,
      this.session_id,
      this.endpoint,
      JSON.stringify(this.request_body || {}),
      JSON.stringify(this.response_body || {}),
      this.timestamp ? new Date(this.timestamp).toISOString() : new Date().toISOString(),
    ].join('|');

    const hash = crypto.createHash('sha256').update(hashPayload).digest('hex');
    this.current_hash = hash;

    // 2. Perform AES-256-GCM encryption-at-rest on plain request and response payloads.
    //    Uses the non-blocking (threadpool) variant so the 100k-iteration PBKDF2
    //    derivation does not stall the event loop on the audit write path.
    this.request_body = (await encryptAsync(this.request_body)) as any;
    this.response_body = (await encryptAsync(this.response_body)) as any;

    console.log(`[LEDGER] Block #${nextSequence} chained. Current: ${hash.substring(0, 8)}... linked to previous: ${prevHash.substring(0, 8)}...`);
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error('[LEDGER] Failed to chain cryptographic audit log block.', errorMessage);
    return next(err instanceof Error ? err : new Error(errorMessage));
  }

  next();
});

// Decrypt payloads automatically on retrieval (post-init) and after insertion (post-save)
const decryptDocPayloads = (doc: any) => {
  if (doc) {
    if (typeof doc.request_body === 'string' && doc.request_body.length > 0) {
      doc.request_body = decrypt(doc.request_body);
    }
    if (typeof doc.response_body === 'string' && doc.response_body.length > 0) {
      doc.response_body = decrypt(doc.response_body);
    }
  }
};

AuditLogSchema.post('init', decryptDocPayloads);
AuditLogSchema.post('save', decryptDocPayloads);

// Block all update, replace, and delete operations programmatically at the query level
const blockMutations = function (this: unknown, next: (err?: Error) => void): void {
  next(new Error('Audit logs are immutable append-only records and cannot be modified or deleted.'));
};

AuditLogSchema.pre('updateOne', blockMutations);
AuditLogSchema.pre('updateMany', blockMutations);
AuditLogSchema.pre('replaceOne', blockMutations);
AuditLogSchema.pre('deleteOne', blockMutations);
AuditLogSchema.pre('deleteMany', blockMutations);
AuditLogSchema.pre('findOneAndReplace', blockMutations);
AuditLogSchema.pre('findOneAndUpdate', blockMutations);
AuditLogSchema.pre('findOneAndDelete', blockMutations);

// Note: TTL index for 7 years retention (7 * 365 * 24 * 60 * 60 seconds)
AuditLogSchema.index({ timestamp: 1 }, { expireAfterSeconds: 220752000 });
AuditLogSchema.index({ previous_hash: 1 }, { sparse: true });
// Fork guard: no two blocks may occupy the same ledger position. Sparse so
// any pre-existing records without a sequence_number do not collide on null.
AuditLogSchema.index({ sequence_number: 1 }, { unique: true, sparse: true });

export const AuditLog: Model<IAuditLogDocument> = model<IAuditLogDocument>('AuditLog', AuditLogSchema);
export default AuditLog;
