import mongoose, { Document, Schema } from 'mongoose';

export interface IDailyChallenge extends Document {
  user_id: string;
  date: string;
  question: {
    question_text: string;
    options: string[];
    correct_index: number;
    explanation: string;
    source_lesson: string;
    topic: string;
  };
  answered: boolean;
  selected_index: number | null;
  is_correct: boolean | null;
  xp_earned: number;
  completed_at: Date | null;
}

const DailyChallengeSchema = new Schema<IDailyChallenge>({
  user_id: { type: String, required: true },
  date: { type: String, required: true },
  question: {
    question_text: { type: String, required: true },
    options: [{ type: String, required: true }],
    correct_index: { type: Number, required: true },
    explanation: { type: String, required: true },
    source_lesson: { type: String, required: true },
    topic: { type: String, required: true },
  },
  answered: { type: Boolean, default: false },
  selected_index: { type: Number, default: null },
  is_correct: { type: Boolean, default: null },
  xp_earned: { type: Number, default: 0 },
  completed_at: { type: Date, default: null },
});

DailyChallengeSchema.index({ user_id: 1, date: 1 }, { unique: true });

export const DailyChallenge = mongoose.model<IDailyChallenge>('DailyChallenge', DailyChallengeSchema);
