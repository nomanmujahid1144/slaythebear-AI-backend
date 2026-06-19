import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { ChatPipeline } from '../services/chatPipeline';

/**
 * POST /api/chat — primary chat endpoint with compliance pipeline orchestration.
 */
export const handleChat = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const startTime = Date.now();
  const { message, session_id, language = 'en' } = res.locals?.cleanBody || req.body;
  const user_id = req.user_id;

  if (!message) {
    res.status(400).json({ error: 'Missing message parameter.', code: 40002 });
    return;
  }

  if (!user_id) {
    res.status(401).json({ error: 'User context not established.', code: 40106 });
    return;
  }

  try {
    const result = await ChatPipeline.execute({
      message,
      session_id,
      language,
      user_id,
      startTime
    });

    res.status(200).json(result);
  } catch (error: any) {
    console.error('[CHAT-ENDPOINT] Routing pipeline crash:', error);
    res.status(500).json({
      error: 'An internal error occurred while processing your message. Please try again.',
      code: 50004,
    });
  }
};
