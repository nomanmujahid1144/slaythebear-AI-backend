import { Schema, model, Model } from 'mongoose';
import { IBadgeDocument } from '../types';

const BadgeSchema = new Schema<IBadgeDocument>(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
    },
    description: {
      type: String,
      required: true,
    },
    xp_threshold: {
      type: Number,
      required: true,
    },
    icon_url: {
      type: String,
      required: true,
    },
  },
  {
    timestamps: false,
    versionKey: false,
  }
);

export const Badge: Model<IBadgeDocument> = model<IBadgeDocument>('Badge', BadgeSchema);
export default Badge;
