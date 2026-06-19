import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { UserProgress } from '../models/UserProgress';
import { redis } from '../config/redis';

export const getLeaderboard = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user_id = req.user_id;
    const limit = parseInt((res.locals?.cleanQuery || req.query).limit as string, 10) || 50;
    
    if (!user_id) {
      res.status(401).json({ error: 'Unauthorized user context.' });
      return;
    }

    const cacheKey = `stb:leaderboard:${limit}`;
    let leaderboard = [];
    let cachedData = null;
    try {
      cachedData = await redis.get(cacheKey);
    } catch (cacheErr) {
      console.warn('[LEADERBOARD] Redis get failed (non-fatal, falling back to DB):', cacheErr);
    }

    if (cachedData) {
      leaderboard = JSON.parse(cachedData);
    } else {
      const topUsers = await UserProgress.find()
        .sort({ xp: -1 })
        .limit(limit)
        .select('user_id xp current_level badges');

      leaderboard = topUsers.map((user, index) => ({
        rank: index + 1,
        user_id: user.user_id,
        display_name: `User #${user.user_id.substring(user.user_id.length - 4)}`,
        xp: user.xp,
        level: user.current_level,
        badges_count: user.badges ? user.badges.length : 0
      }));

      try {
        await redis.setex(cacheKey, 300, JSON.stringify(leaderboard));
      } catch (cacheErr) {
        console.warn('[LEADERBOARD] Redis setex failed (non-fatal):', cacheErr);
      }
    }

    const currentUser = await UserProgress.findOne({ user_id });
    let userRank = 0;
    let totalUsers = await UserProgress.countDocuments();
    let percentile = 0;

    if (currentUser) {
      const higherXpCount = await UserProgress.countDocuments({ xp: { $gt: currentUser.xp } });
      userRank = higherXpCount + 1;
      percentile = totalUsers > 0 ? Math.round((userRank / totalUsers) * 100) : 100;
    }

    res.status(200).json({
      leaderboard,
      user_rank: currentUser ? {
        rank: userRank,
        xp: currentUser.xp,
        level: currentUser.current_level,
        percentile: percentile > 0 ? percentile : 1
      } : null,
      total_users: totalUsers
    });

  } catch (error: any) {
    console.error('Failed to fetch leaderboard:', error);
    res.status(500).json({
      error: 'Failed to generate leaderboard.',
    });
  }
};

export default { getLeaderboard };
