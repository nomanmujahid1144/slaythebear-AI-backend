import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { AuditLog } from '../models/AuditLog';

/**
 * GET /api/audit
 * Retrieves audit logs with paging. Admin-only: the route is guarded by
 * authMiddleware + adminMiddleware (signed role:'admin' claim), so no inline
 * authorization check is needed here.
 */
export const queryAuditLogs = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { page = '1', limit = '50', target_user } = res.locals?.cleanQuery || req.query;

  try {
    const pageNum = parseInt(page as string, 10);
    const limitNum = parseInt(limit as string, 10);
    const skip = (pageNum - 1) * limitNum;

    const query: Record<string, any> = {};
    if (target_user) {
      query.user_id = target_user as string;
    }

    const total = await AuditLog.countDocuments(query);
    // Return ledger metadata only — never the encrypted request/response
    // payloads. .select() avoids loading (and decrypting) those fields, and
    // .lean() returns plain objects so we control the exact shape.
    const logs = await AuditLog.find(query)
      .select('user_id session_id endpoint prompt_version model_version guardrail_decisions language timestamp response_time_ms cached sequence_number current_hash previous_hash')
      .sort({ timestamp: -1 })
      .skip(skip)
      .limit(limitNum)
      .lean();

    const logDtos = logs.map((l: any) => ({
      id: String(l._id),
      user_id: l.user_id,
      session_id: l.session_id,
      endpoint: l.endpoint,
      prompt_version: l.prompt_version,
      model_version: l.model_version,
      guardrail_decisions: l.guardrail_decisions,
      language: l.language,
      timestamp: l.timestamp,
      response_time_ms: l.response_time_ms,
      cached: l.cached,
      sequence_number: l.sequence_number,
      current_hash: l.current_hash,
      previous_hash: l.previous_hash,
    }));

    res.status(200).json({
      total,
      page: pageNum,
      limit: limitNum,
      logs: logDtos,
    });
  } catch (error: any) {
    console.error('Audit query failure:', error);
    res.status(500).json({
      error: 'Failed to retrieve compliance audit logs.',
      code: 50010,
    });
  }
};

export default queryAuditLogs;
