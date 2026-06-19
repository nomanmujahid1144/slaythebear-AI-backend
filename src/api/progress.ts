import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { UserProgress } from '../models/UserProgress';

/**
 * GET /api/progress
 * Retrieves educational learning progress including completed lessons and active modules.
 */
export const getProgress = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user_id = req.user_id;

  if (!user_id) {
    res.status(401).json({ error: 'Unauthorized context.', code: 40110 });
    return;
  }

  try {
    const progress = await UserProgress.findOne({ user_id });

    if (!progress) {
      res.status(200).json({
        completed_lessons: [],
        current_module: 'getting-started',
        current_level: 'Beginner',
      });
      return;
    }

    res.status(200).json({
      completed_lessons: progress.completed_lessons,
      current_module: progress.current_module,
      current_level: progress.current_level,
    });
  } catch (error: any) {
    console.error('Failed to retrieve progress data:', error);
    res.status(500).json({
      error: 'Failed to retrieve progress state.',
      code: 50008,
    });
  }
};

export default getProgress;
