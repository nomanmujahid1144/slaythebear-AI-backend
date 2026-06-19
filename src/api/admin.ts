import { Response } from 'express';
import crypto from 'crypto';
import { AuditLog } from '../models/AuditLog';
import { UserProgress } from '../models/UserProgress';
import { QuizAttempt } from '../models/QuizAttempt';
import { PIIScanner } from '../services/piiScanner';
import { AuthenticatedRequest } from '../middleware/auth';
import { AuthEvent } from '../models/AuthEvent';

/**
 * GET /api/admin/ledger/verify
 * Runs a full cryptographic validation of the append-only audit log chain.
 */
export const verifyLedger = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    // 1. Fetch only headers for all logs to verify chain links extremely fast (no decryption)
    const logs = await AuditLog.find({}, {
      _id: 1,
      user_id: 1,
      session_id: 1,
      endpoint: 1,
      previous_hash: 1,
      current_hash: 1,
      timestamp: 1
    }).sort({ timestamp: 1 }).lean();
    
    if (logs.length === 0) {
      res.status(200).json({
        isValid: true,
        totalBlocks: 0,
        errorMessage: 'Ledger is empty. Genesis block pending.',
        errorBlockIndex: -1,
        details: []
      });
      return;
    }

    let isValid = true;
    let errorBlockIndex = -1;
    let errorMessage = '';
    
    const genesisHash = 'slay-the-bear-genesis-block-hash-00000000000000000000000000000000';
    const seenHashes = new Set<string>([genesisHash]);
    let hashedLogsCount = 0;

    // Map of parentHash -> array of logs deferred
    const deferredLogs = new Map<string, any[]>();

    const resolveDeferred = (parentHash: string) => {
      const list = deferredLogs.get(parentHash);
      if (!list) return;
      deferredLogs.delete(parentHash);
      for (const log of list) {
        seenHashes.add(log.current_hash);
        resolveDeferred(log.current_hash);
      }
    };

    // 2. Validate chain links for all blocks containing cryptographic hashes
    for (let i = 0; i < logs.length; i++) {
      const log = logs[i];
      if (!log.current_hash) {
        // Skip historical legacy logs that were created before cryptographic ledger implementation
        continue;
      }
      hashedLogsCount++;

      const parentHash = log.previous_hash || genesisHash;

      if (seenHashes.has(parentHash)) {
        seenHashes.add(log.current_hash);
        resolveDeferred(log.current_hash);
      } else {
        if (!deferredLogs.has(parentHash)) {
          deferredLogs.set(parentHash, []);
        }
        deferredLogs.get(parentHash)!.push({ ...log, originalIndex: i });
      }
    }

    // Check if any blocks remained deferred (which means their parents were never found/verified)
    if (deferredLogs.size > 0) {
      let firstDeferredLog: any = null;
      for (const list of deferredLogs.values()) {
        for (const log of list) {
          if (firstDeferredLog === null || log.originalIndex < firstDeferredLog.originalIndex) {
            firstDeferredLog = log;
          }
        }
      }

      if (firstDeferredLog !== null) {
        isValid = false;
        errorBlockIndex = firstDeferredLog.originalIndex;
        errorMessage = `Link mismatch at block index ${firstDeferredLog.originalIndex}. Block previous_hash: "${firstDeferredLog.previous_hash}" does not point to a valid predecessor block in the ledger.`;
      }
    }

    // 3. For the last 50 hashed logs, perform full cryptographic validation (recalculate hashes by decrypting data)
    const details: any[] = [];
    const hashedLogs = logs.filter(l => !!l.current_hash);

    if (isValid && hashedLogs.length > 0) {
      const checkCount = Math.min(hashedLogs.length, 50);
      const startIndex = hashedLogs.length - checkCount;
      const recentHashedHeaders = hashedLogs.slice(startIndex);
      
      // Query the full mongoose documents by their IDs so they automatically decrypt
      const idsToFetch = recentHashedHeaders.map(l => l._id);
      const fullLogs = await AuditLog.find({ _id: { $in: idsToFetch } });
      
      // Map them to keep the sorted order of recentHashedHeaders
      const fullLogsMap = new Map(fullLogs.map(l => [l._id.toString(), l]));

      for (let i = 0; i < recentHashedHeaders.length; i++) {
        const header = recentHashedHeaders[i];
        const fullLog = fullLogsMap.get(header._id.toString());
        if (!fullLog) continue;

        const absoluteIndex = logs.findIndex(l => l._id.toString() === header._id.toString());

        const blockPrevHash = fullLog.previous_hash || genesisHash;

        const hashPayload = [
          blockPrevHash,
          fullLog.user_id,
          fullLog.session_id,
          fullLog.endpoint,
          JSON.stringify(fullLog.request_body || {}),
          JSON.stringify(fullLog.response_body || {}),
          fullLog.timestamp ? new Date(fullLog.timestamp).toISOString() : new Date().toISOString(),
        ].join('|');

        const expectedHash = crypto.createHash('sha256').update(hashPayload).digest('hex');

        if (fullLog.current_hash !== expectedHash) {
          isValid = false;
          errorBlockIndex = absoluteIndex;
          errorMessage = `Hash payload mismatch at block index ${absoluteIndex}. Stored current_hash: "${fullLog.current_hash}", expected current_hash: "${expectedHash}"`;
          break;
        }

        details.push({
          index: absoluteIndex,
          id: fullLog._id,
          user_id: fullLog.user_id,
          endpoint: fullLog.endpoint,
          current_hash: fullLog.current_hash?.substring(0, 10) + '...',
          previous_hash: fullLog.previous_hash?.substring(0, 10) + '...',
          timestamp: fullLog.timestamp,
          isValid: true
        });
      }
    }

    // If details are empty due to error early, populate basic details from headers for context
    if (details.length === 0 && hashedLogs.length > 0) {
      const count = Math.min(hashedLogs.length, 50);
      for (let i = hashedLogs.length - count; i < hashedLogs.length; i++) {
        const logIndex = logs.findIndex(l => l._id.toString() === hashedLogs[i]._id.toString());
        details.push({
          index: logIndex,
          id: hashedLogs[i]._id,
          user_id: hashedLogs[i].user_id,
          endpoint: hashedLogs[i].endpoint,
          current_hash: hashedLogs[i].current_hash?.substring(0, 10) + '...',
          previous_hash: hashedLogs[i].previous_hash?.substring(0, 10) + '...',
          timestamp: hashedLogs[i].timestamp,
          isValid: logIndex !== errorBlockIndex
        });
      }
    }

    res.status(200).json({
      isValid,
      totalBlocks: logs.length,
      errorBlockIndex,
      errorMessage,
      details: details.slice(-50)
    });
  } catch (error: any) {
    console.error('Ledger verification error:', error);
    res.status(500).json({
      error: 'Failed to verify cryptographic audit log ledger.',
      code: 50030,
    });
  }
};

/**
 * GET /api/admin/analytics
 * Returns user progress analytics, quiz pass rates, and general health metrics.
 */
export const getAnalytics = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    // 1. User Progress Stats
    const totalUsers = await UserProgress.countDocuments();
    
    // Average XP
    const xpAggregate = await UserProgress.aggregate([
      { $group: { _id: null, avgXp: { $avg: '$xp' }, totalXp: { $sum: '$xp' } } }
    ]);
    const avgXP = xpAggregate[0]?.avgXp ? Math.round(xpAggregate[0].avgXp * 100) / 100 : 0;
    const totalXP = xpAggregate[0]?.totalXp || 0;

    // Level Distribution
    const levelDistribution = await UserProgress.aggregate([
      { $group: { _id: '$current_level', count: { $sum: 1 } } }
    ]);
    const levelsMap: Record<string, number> = { Beginner: 0, Intermediate: 0, Advanced: 0, Expert: 0 };
    levelDistribution.forEach(item => {
      if (item._id) levelsMap[item._id] = item.count;
    });

    // Badge distribution
    const allProgress = await UserProgress.find({}, { badges: 1, completed_lessons: 1 });
    const badgeDistribution: Record<string, number> = {};
    let totalLessonsCompleted = 0;

    allProgress.forEach(progress => {
      totalLessonsCompleted += progress.completed_lessons?.length || 0;
      progress.badges?.forEach(badge => {
        badgeDistribution[badge] = (badgeDistribution[badge] || 0) + 1;
      });
    });

    // 2. Quiz Attempts Stats
    const totalQuizAttempts = await QuizAttempt.countDocuments();
    const passingQuizAttempts = await QuizAttempt.countDocuments({ passed: true });
    
    const quizScoreAggregate = await QuizAttempt.aggregate([
      { $group: { _id: null, avgScore: { $avg: '$score' } } }
    ]);
    const avgQuizScore = quizScoreAggregate[0]?.avgScore ? Math.round(quizScoreAggregate[0].avgScore * 10) / 10 : 0;

    // Recent PII alert count in AuditLog
    // Note: Checking if 'PII_LEAK' is inside rules_fired or if endpoint was flagged
    const piiAlerts = await AuditLog.countDocuments({
      'guardrail_decisions.rules_fired': 'PII_LEAK'
    });
    
    const blockedRequests = await AuditLog.countDocuments({
      'guardrail_decisions.blocked': true
    });

    res.status(200).json({
      users: {
        totalUsers,
        avgXP,
        totalXP,
        levelDistribution: levelsMap,
        badgeDistribution,
        totalLessonsCompleted
      },
      quizzes: {
        totalAttempts: totalQuizAttempts,
        passingAttempts: passingQuizAttempts,
        passingRate: totalQuizAttempts > 0 ? Math.round((passingQuizAttempts / totalQuizAttempts) * 100) : 0,
        avgScore: avgQuizScore
      },
      security: {
        piiAlerts,
        blockedRequests
      }
    });
  } catch (error: any) {
    console.error('Analytics aggregation failure:', error);
    res.status(500).json({
      error: 'Failed to aggregate compliance and user progress analytics.',
      code: 50031,
    });
  }
};

/**
 * GET /api/admin/pii/overrides
 * Retrieves all available patterns and which ones are currently bypassed.
 */
export const getPIIOverrides = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const available = PIIScanner.getAvailablePatterns();
    const bypassed = PIIScanner.getBypassedPatterns();

    const overrides = available.map(pattern => ({
      pattern,
      bypassed: bypassed.includes(pattern)
    }));

    res.status(200).json({ overrides });
  } catch (error: any) {
    res.status(500).json({
      error: 'Failed to retrieve PII overrides.',
      code: 50032
    });
  }
};

/**
 * POST /api/admin/pii/overrides
 * Updates the bypass status of a specific PII pattern.
 */
export const updatePIIOverrides = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { pattern, bypass } = req.body;

  if (typeof pattern !== 'string' || typeof bypass !== 'boolean') {
    res.status(400).json({
      error: 'Invalid request body. Requires pattern (string) and bypass (boolean).',
      code: 40015
    });
    return;
  }

  const available = PIIScanner.getAvailablePatterns();
  if (!available.includes(pattern)) {
    res.status(400).json({
      error: `Invalid pattern name. Must be one of: ${available.join(', ')}`,
      code: 40016
    });
    return;
  }

  try {
    PIIScanner.bypassPattern(pattern, bypass);
    const bypassed = PIIScanner.getBypassedPatterns();
    
    console.log(`[ADMIN-PII] PII Override updated: Pattern '${pattern}' bypass set to ${bypass}`);

    res.status(200).json({
      message: `PII Override updated successfully for '${pattern}'.`,
      pattern,
      bypassed: bypassed.includes(pattern),
      allBypassed: bypassed
    });
  } catch (error: any) {
    res.status(500).json({
      error: 'Failed to update PII override.',
      code: 50033
    });
  }
};

/**
 * GET /api/admin/auth-events
 * Retrieves recent auth events and telemetry/anomaly insights (failed login spikes, new-IP logins).
 */
export const getAuthEvents = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    // 1. Fetch recent auth events
    const limit = Math.min(parseInt(req.query.limit as string, 10) || 100, 500);
    const recentEvents = await AuthEvent.find({})
      .sort({ created_at: -1 })
      .limit(limit)
      .lean();

    // 2. Aggregate failed login spikes (identities/IPs with >= 3 failed logins in the last 15 minutes)
    const windowMinutes = parseInt(req.query.spikeWindowMinutes as string, 10) || 15;
    const spikeThreshold = parseInt(req.query.spikeThreshold as string, 10) || 3;
    const spikeTimeCutoff = new Date(Date.now() - windowMinutes * 60 * 1000);

    const failedSpikes = await AuthEvent.aggregate([
      {
        $match: {
          event_type: 'login_failed',
          created_at: { $gte: spikeTimeCutoff }
        }
      },
      {
        $group: {
          _id: { identity: '$identity', ip: '$ip' },
          count: { $sum: 1 },
          firstSeen: { $min: '$created_at' },
          lastSeen: { $max: '$created_at' }
        }
      },
      {
        $match: {
          count: { $gte: spikeThreshold }
        }
      },
      {
        $project: {
          _id: 0,
          identity: '$_id.identity',
          ip: '$_id.ip',
          count: 1,
          firstSeen: 1,
          lastSeen: 1
        }
      },
      { $sort: { count: -1 } }
    ]);

    // 3. Aggregate unique IP usage per user (users who successfully logged in from multiple distinct IPs)
    const ipUsagePerUser = await AuthEvent.aggregate([
      {
        $match: {
          event_type: 'login_success'
        }
      },
      {
        $group: {
          _id: '$user_id',
          uniqueIps: { $addToSet: '$ip' },
          totalLogins: { $sum: 1 },
          lastLogin: { $max: '$created_at' }
        }
      },
      {
        $project: {
          _id: 0,
          user_id: '$_id',
          uniqueIps: 1,
          uniqueIpCount: { $size: '$uniqueIps' },
          totalLogins: 1,
          lastLogin: 1
        }
      },
      { $sort: { uniqueIpCount: -1 } }
    ]);

    // Filter to suspicious multi-IP users (e.g. uniqueIpCount > 1)
    const suspiciousMultiIpUsers = ipUsagePerUser.filter(user => user.uniqueIpCount > 1);

    res.status(200).json({
      recentEvents,
      anomalies: {
        failedLoginSpikes: failedSpikes,
        suspiciousMultiIpUsers,
        allIpUsagePerUser: ipUsagePerUser
      }
    });
  } catch (error: any) {
    console.error('[ADMIN-AUTH-EVENTS] failed to aggregate auth event telemetry:', error);
    res.status(500).json({
      error: 'Failed to retrieve auth event telemetry.',
      code: 50034
    });
  }
};
