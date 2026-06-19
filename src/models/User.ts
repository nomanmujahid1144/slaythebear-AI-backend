import { Schema, model, Model } from 'mongoose';
import { IUserDocument } from '../types';

const UserSchema = new Schema<IUserDocument>(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    username: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    password_hash: {
      type: String,
      required: true,
    },
    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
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

// Programmatic defense: block any PII leaks or prohibited fields
UserSchema.pre('save', function (next) {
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

export const User: Model<IUserDocument> = model<IUserDocument>('User', UserSchema);
export default User;
