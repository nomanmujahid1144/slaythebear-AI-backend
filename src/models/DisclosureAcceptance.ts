import mongoose, { Document, Schema } from 'mongoose';

export interface IDisclosureAcceptance extends Document {
  user_id: string;
  disclosure_version: string;
  accepted_at: Date;
  ip_address: string;
  user_agent: string;
}

const DisclosureAcceptanceSchema = new Schema<IDisclosureAcceptance>({
  user_id: { type: String, required: true },
  disclosure_version: { type: String, required: true },
  accepted_at: { type: Date, default: Date.now },
  ip_address: { type: String, required: true },
  user_agent: { type: String, required: true },
});

DisclosureAcceptanceSchema.index({ user_id: 1, disclosure_version: 1 }, { unique: true });

export const DisclosureAcceptance = mongoose.model<IDisclosureAcceptance>('DisclosureAcceptance', DisclosureAcceptanceSchema);
