import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { DailyChallenge } from '../models/DailyChallenge';
import { UserProgress } from '../models/UserProgress';
import { Lesson } from '../models/Lesson';
import { XPService } from '../services/xpService';

const getTodayString = () => {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
};

const getYesterdayString = () => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
};

export const getDailyChallenge = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user_id = req.user_id;
    if (!user_id) {
      res.status(401).json({ error: 'Unauthorized user context.' });
      return;
    }

    const today = getTodayString();
    let challenge = await DailyChallenge.findOne({ user_id, date: today });
    const progress = await UserProgress.findOne({ user_id });

    if (!progress) {
      res.status(404).json({ error: 'User progress profile not found. Onboard first.' });
      return;
    }

    if (challenge) {
      if (challenge.answered) {
        res.status(200).json({ 
          already_completed: true, 
          message: 'You have already completed your daily challenge. Check back tomorrow!',
          streak: progress.streak,
          xp_earned: challenge.xp_earned,
        });
        return;
      }
      
      res.status(200).json({
        date: today,
        question: challenge.question.question_text,
        options: challenge.question.options,
        source_lesson: challenge.question.source_lesson,
        source_topic: challenge.question.topic,
        streak: progress.streak,
        streak_at_risk: true
      });
      return;
    }

    if (!progress.completed_lessons || progress.completed_lessons.length === 0) {
      res.status(200).json({
        no_challenge: true,
        message: 'Complete your first lesson to unlock daily challenges'
      });
      return;
    }

    const lang = progress.language || 'en';
    const lessons = await Lesson.find({ slug: { $in: progress.completed_lessons }, language: lang });
    const lessonsWithQuizzes = lessons.filter(l => (l as any).quiz && (l as any).quiz.length > 0);

    if (lessonsWithQuizzes.length === 0) {
      res.status(200).json({
        no_challenge: true,
        message: 'Complete more lessons to unlock diverse daily challenges.'
      });
      return;
    }

    const randomLesson = lessonsWithQuizzes[Math.floor(Math.random() * lessonsWithQuizzes.length)];
    const lessonQuiz = (randomLesson as any).quiz;
    const randomQuestion = lessonQuiz[Math.floor(Math.random() * lessonQuiz.length)];

    challenge = await DailyChallenge.create({
      user_id,
      date: today,
      question: {
        question_text: randomQuestion.question,
        options: randomQuestion.options,
        correct_index: randomQuestion.correct_index,
        explanation: randomQuestion.explanation,
        source_lesson: randomLesson.slug,
        topic: randomQuestion.topic || randomLesson.title
      }
    });

    res.status(200).json({
      date: today,
      question: challenge.question.question_text,
      options: challenge.question.options,
      source_lesson: challenge.question.source_lesson,
      source_topic: challenge.question.topic,
      streak: progress.streak,
      streak_at_risk: true
    });

  } catch (error: any) {
    console.error('Failed to get daily challenge:', error);
    res.status(500).json({ error: 'Failed to generate daily challenge.' });
  }
};

export const completeDailyChallenge = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user_id = req.user_id;
    const { answer_index } = res.locals?.cleanBody || req.body;

    if (!user_id) {
      res.status(401).json({ error: 'Unauthorized user context.' });
      return;
    }

    if (typeof answer_index !== 'number') {
      res.status(400).json({ error: 'Missing or invalid answer_index.' });
      return;
    }

    const today = getTodayString();
    const challenge = await DailyChallenge.findOne({ user_id, date: today });
    if (!challenge) {
      res.status(400).json({ error: 'No active challenge. GET /api/daily-challenge first.' });
      return;
    }
    if (challenge.answered) {
      res.status(400).json({ error: 'Already completed today\'s challenge.' });
      return;
    }

    const correct = challenge.question.correct_index === answer_index;
    const xpAwarded = correct ? 25 : 10;

    const updatedChallenge = await DailyChallenge.findOneAndUpdate(
      { user_id, date: today, answered: false },
      {
        $set: {
          answered: true,
          selected_index: answer_index,
          is_correct: correct,
          xp_earned: xpAwarded,
          completed_at: new Date(),
        },
      },
      { new: true }
    );

    if (!updatedChallenge) {
      res.status(400).json({ error: 'Already completed today\'s challenge.' });
      return;
    }

    const result = await XPService.awardXP(
      user_id,
      xpAwarded,
      `Daily Challenge: ${correct ? 'Correct' : 'Incorrect'}`
    );

    const newBadges: string[] = [];
    if (result.streak >= 5) newBadges.push('five-alarm-streak');
    if (result.streak >= 10) newBadges.push('on-fire-streak');
    if (result.streak >= 30) newBadges.push('unstoppable-streak');

    res.status(200).json({
      correct,
      correct_index: challenge.question.correct_index,
      explanation: challenge.question.explanation,
      xp_earned: xpAwarded,
      total_xp: result.xp_balance,
      streak: result.streak,
      new_badges: newBadges,
      message: correct
        ? "Nice work! You're keeping that knowledge fresh."
        : "Not quite, but showing up is what matters. Here's why..."
    });

  } catch (error: any) {
    console.error('Failed to complete daily challenge:', error);
    res.status(500).json({ error: 'Failed to complete daily challenge.' });
  }
};

export default { getDailyChallenge, completeDailyChallenge };
