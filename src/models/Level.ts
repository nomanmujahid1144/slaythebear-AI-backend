import { Schema, model, Model } from 'mongoose';
import { ILevelDocument } from '../types';

const LevelSchema = new Schema<ILevelDocument>(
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
    order: {
      type: Number,
      required: true,
    },
  },
  {
    timestamps: false,
    versionKey: false,
  }
);

export const Level: Model<ILevelDocument> = model<ILevelDocument>('Level', LevelSchema);
export default Level;
