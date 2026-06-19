import { Schema, model, Model } from 'mongoose';
import { ILessonDocument } from '../types';

const LessonSchema = new Schema<ILessonDocument>(
  {
    slug: {
      type: String,
      required: true,
      index: true,
    },
    module_slug: {
      type: String,
      required: true,
      index: true,
    },
    level: {
      type: String,
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
    },
    order: {
      type: Number,
      required: true,
    },
    topics: {
      type: [String],
      required: true,
    },
    xp_reward: {
      type: Number,
      required: true,
    },
    estimated_minutes: {
      type: Number,
      required: true,
    },
    version: {
      type: String,
      required: true,
    },
    sources: {
      primary: { type: String, required: true },
      secondary: { type: String },
      reference: { type: String },
    },
    content: {
      introduction: { type: String, required: true },
      key_concepts: [
        {
          title: { type: String, required: true },
          body: { type: String, required: true },
        },
      ],
      did_you_know: { type: String },
      finley_quote: { type: String },
      summary: { type: String, required: true },
    },
    language: {
      type: String,
      required: true,
      index: true,
      default: 'en',
    },
  },
  {
    timestamps: false,
    versionKey: false,
  }
);

// Compound index to ensure uniqueness per slug + language (e.g. building-a-budget in en and es)
LessonSchema.index({ slug: 1, language: 1 }, { unique: true });

export const Lesson: Model<ILessonDocument> = model<ILessonDocument>('Lesson', LessonSchema);
export default Lesson;
