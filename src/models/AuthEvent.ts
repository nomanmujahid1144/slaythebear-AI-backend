import { Schema, model, Model, Document } from 'mongoose';

export type AuthEventType =
  | 'login_success'
  | 'login_failed'
  | 'logout'
  | 'logout_all'
  | 'register'
  | 'lockout';

export interface IAuthEvent {
  event_type: AuthEventType;
  identity: string; // email/username supplied by the client
  user_id?: string; // resolved username, set on success
  ip?: string;
  user_agent?: string;
  reason?: string;
  created_at?: Date;
}

export interface IAuthEventDocument extends IAuthEvent, Document {}

const AuthEventSchema = new Schema<IAuthEventDocument>(
  {
    event_type: {
      type: String,
      required: true,
      enum: ['login_success', 'login_failed', 'logout', 'logout_all', 'register', 'lockout'],
    },
    identity: { type: String, required: true },
    user_id: { type: String },
    ip: { type: String },
    user_agent: { type: String },
    reason: { type: String },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: false },
    versionKey: false,
  }
);

// Query patterns for anomaly detection: by account, by source IP, by event type.
AuthEventSchema.index({ identity: 1, created_at: -1 });
AuthEventSchema.index({ ip: 1, created_at: -1 });
AuthEventSchema.index({ event_type: 1, created_at: -1 });

export const AuthEvent: Model<IAuthEventDocument> = model<IAuthEventDocument>('AuthEvent', AuthEventSchema);
export default AuthEvent;
