import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';

// Import Models
import { Level } from '../models/Level';
import { Lesson } from '../models/Lesson';
import { Quiz } from '../models/Quiz';
import { QuizAttempt } from '../models/QuizAttempt';
import { UserProgress } from '../models/UserProgress';
import { ModuleModel } from '../models/Module';
import { XPService } from '../services/xpService';

// Helper to map current_level string to numeric order
function getLevelOrder(levelName: string): number {
  switch (levelName.toLowerCase()) {
    case 'beginner': return 1;
    case 'intermediate': return 2;
    case 'advanced': return 3;
    case 'expert': return 4;
    case 'master': return 5;
    default: return 1;
  }
}

// The valid current_level enum values (UserProgress). The 'master' level slug
// has no enum value / no content, so it is never written as a current_level.
const VALID_LEVELS = ['Beginner', 'Intermediate', 'Advanced', 'Expert'];

/**
 * Server-side unlock check (sequential progression).
 *
 * A lesson is unlocked iff every lesson that PRECEDES it in the curriculum
 * sequence — ordered by (level.order, module.order, lesson.order) — is already
 * completed. This is computed from `completedLessons`, not from the
 * current_module / current_level pointers, so it can't be bypassed by stale or
 * corrupted progress state. An already-completed lesson is always allowed
 * (re-reading / idempotent re-completion). The very first lesson has no
 * prerequisites and is always unlocked.
 */
async function isLessonUnlocked(lesson: any, completedLessons: string[]): Promise<boolean> {
  const completed = new Set(completedLessons);
  if (completed.has(lesson.slug)) return true;

  const [modules, levels, enLessons] = await Promise.all([
    ModuleModel.find({}, { slug: 1, level_slug: 1, order: 1 }),
    Level.find({}, { slug: 1, order: 1 }),
    Lesson.find({ language: 'en' }, { slug: 1, module_slug: 1, order: 1 }),
  ]);

  const modOrder: Record<string, number> = {};
  const modLevel: Record<string, string> = {};
  for (const m of modules as any[]) { modOrder[m.slug] = m.order; modLevel[m.slug] = m.level_slug; }
  const lvlOrder: Record<string, number> = {};
  for (const l of levels as any[]) lvlOrder[l.slug] = l.order;

  // Sort key for a lesson: [levelOrder, moduleOrder, lessonOrder]. Unknown refs
  // sort last so a misconfigured lesson stays locked rather than wide open.
  const keyOf = (moduleSlug: string, order: number): [number, number, number] =>
    [lvlOrder[modLevel[moduleSlug]] ?? 999, modOrder[moduleSlug] ?? 999, order ?? 999];

  const [tLvl, tMod, tOrd] = keyOf(lesson.module_slug, lesson.order);

  for (const L of enLessons as any[]) {
    const [lLvl, lMod, lOrd] = keyOf(L.module_slug, L.order);
    const precedes =
      lLvl < tLvl ||
      (lLvl === tLvl && lMod < tMod) ||
      (lLvl === tLvl && lMod === tMod && lOrd < tOrd);
    if (precedes && !completed.has(L.slug)) return false; // a prerequisite is incomplete
  }
  return true;
}

/**
 * GET /api/levels
 * Fetch all levels along with their user-specific unlock status.
 */
export async function getLevels(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const user_id = req.user_id;
    if (!user_id) {
      res.status(401).json({ error: 'Unauthorized user context.' });
      return;
    }

    const levels = await Level.find().sort({ order: 1 });
    let progress = await UserProgress.findOne({ user_id });
    
    if (!progress) {
      // Create default progress if not found
      progress = await UserProgress.create({
        user_id,
        xp: 0,
        streak: 1,
        last_active: new Date(),
        badges: [],
        completed_lessons: [],
        current_module: 'money-management-fundamentals',
        current_level: 'Beginner',
        language: 'en'
      });
    }

    const currentOrder = getLevelOrder(progress.current_level);

    const levelsWithUnlock = levels.map((lvl) => {
      const isUnlocked = lvl.order <= currentOrder || lvl.slug === 'beginner';
      return {
        slug: lvl.slug,
        title: lvl.title,
        description: lvl.description,
        order: lvl.order,
        unlocked: isUnlocked,
      };
    });

    res.json({ levels: levelsWithUnlock });
  } catch (error: any) {
    console.error('[CURRICULUM] Error fetching levels:', error);
    res.status(500).json({ error: 'Internal server error while fetching levels.' });
  }
}

/**
 * GET /api/levels/:level/modules
 * Fetch modules matching the level with lesson counts and completion percentages.
 */
export async function getModules(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { level } = req.params;
    const user_id = req.user_id;

    if (!user_id) {
      res.status(401).json({ error: 'Unauthorized user context.' });
      return;
    }

    const modules = await ModuleModel.find({ level_slug: level }).sort({ order: 1 });
    const progress = await UserProgress.findOne({ user_id });
    const completedLessons = progress ? progress.completed_lessons : [];

    const modulesWithProgress = await Promise.all(
      modules.map(async (mod) => {
        // Count total lessons inside this module
        const totalLessons = await Lesson.countDocuments({ module_slug: mod.slug });
        
        // Find lessons in this module that the user has completed
        const lessons = await Lesson.find({ module_slug: mod.slug });
        const completedCount = lessons.filter(l => completedLessons.includes(l.slug)).length;

        const completionPercentage = totalLessons > 0 
          ? Math.round((completedCount / totalLessons) * 100) 
          : 0;

        return {
          slug: mod.slug,
          level_slug: mod.level_slug,
          title: mod.title,
          description: mod.description,
          order: mod.order,
          total_lessons: totalLessons,
          completed_lessons: completedCount,
          completion_percentage: completionPercentage,
        };
      })
    );

    res.json({ modules: modulesWithProgress });
  } catch (error: any) {
    console.error('[CURRICULUM] Error fetching modules:', error);
    res.status(500).json({ error: 'Internal server error while fetching modules.' });
  }
}

/**
 * GET /api/modules/:module/lessons
 * Fetch all lessons within a module, tracking individual completion status.
 */
export async function getLessons(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { module: moduleSlug } = req.params;
    const user_id = req.user_id;

    if (!user_id) {
      res.status(401).json({ error: 'Unauthorized user context.' });
      return;
    }

    const lessons = await Lesson.find({ module_slug: moduleSlug }).sort({ order: 1 });
    const progress = await UserProgress.findOne({ user_id });
    const completedLessons = progress ? progress.completed_lessons : [];

    const lessonsWithStatus = lessons.map((les) => {
      const isCompleted = completedLessons.includes(les.slug);
      return {
        slug: les.slug,
        module_slug: les.module_slug,
        level: les.level,
        title: les.title,
        order: les.order,
        topics: les.topics,
        xp_reward: les.xp_reward,
        estimated_minutes: les.estimated_minutes,
        status: isCompleted ? 'complete' : 'not_started',
      };
    });

    res.json({ lessons: lessonsWithStatus });
  } catch (error: any) {
    console.error('[CURRICULUM] Error fetching lessons:', error);
    res.status(500).json({ error: 'Internal server error while fetching lessons.' });
  }
}

/**
 * GET /api/lessons/:slug
 * Fetch full content detail for a specific lesson with language fallback support.
 */
export async function getLesson(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { slug } = req.params;
    const language = ((res.locals?.cleanQuery || req.query).language as string) || 'en';

    // Find lesson matching slug and language
    let lesson = await Lesson.findOne({ slug, language });
    
    if (!lesson && language !== 'en') {
      // Fallback to English
      lesson = await Lesson.findOne({ slug, language: 'en' });
    }

    if (!lesson) {
      res.status(404).json({ error: `Lesson not found with slug: ${slug}` });
      return;
    }

    // Unlock enforcement: don't serve a locked (read-ahead) lesson's content.
    // The current frontier lesson and any completed lesson remain readable.
    const user_id = req.user_id;
    const progress = user_id ? await UserProgress.findOne({ user_id }) : null;
    if (!(await isLessonUnlocked(lesson, progress?.completed_lessons || []))) {
      res.status(403).json({
        error: 'This lesson is locked. Complete the preceding lessons first.',
        code: 40321,
      });
      return;
    }

    // Explicit DTO — return the lesson's content fields, not the raw Mongoose
    // document (no _id/__v or other internals).
    res.json({
      lesson: {
        slug: lesson.slug,
        module_slug: lesson.module_slug,
        level: lesson.level,
        title: lesson.title,
        order: lesson.order,
        topics: lesson.topics,
        xp_reward: lesson.xp_reward,
        estimated_minutes: lesson.estimated_minutes,
        version: lesson.version,
        sources: lesson.sources,
        content: lesson.content,
        language: lesson.language,
      },
    });
  } catch (error: any) {
    console.error('[CURRICULUM] Error fetching lesson:', error);
    res.status(500).json({ error: 'Internal server error while fetching lesson details.' });
  }
}

/**
 * POST /api/lessons/:slug/complete
 * Completes a lesson, awards XP, and auto-advances module/level when all lessons are done.
 */
export async function completeLesson(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { slug } = req.params;
    const user_id = req.user_id;

    if (!user_id) { res.status(401).json({ error: 'Unauthorized.' }); return; }

    // Find the EN version of the lesson (slug matches regardless of language)
    const lesson = await Lesson.findOne({ slug, language: 'en' }) || await Lesson.findOne({ slug });
    if (!lesson) { res.status(404).json({ error: `Lesson not found: ${slug}` }); return; }

    let progress = await UserProgress.findOne({ user_id });
    if (!progress) {
      progress = await UserProgress.create({
        user_id, xp: 0, streak: 1, last_active: new Date(),
        badges: [], completed_lessons: [],
        current_module: lesson.module_slug, current_level: 'Beginner', language: 'en'
      });
    }

    // Unlock enforcement: a lesson can only be completed once every preceding
    // lesson is done (already-completed lessons re-complete idempotently).
    if (!(await isLessonUnlocked(lesson, progress.completed_lessons))) {
      res.status(403).json({
        error: 'This lesson is locked. Complete the preceding lessons first.',
        code: 40320,
      });
      return;
    }

    // Idempotent & Atomic — only award XP once
    let xpAwarded = 0;
    const updatedProgress = await UserProgress.findOneAndUpdate(
      { user_id, completed_lessons: { $ne: slug } },
      { $addToSet: { completed_lessons: slug }, $set: { last_active: new Date() } },
      { new: true }
    );

    if (updatedProgress) {
      progress = updatedProgress;
      const xpReward = lesson.xp_reward || 50;
      const xpResult = await XPService.awardXP(user_id, xpReward, `Completed lesson: ${lesson.title}`);
      xpAwarded = xpReward;
      (progress as any).xp = xpResult.xp_balance;
      (progress as any).streak = xpResult.streak;
    } else {
      // Already completed or concurrent request succeeded first: fetch current state
      progress = await UserProgress.findOne({ user_id }) as any;
    }

    const completedLessons: string[] = (progress as any).completed_lessons;

    // --- Module completion check (EN lessons only to avoid bilingual duplicates) ---
    const moduleLessonsEN = await Lesson.find({ module_slug: lesson.module_slug, language: 'en' });
    const moduleSlugs = moduleLessonsEN.map((l: any) => l.slug);
    const moduleComplete = moduleSlugs.length > 0 && moduleSlugs.every((s: string) => completedLessons.includes(s));

    let levelComplete = false;
    let levelAdvanced = false;
    let newLevel: string | null = null;

    if (moduleComplete) {
      const currentMod = await ModuleModel.findOne({ slug: lesson.module_slug });
      if (currentMod) {
        const nextMod = await ModuleModel.findOne({ level_slug: currentMod.level_slug, order: currentMod.order + 1 });
        if (nextMod) {
          // More modules remain in this level — advance current_module
          await UserProgress.findOneAndUpdate({ user_id }, { $set: { current_module: nextMod.slug } });
        } else {
          // All modules in this level complete — check if all EN lessons across the level are done
          const levelModules = await ModuleModel.find({ level_slug: currentMod.level_slug });
          const allLevelLessonsEN = await Lesson.find({
            module_slug: { $in: levelModules.map((m: any) => m.slug) },
            language: 'en'
          });
          const allLevelSlugs = allLevelLessonsEN.map((l: any) => l.slug);
          levelComplete = allLevelSlugs.every((s: string) => completedLessons.includes(s));

          if (levelComplete) {
            const levels = await Level.find().sort({ order: 1 });
            const curLvl = levels.find((l: any) => l.slug === currentMod.level_slug);
            const nxtLvl = curLvl ? levels.find((l: any) => l.order === (curLvl as any).order + 1) : null;
            if (nxtLvl) {
              const nextSlug = (nxtLvl as any).slug as string;
              // current_level is the capitalized enum (Beginner/Intermediate/…),
              // NOT the lowercase level slug. Only advance to a real, enum-valid
              // level — the terminal 'master' slug has no enum value / no content,
              // so progression stops at Expert rather than writing an invalid level.
              const enumLevel = nextSlug.charAt(0).toUpperCase() + nextSlug.slice(1);
              if (VALID_LEVELS.includes(enumLevel)) {
                newLevel = enumLevel;
                levelAdvanced = true;
                const firstMod = await ModuleModel.findOne({ level_slug: nextSlug }).sort({ order: 1 });
                await UserProgress.findOneAndUpdate(
                  { user_id },
                  { $set: { current_level: newLevel, current_module: firstMod ? firstMod.slug : '' } },
                  { runValidators: true }
                );
              }
            }
          }
        }
      }
    }

    // Next lesson in same module
    const nextLesson = await Lesson.findOne({ module_slug: lesson.module_slug, order: lesson.order + 1, language: 'en' });

    res.json({
      success: true,
      xp_awarded: xpAwarded,
      current_xp: (progress as any).xp || 0,
      streak: (progress as any).streak || 0,
      next_lesson_slug: nextLesson ? nextLesson.slug : null,
      module_complete: moduleComplete,
      level_complete: levelComplete,
      level_advanced: levelAdvanced,
      new_level: newLevel,
    });

  } catch (error: any) {
    console.error('[CURRICULUM] Error completing lesson:', error);
    res.status(500).json({ error: 'Internal server error during lesson completion.' });
  }
}

/**
 * GET /api/quizzes/:slug
 * Fetch quiz questions, intentionally omitting correct_index to prevent inspect cheating.
 */
export async function getQuiz(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { slug } = req.params;

    const quiz = await Quiz.findOne({ quiz_id: slug });
    if (!quiz) {
      res.status(404).json({ error: `Quiz not found with identifier: ${slug}` });
      return;
    }

    // Strip correct_index from the response questions to shield the answer key from client scraping
    const clientQuestions = quiz.questions.map((q) => ({
      id: q.id,
      question: q.question,
      options: q.options,
      difficulty: q.difficulty,
      topic: q.topic,
    }));

    res.json({
      quiz_id: quiz.quiz_id,
      topic: quiz.topic,
      level: quiz.level,
      difficulty: quiz.difficulty,
      questions: clientQuestions,
    });
  } catch (error: any) {
    console.error('[CURRICULUM] Error fetching quiz details:', error);
    res.status(500).json({ error: 'Internal server error while fetching quiz.' });
  }
}

/**
 * POST /api/quizzes/:slug/submit
 * Validates, grades, and records quiz answers. Handles XP triggers and next module unlocked updates.
 */
export async function submitQuiz(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { slug } = req.params;
    const user_id = req.user_id;
    const { answers } = res.locals?.cleanBody || req.body;

    if (!user_id) {
      res.status(401).json({ error: 'Unauthorized user context.' });
      return;
    }

    const quiz = await Quiz.findOne({ quiz_id: slug });
    if (!quiz) {
      res.status(404).json({ error: `Quiz not found with identifier: ${slug}` });
      return;
    }

    const quizQuestions = quiz.questions;

    // Validate answer array structure and per-answer fields
    if (!Array.isArray(answers)) {
      res.status(400).json({ error: 'Missing or invalid answer array structure.' });
      return;
    }
    for (const ans of answers) {
      if (!ans || typeof ans.question_id !== 'string') {
        res.status(400).json({ error: 'Each answer must have a valid question_id.' });
        return;
      }
      const matchingQ = quizQuestions.find((q: any) => q.id === ans.question_id);
      const maxIndex = matchingQ && Array.isArray((matchingQ as any).options) ? (matchingQ as any).options.length - 1 : -1;
      if (typeof ans.selected_index !== 'number' || ans.selected_index < 0 || ans.selected_index > maxIndex) {
        res.status(400).json({ error: `Answer for question ${ans.question_id} has invalid selected_index.` });
        return;
      }
    }

    let correctCount = 0;
    const gradedBreakdown = [];

    for (const q of quizQuestions) {
      const userAnswer = answers.find((ans: any) => ans.question_id === q.id);
      const isCorrect = userAnswer ? userAnswer.selected_index === q.correct_index : false;

      if (isCorrect) {
        correctCount++;
      }

      gradedBreakdown.push({
        question_id: q.id,
        question: q.question,
        options: q.options,
        selected_index: userAnswer ? userAnswer.selected_index : -1,
        correct_index: q.correct_index,
        correct: isCorrect,
        explanation: q.explanation,
      });
    }

    const score = correctCount / quizQuestions.length;
    const passThreshold = 0.8;
    const passed = score >= passThreshold;

    let xpEarned = 0;

    if (passed) {
      xpEarned = 100; // base passing XP
      if (score === 1.0) {
        xpEarned += 50; // perfect score bonus
      }

      // Award XP/streak/badges atomically via the centralized service
      await XPService.awardXP(
        user_id,
        xpEarned,
        `Passed quiz: ${quiz.quiz_id}${score === 1.0 ? ' (perfect score)' : ''}`,
        quiz.quiz_id
      );

      // Level-up check for beginner completion
      if (slug === 'beginner-module-1-quiz') {
        await UserProgress.findOneAndUpdate(
          { user_id, current_level: 'Beginner' },
          { $set: { current_level: 'Intermediate' } }
        );
      }
    }

    // Save attempt logs to DB
    await QuizAttempt.create({
      user_id,
      quiz_id: quiz.quiz_id,
      answers: answers.map((ans: any) => ({
        question_id: ans.question_id,
        selected_index: ans.selected_index,
        correct: quizQuestions.find(q => q.id === ans.question_id)?.correct_index === ans.selected_index
      })),
      score: Math.round(score * 100),
      xp_earned: xpEarned,
      passed,
      timestamp: new Date()
    });

    res.json({
      score: Math.round(score * 100),
      passed,
      xp_earned: xpEarned,
      breakdown: gradedBreakdown
    });

  } catch (error: any) {
    console.error('[CURRICULUM] Error grading quiz submission:', error);
    res.status(500).json({ error: 'Internal server error while grading quiz.' });
  }
}
