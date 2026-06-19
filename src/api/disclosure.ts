import { Request, Response } from 'express';
import { Disclosure } from '../models/Disclosure';
import { DisclosureAcceptance } from '../models/DisclosureAcceptance';
import { AuthenticatedRequest } from '../middleware/auth';
import { redis } from '../config/redis';
import { writeAuditLog } from '../middleware/auditLogger';

const FALLBACK_VERSION = 'v1.0.0-fallback';

export const getDisclosure = async (req: Request, res: Response): Promise<void> => {
  try {
    const activeDisclosure = await Disclosure.findOne({ active: true }).sort({ created_at: -1 });

    if (!activeDisclosure) {
      res.status(200).json({
        disclosure_version: FALLBACK_VERSION,
        text: 'Disclaimer: Mr. Finley is an AI-powered financial education companion developed by Slay The Bear. All content is for general educational purposes only. Mr. Finley does not provide professional investment, tax, legal, or financial advice. Past performance is no guarantee of future results. Actual trades are subject to brokerage terms and executed independently.',
        active: true,
      });
      return;
    }

    res.status(200).json(activeDisclosure);
  } catch (error: any) {
    console.error('Failed to fetch disclosure:', error);
    res.status(500).json({ error: 'Failed to retrieve legal disclosures.', code: 50003 });
  }
};

export const acceptDisclosure = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user_id = req.user_id;
    const { version } = res.locals?.cleanBody || req.body;

    if (!user_id) {
      res.status(401).json({ error: 'Unauthorized user context.' });
      return;
    }
    if (!version) {
      res.status(400).json({ error: 'Missing disclosure version.' });
      return;
    }

    const activeDisclosure = await Disclosure.findOne({ active: true }).sort({ created_at: -1 });
    const currentVersion = activeDisclosure ? activeDisclosure.disclosure_version : FALLBACK_VERSION;

    if (version !== currentVersion) {
      res.status(400).json({ error: `Version mismatch. Current version is ${currentVersion}.` });
      return;
    }

    let acceptance = await DisclosureAcceptance.findOne({ user_id, disclosure_version: version });

    if (!acceptance) {
      acceptance = await DisclosureAcceptance.create({
        user_id,
        disclosure_version: version,
        accepted_at: new Date(),
        ip_address: req.ip || 'unknown',
        user_agent: req.headers['user-agent'] || 'unknown',
      });
    }

    // Acceptance is already durably persisted in Mongo above. The Redis cache
    // is a best-effort fast-path: a Redis outage must not fail the acceptance.
    try {
      await redis.setex(`stb:disclosure:${user_id}`, 86400, version);
      await redis.del('stb:disclosure:current_version');
    } catch (cacheErr) {
      console.warn('[DISCLOSURE] Redis cache update failed (non-fatal):', cacheErr);
    }

    // Route the audit record through writeAuditLog, which enqueues to Redis and
    // falls back to a synchronous DB write if Redis is down — so the compliance
    // record is never silently dropped.
    try {
      await writeAuditLog({
        user_id,
        session_id: `disclosure-accept-${user_id}-${Date.now()}`,
        endpoint: '/api/disclosure/accept',
        request_body: { action: 'accept', disclosure_version: version, ip_address: req.ip || 'unknown' },
        response_body: { accepted: true, version, accepted_at: acceptance.accepted_at },
        prompt_version: 'n/a',
        model_version: 'user-action',
        system_prompt_hash: 'n/a',
        guardrail_decisions: { rules_checked: ['disclosure_acceptance'], rules_fired: [], blocked: false },
        disclosure_version: version,
        language: 'en',
        response_time_ms: 0,
        cached: false,
      });
    } catch (auditErr) {
      // Acceptance is persisted; surface the audit failure to monitoring but do
      // not roll back the user's recorded acceptance.
      console.error('[DISCLOSURE-AUDIT] CRITICAL: failed to persist acceptance audit record:', auditErr);
    }

    res.status(200).json({ accepted: true, version: currentVersion, accepted_at: acceptance.accepted_at });
  } catch (error: any) {
    console.error('Failed to accept disclosure:', error);
    res.status(500).json({ error: 'Failed to record disclosure acceptance.' });
  }
};

export const getDisclosureStatus = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user_id = req.user_id;

    if (!user_id) {
      res.status(401).json({ error: 'Unauthorized user context.' });
      return;
    }

    const activeDisclosure = await Disclosure.findOne({ active: true }).sort({ created_at: -1 });
    const currentVersion = activeDisclosure ? activeDisclosure.disclosure_version : FALLBACK_VERSION;

    const acceptance = await DisclosureAcceptance.findOne({ user_id, disclosure_version: currentVersion });

    if (acceptance) {
      try {
        await redis.setex(`stb:disclosure:${user_id}`, 86400, currentVersion);
      } catch (cacheErr) {
        console.warn('[DISCLOSURE] Failed to cache user disclosure acceptance in Redis (non-fatal):', cacheErr);
      }
    }

    res.status(200).json({
      accepted: !!acceptance,
      current_version: currentVersion,
      accepted_at: acceptance ? acceptance.accepted_at : null,
      requires_acceptance: !acceptance,
    });
  } catch (error: any) {
    console.error('Failed to get disclosure status:', error);
    res.status(500).json({ error: 'Failed to retrieve disclosure status.' });
  }
};

export default { getDisclosure, acceptDisclosure, getDisclosureStatus };
