import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { UserProgress } from '../models/UserProgress';

/**
 * GET /api/xp
 * Returns user XP balance, level, streaks, and earned badges.
 */
export const getXPMetrics = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user_id = req.user_id;

  if (!user_id) {
    res.status(401).json({ error: 'Unauthorized context.', code: 40109 });
    return;
  }

  try {
    const progress = await UserProgress.findOne({ user_id });

    if (!progress) {
      // Return fresh progress context for new user
      res.status(200).json({
        user_id,
        xp: 0,
        streak: 0,
        badges: [],
        current_level: 'Beginner',
      });
      return;
    }

    res.status(200).json({
      user_id: progress.user_id,
      xp: progress.xp,
      streak: progress.streak,
      badges: progress.badges,
      current_level: progress.current_level,
    });
  } catch (error: any) {
    console.error('Failed to retrieve XP metrics:', error);
    res.status(500).json({
      error: 'Failed to retrieve XP indicators.',
      code: 50007,
    });
  }
};

export default getXPMetrics;
