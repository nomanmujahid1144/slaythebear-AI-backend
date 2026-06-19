import { PIIScanner } from './piiScanner';
import { OutputScanner } from './outputScanner';
import { LLMService } from './llmService';
import { SessionService } from './sessionService';
import { writeAuditLog } from '../middleware/auditLogger';
import { NotificationService } from './notificationService';
import { getLocaleConfig } from '../config/locales';
import { checkInputGuardrails, GUARDRAIL_RESPONSE } from '../config/guardrails';
import { detectPromptInjection } from '../config/promptInjectionGuard';
import { langfuseService } from './langfuse';

export interface PipelineContext {
  message: string;
  session_id?: string;
  language: string;
  user_id: string;
  startTime: number;
}

export interface PipelineResult {
  response: string;
  disclosure_version: string;
  session_id: string;
  blocked: boolean;
  metadata: {
    intent: string;
    latency_ms: number;
    pii_detected: boolean;
    model_used: string;
  };
}

function classifyIntent(input: string): string {
  if (/\b(?:quiz|test|exam|question)\b/i.test(input)) return 'quiz_request';
  if (/\b(?:simulate|simulation|compound|amortization|interest)\b/i.test(input)) return 'simulation_request';
  if (/\b(?:xp|score|rank|streak|badge)\b/i.test(input)) return 'xp_check';
  return 'educational_chat';
}

export class ChatPipeline {
  public static async execute(ctx: PipelineContext): Promise<PipelineResult> {
    // E5: bind sessions to their owner. If a client supplies a session_id that
    // belongs to a different user, do not expose its history — start fresh.
    let activeSessionId = ctx.session_id || SessionService.generateSessionId();
    if (ctx.session_id) {
      const existingSession = await SessionService.getSession(ctx.session_id);
      if (existingSession && existingSession.user_id !== ctx.user_id) {
        activeSessionId = SessionService.generateSessionId();
      }
    }
    // Record ownership so subsequent requests can verify it.
    await SessionService.saveSession(activeSessionId, { user_id: ctx.user_id, active: true });
    const disclosureVersion = 'v1.0.0';

    // Start Langfuse trace
    const trace = langfuseService.getTrace({
      name: 'chat-pipeline',
      userId: ctx.user_id,
      sessionId: activeSessionId,
      input: { message: ctx.message, language: ctx.language },
    });

    // 1. PII Scan
    const piiSpan = trace.span({
      name: 'pii-scan',
      input: { text: ctx.message },
    });
    const piiResult = PIIScanner.scan(ctx.message);
    const cleanedInput = piiResult.cleanText;
    piiSpan.end({
      output: { hasPII: piiResult.hasPII, detections: piiResult.detections },
    });

    if (piiResult.hasPII) {
      await NotificationService.dispatchSecurityAlert({
        triggerType: 'PII_LEAK',
        user_id: ctx.user_id,
        sessionId: activeSessionId,
        rawInput: cleanedInput,
        details: `User submitted PII. Redacted detections: ${piiResult.detections.join(', ')}`,
      });
    }

    const intent = classifyIntent(cleanedInput);
    const guardrailCheck = checkInputGuardrails(cleanedInput);
    const injection = detectPromptInjection(cleanedInput);

    const rulesFired: string[] = [];
    if (guardrailCheck.isTradierRef) rulesFired.push('broker-dealer.co');
    if (guardrailCheck.isStockRef) rulesFired.push('investment-advice.co');
    if (injection.blocked) rulesFired.push(...injection.signals.map((s) => `prompt-injection.${s}`));

    // 2. Input Guardrails / Prompt-Injection Block Gate
    if (guardrailCheck.blocked || injection.blocked) {
      const responseTimeMs = Date.now() - ctx.startTime;

      // End trace on block
      trace.end({
        output: { response: GUARDRAIL_RESPONSE, blocked: true },
        metadata: { blockedReason: rulesFired },
      });
      await langfuseService.flush();

      if (process.env.NODE_ENV !== 'production') {
        console.log(`[CHAT-DEBUG] Guardrail blocked. user=${ctx.user_id} session=${activeSessionId} model=guardrail-regex-engine fallback=false circuit=false`);
      }

      await NotificationService.dispatchSecurityAlert({
        triggerType: 'GUARDRAIL_BLOCK',
        user_id: ctx.user_id,
        sessionId: activeSessionId,
        rawInput: cleanedInput,
        details: `Blocked. Financial refs: ${guardrailCheck.isTradierRef ? 'Tradier' : ''} ${guardrailCheck.isStockRef ? 'StockRef' : ''}. Prompt-injection signals: ${injection.signals.join(', ') || 'none'}`,
      });

      const guardrailDecisions = {
        rules_checked: ['broker-dealer.co', 'investment-advice.co', 'prompt-injection.screen'],
        rules_fired: rulesFired,
        blocked: true,
      };

      await writeAuditLog({
        user_id: ctx.user_id,
        session_id: activeSessionId,
        endpoint: '/api/chat',
        request_body: { message: ctx.message },
        response_body: { response: GUARDRAIL_RESPONSE },
        prompt_version: 'guardrail-v1.0.0',
        model_version: 'guardrail-regex-engine',
        system_prompt_hash: 'guardrail-engine-hash',
        guardrail_decisions: guardrailDecisions,
        disclosure_version: disclosureVersion,
        language: ctx.language,
        response_time_ms: responseTimeMs,
        cached: false,
      });

      return {
        response: GUARDRAIL_RESPONSE,
        disclosure_version: disclosureVersion,
        session_id: activeSessionId,
        blocked: true,
        metadata: {
          intent: 'blocked',
          latency_ms: responseTimeMs,
          pii_detected: piiResult.hasPII,
          model_used: 'Guardrail-Blocked',
        }
      };
    }

    // 3. Build Conversation Context & Call LLM Service
    let history: any[] = [];
    try {
      history = await SessionService.getHistory(activeSessionId);
    } catch (err: any) {
      console.error('[CHAT] Redis session fetch failed, proceeding with empty history:', err.message);
    }
    const historyForLlm = history.map((h) => ({ role: h.role, content: h.content }));

    const localeConfig = getLocaleConfig(ctx.language);
    const llmResponse = await LLMService.executeChat(
      localeConfig.systemPrompt,
      historyForLlm,
      cleanedInput,
      { trace }
    );

    // 4. Output Compliance Scanner Gate
    const outputSpan = trace.span({
      name: 'output-compliance-scan',
      input: { text: llmResponse.content, language: ctx.language },
    });
    const outputResult = OutputScanner.scan(llmResponse.content, ctx.language);
    const compliantResponse = outputResult.compliantText;
    outputSpan.end({
      output: { isViolated: outputResult.isViolated, violationsFound: outputResult.violationsFound },
    });

    if (outputResult.isViolated) {
      await NotificationService.dispatchSecurityAlert({
        triggerType: 'OUTPUT_VIOLATION',
        user_id: ctx.user_id,
        sessionId: activeSessionId,
        rawInput: cleanedInput,
        blockedOutput: llmResponse.content,
        details: `Model output broke compliance constraints. Fired output rules: ${outputResult.violationsFound.join(', ')}`,
      });
    }

    const guardrailDecisions = {
      rules_checked: ['output-compliance.co'],
      rules_fired: outputResult.isViolated ? ['output-compliance.co'] : [],
      blocked: outputResult.isViolated,
    };

    const responseTimeMs = Date.now() - ctx.startTime;

    // 5. Write Compliance Audit Ledger
    try {
      await writeAuditLog({
        user_id: ctx.user_id,
        session_id: activeSessionId,
        endpoint: '/api/chat',
        request_body: { message: ctx.message },
        response_body: { response: compliantResponse },
        prompt_version: llmResponse.promptVersion,
        model_version: llmResponse.modelUsed,
        system_prompt_hash: llmResponse.promptHash,
        guardrail_decisions: guardrailDecisions,
        disclosure_version: disclosureVersion,
        language: ctx.language,
        response_time_ms: responseTimeMs,
        cached: false,
      });
    } catch (err: any) {
      console.error('[CHAT] Audit log write failed, proceeding without audit entry:', err.message);
    }

    // 6. Record Rolling History in Redis cache
    try {
      await SessionService.appendToHistory(activeSessionId, {
        role: 'user',
        content: cleanedInput,
        timestamp: new Date().toISOString(),
      });
      
      await SessionService.appendToHistory(activeSessionId, {
        role: 'assistant',
        content: compliantResponse,
        timestamp: new Date().toISOString(),
      });
    } catch (err: any) {
      console.error('[CHAT] Redis session history save failed, proceeding without history:', err.message);
    }

    // End trace successfully
    trace.end({
      output: { response: compliantResponse, blocked: outputResult.isViolated },
      metadata: { modelUsed: llmResponse.modelUsed },
    });
    await langfuseService.flush();

    const isFallback = llmResponse.modelUsed !== (process.env.ANTHROPIC_MODEL || 'claude-3-haiku-20240307') && !!process.env.ANTHROPIC_API_KEY;
    if (process.env.NODE_ENV !== 'production') {
      console.log(`[CHAT-DEBUG] user=${ctx.user_id} session=${activeSessionId} model=${llmResponse.modelUsed} fallback=${isFallback} circuit=${llmResponse.circuitOpen} pii=${piiResult.detections.join(',')} input=${cleanedInput}`);
    }

    return {
      response: compliantResponse,
      disclosure_version: disclosureVersion,
      session_id: activeSessionId,
      blocked: outputResult.isViolated,
      metadata: {
        intent: intent,
        latency_ms: responseTimeMs,
        pii_detected: piiResult.hasPII,
        model_used: llmResponse.modelUsed,
      }
    };
  }
}
