import { Schema, model, Model } from 'mongoose';
import { IXPLedgerDocument } from '../types';

const XPLedgerSchema = new Schema<IXPLedgerDocument>(
  {
    user_id: {
      type: String,
      required: true,
      index: true,
    },
    amount: {
      type: Number,
      required: true,
    },
    reason: {
      type: String,
      required: true,
    },
    quiz_id: {
      type: String,
      required: false,
      index: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
      required: true,
      index: true,
    },
  },
  {
    timestamps: false,
    versionKey: false,
  }
);

XPLedgerSchema.index(
  { user_id: 1, quiz_id: 1 },
  { unique: true, partialFilterExpression: { quiz_id: { $type: "string" } } }
);

// --- Append-Only Security Middleware & Hooks ---
// Prevent modifications of existing ledger entries via save()
XPLedgerSchema.pre('save', function (this: IXPLedgerDocument, next: (err?: Error) => void) {
  if (!this.isNew) {
    return next(new Error('XP Ledger entries are immutable append-only records and cannot be updated.'));
  }
  next();
});

// Block all update, replace, and delete operations programmatically at the query level
const blockMutations = function (this: unknown, next: (err?: Error) => void): void {
  next(new Error('XP Ledger entries are immutable append-only records and cannot be modified or deleted.'));
};

XPLedgerSchema.pre('updateOne', blockMutations);
XPLedgerSchema.pre('updateMany', blockMutations);
XPLedgerSchema.pre('replaceOne', blockMutations);
XPLedgerSchema.pre('deleteOne', blockMutations);
XPLedgerSchema.pre('deleteMany', blockMutations);
XPLedgerSchema.pre('findOneAndReplace', blockMutations);
XPLedgerSchema.pre('findOneAndUpdate', blockMutations);
XPLedgerSchema.pre('findOneAndDelete', blockMutations);

export const XPLedger: Model<IXPLedgerDocument> = model<IXPLedgerDocument>('XPLedger', XPLedgerSchema);
export default XPLedger;
