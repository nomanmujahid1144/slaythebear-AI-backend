import { Schema, model, Model } from 'mongoose';
import { IUserProgressDocument } from '../types';

const UserProgressSchema = new Schema<IUserProgressDocument>(
  {
    user_id: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    xp: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    streak: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    last_active: {
      type: Date,
      default: Date.now,
      required: true,
    },
    badges: {
      type: [String],
      default: [],
    },
    completed_lessons: {
      type: [String],
      default: [],
    },
    current_module: {
      type: String,
      default: 'getting-started',
      required: true,
    },
    current_level: {
      type: String,
      enum: ['Beginner', 'Intermediate', 'Advanced', 'Expert'],
      default: 'Beginner',
      required: true,
    },
    language: {
      type: String,
      default: 'en',
      required: true,
    },
  },
  {
    timestamps: {
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
    versionKey: false,
  }
);

// Programmatic defense: block accidental saving of PII or brokerage fields
UserProgressSchema.index({ xp: -1 });
UserProgressSchema.pre('save', function (next) {
  const disallowedFields = [
    'income',
    'salary',
    'earnings',
    'debts',
    'loans',
    'balances',
    'portfolio',
    'holdings',
    'positions',
    'trades',
    'risk_tolerance',
    'investment_preferences',
    'ssn',
    'credit_card',
    'account_number',
    'tradier',
  ];

  const schemaKeys = Object.keys(this.toObject());
  for (const key of schemaKeys) {
    if (disallowedFields.some((disallowed) => key.toLowerCase().includes(disallowed))) {
      return next(new Error(`Security Violation: Field '${key}' contains prohibited data and violates the compliance architecture.`));
    }
  }
  next();
});

export const UserProgress: Model<IUserProgressDocument> = model<IUserProgressDocument>('UserProgress', UserProgressSchema);
export default UserProgress;
