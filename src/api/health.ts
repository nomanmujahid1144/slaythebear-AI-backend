import { Request, Response } from 'express';
import mongoose from 'mongoose';
import redis from '../config/redis';

/**
 * GET /health
 * Enhanced health check endpoint that pings MongoDB and Redis.
 */
export const healthCheck = async (req: Request, res: Response): Promise<void> => {
  if (process.env.HEALTH_CHECK_ENABLED !== 'true') {
    res.status(200).json({ status: 'healthy', timestamp: new Date() });
    return;
  }

  let mongodbStatus = 'down';
  let redisStatus = 'down';

  try {
    if (mongoose.connection.readyState === 1) {
      mongodbStatus = 'up';
    }
  } catch {
    mongodbStatus = 'down';
  }

  try {
    const pingRes = await redis.ping();
    if (pingRes === 'PONG') {
      redisStatus = 'up';
    }
  } catch {
    redisStatus = 'down';
  }

  const isHealthy = mongodbStatus === 'up' && redisStatus === 'up';

  res.status(isHealthy ? 200 : 503).json({
    status: isHealthy ? 'healthy' : 'unhealthy',
    checks: {
      mongodb: mongodbStatus,
      redis: redisStatus,
    },
    timestamp: new Date(),
  });
};

export default healthCheck;
