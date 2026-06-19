import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { QuizService } from '../services/quizService';

/**
 * POST /api/quiz/generate
 * Generates a structured educational quiz based on topic.
 */
export const generateQuiz = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { topic = 'investing', level = 'Beginner' } = res.locals?.cleanBody || req.body;
  const user_id = req.user_id;

  if (!user_id) {
    res.status(401).json({ error: 'Unauthorized context.', code: 40107 });
    return;
  }

  try {
    const quiz = await QuizService.generateQuiz(user_id, topic, level);
    res.status(200).json({ quiz });
  } catch (error: any) {
    console.error('Quiz generation route failure:', error);
    res.status(500).json({
      error: 'Failed to generate quiz.',
      code: 50005,
    });
  }
};

/**
 * POST /api/quiz/submit
 * Evaluates quiz answers, tracks attempt, and awards XP.
 */
export const submitQuiz = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { quiz_id, answers } = res.locals?.cleanBody || req.body;
  const user_id = req.user_id;

  if (!user_id) {
    res.status(401).json({ error: 'Unauthorized context.', code: 40108 });
    return;
  }

  if (!quiz_id || !answers || !Array.isArray(answers)) {
    res.status(400).json({
      error: 'Missing quiz_id or answers array in submission body.',
      code: 40003,
    });
    return;
  }

  try {
    const evaluation = await QuizService.submitQuiz(user_id, quiz_id, answers);
    res.status(200).json(evaluation);
  } catch (error: any) {
    console.error('Quiz submission route failure:', error);
    res.status(500).json({
      error: error.message || 'Failed to submit quiz attempt.',
      code: 50006,
    });
  }
};
