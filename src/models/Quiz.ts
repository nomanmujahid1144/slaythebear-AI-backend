import { Schema, model, Model } from 'mongoose';
import { IQuizDocument } from '../types';

const QuizQuestionSchema = new Schema(
  {
    id: {
      type: String,
      required: true,
    },
    question: {
      type: String,
      required: true,
    },
    options: {
      type: [String],
      required: true,
      validate: {
        validator: function (optionsArray: string[]): boolean {
          return optionsArray.length === 4;
        },
        message: 'A quiz question must have exactly 4 options.',
      },
    },
    correct_index: {
      type: Number,
      required: true,
      min: 0,
      max: 3,
    },
    explanation: {
      type: String,
      required: true,
    },
    difficulty: {
      type: String,
      required: true,
    },
    topic: {
      type: String,
      required: true,
    },
  },
  { _id: false }
);

const QuizSchema = new Schema<IQuizDocument>(
  {
    quiz_id: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    topic: {
      type: String,
      required: true,
      index: true,
    },
    level: {
      type: String,
      required: true,
    },
    difficulty: {
      type: String,
      required: true,
    },
    questions: {
      type: [QuizQuestionSchema],
      required: true,
    },
    created_for: {
      type: String,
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

export const Quiz: Model<IQuizDocument> = model<IQuizDocument>('Quiz', QuizSchema);
export default Quiz;
