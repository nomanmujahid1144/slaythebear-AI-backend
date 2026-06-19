import { Schema, model, Model } from 'mongoose';
import { IModuleDocument } from '../types';

const ModuleSchema = new Schema<IModuleDocument>(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    level_slug: {
      type: String,
      required: true,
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

export const ModuleModel: Model<IModuleDocument> = model<IModuleDocument>('Module', ModuleSchema);
export default ModuleModel;
