import { Schema, model, Model } from 'mongoose';
import { IDisclosureDocument } from '../types';

const DisclosureSchema = new Schema<IDisclosureDocument>(
  {
    disclosure_version: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    text: {
      type: String,
      required: true,
    },
    active: {
      type: Boolean,
      default: true,
      required: true,
      index: true,
    },
    created_at: {
      type: Date,
      default: Date.now,
      required: true,
    },
  },
  {
    timestamps: false,
    versionKey: false,
  }
);

export const Disclosure: Model<IDisclosureDocument> = model<IDisclosureDocument>('Disclosure', DisclosureSchema);
export default Disclosure;
