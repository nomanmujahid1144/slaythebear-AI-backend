import { Schema, model, Model } from 'mongoose';
import { IQuizAttemptDocument } from '../types';

const QuizAttemptAnswerSchema = new Schema(
  {
    question_id: {
      type: String,
      required: true,
    },
    selected_index: {
      type: Number,
      required: true,
      min: 0,
      max: 3,
    },
    correct: {
      type: Boolean,
      required: true,
    },
  },
  { _id: false }
);

const QuizAttemptSchema = new Schema<IQuizAttemptDocument>(
  {
    user_id: {
      type: String,
      required: true,
      index: true,
    },
    quiz_id: {
      type: String,
      required: true,
      index: true,
    },
    answers: {
      type: [QuizAttemptAnswerSchema],
      required: true,
    },
    score: {
      type: Number,
      required: true,
      min: 0,
    },
    xp_earned: {
      type: Number,
      required: true,
      min: 0,
    },
    passed: {
      type: Boolean,
      required: true,
    },
    timestamp: {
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

// Optimize query performance for analyzing user progress and quiz performance
QuizAttemptSchema.index({ user_id: 1, quiz_id: 1 });

export const QuizAttempt: Model<IQuizAttemptDocument> = model<IQuizAttemptDocument>('QuizAttempt', QuizAttemptSchema);
export default QuizAttempt;
