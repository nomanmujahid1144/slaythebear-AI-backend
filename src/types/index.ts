import { Document } from 'mongoose';

// --- Disclosure Interface ---
export interface IDisclosure {
  disclosure_version: string;
  text: string;
  active: boolean;
  created_at: Date;
}

export interface IDisclosureDocument extends IDisclosure, Document {}

// --- Guardrail Decisions Interface ---
export interface IGuardrailDecisions {
  rules_checked: string[];
  rules_fired: string[];
  blocked: boolean;
}

// --- AuditLog Interface (Append-only, 7-year retention) ---
export interface IAuditLog {
  user_id: string;
  session_id: string;
  endpoint: string;
  request_body: Record<string, unknown>;
  response_body: Record<string, unknown>;
  prompt_version: string;
  model_version: string;
  system_prompt_hash: string;
  guardrail_decisions: IGuardrailDecisions;
  disclosure_version: string;
  language: string;
  timestamp: Date;
  response_time_ms: number;
  cached: boolean;
  previous_hash?: string;
  current_hash?: string;
  // Monotonic, unique ledger position. Backed by a unique index so two
  // concurrent inserts can never chain to the same parent (fork prevention).
  sequence_number?: number;
}

export interface IAuditLogDocument extends IAuditLog, Document {}

// --- UserProgress Interface (Constrained Memory Schema) ---
export type UserLevel = 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';

export interface IUserProgress {
  user_id: string;
  xp: number;
  streak: number;
  last_active: Date;
  badges: string[];
  completed_lessons: string[];
  current_module: string;
  current_level: UserLevel;
  language: string;
  created_at: Date;
  updated_at: Date;
}

export interface IUserProgressDocument extends IUserProgress, Document {}

// --- Quiz Question Interface ---
export interface IQuizQuestion {
  id: string;
  question: string;
  options: [string, string, string, string]; // exactly 4 options
  correct_index: number; // 0-3
  explanation: string;
  difficulty: string;
  topic: string;
}

// --- Quiz Interface ---
export interface IQuiz {
  quiz_id: string;
  topic: string;
  level: string;
  difficulty: string;
  questions: IQuizQuestion[];
  created_for: string; // user_id
  created_at: Date;
}

export interface IQuizDocument extends IQuiz, Document {}

// --- Quiz Attempt Question Answer Interface ---
export interface IQuizAttemptAnswer {
  question_id: string;
  selected_index: number;
  correct: boolean;
}

// --- Quiz Attempt Interface ---
export interface IQuizAttempt {
  user_id: string;
  quiz_id: string;
  answers: IQuizAttemptAnswer[];
  score: number;
  xp_earned: number;
  passed: boolean;
  timestamp: Date;
}

export interface IQuizAttemptDocument extends IQuizAttempt, Document {}

// --- XPLedger Interface (Append-only) ---
export interface IXPLedger {
  user_id: string;
  amount: number;
  reason: string;
  quiz_id?: string;
  timestamp: Date;
}

export interface IXPLedgerDocument extends IXPLedger, Document {}

// --- Curriculum Levels Interface ---
export interface ILevel {
  slug: string;
  title: string;
  description: string;
  order: number;
}
export interface ILevelDocument extends ILevel, Document {}

// --- Badges Interface ---
export interface IBadge {
  slug: string;
  title: string;
  description: string;
  xp_threshold: number;
  icon_url: string;
}
export interface IBadgeDocument extends IBadge, Document {}

// --- Curriculum Modules Interface ---
export interface IModule {
  slug: string;
  level_slug: string;
  title: string;
  description: string;
  order: number;
}
export interface IModuleDocument extends IModule, Document {}

// --- Curriculum Lessons Interface ---
export interface ILesson {
  slug: string;
  module_slug: string;
  level: string;
  title: string;
  order: number;
  topics: string[];
  xp_reward: number;
  estimated_minutes: number;
  version: string;
  sources: {
    primary: string;
    secondary?: string;
    reference?: string;
  };
  content: {
    introduction: string;
    key_concepts: Array<{
      title: string;
      body: string;
    }>;
    did_you_know?: string;
    finley_quote?: string;
    summary: string;
  };
  language: string; // "en" | "es"
}
export interface ILessonDocument extends ILesson, Document {}

// --- User Interface ---
export interface IUser {
  email: string;
  username: string;
  password_hash: string;
  role: 'user' | 'admin';
  created_at: Date;
  updated_at: Date;
}

export interface IUserDocument extends IUser, Document {}
