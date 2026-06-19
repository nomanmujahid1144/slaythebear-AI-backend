import crypto from 'crypto';
import CircuitBreaker from 'opossum';
import redis from '../config/redis';
import { SemanticCacheService } from './semanticCache';

export interface LLMRequestMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface LLMResponse {
  content: string;
  modelUsed: string;
  latencyMs: number;
  promptHash: string;
  promptVersion: string;
  circuitOpen?: boolean;
}

/**
 * Resilient Dual LLM Cascade Service with semantic caching and circuit breaker.
 */
export class LLMService {
  private static readonly PROMPT_VERSION = 'v1.2.0-production-hardened';

  // Define Circuit Breaker instance
  private static circuitBreaker: CircuitBreaker<any[], any> | null = null;

  /**
   * Helper to normalize text (lowercase, collapse spaces, strip common punctuation) for cache key consistency.
   */
  private static normalizeText(text: string): string {
    return text
      .toLowerCase()
      .trim()
      .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?]/g, '') // Remove common punctuation marks
      .replace(/\s+/g, ' '); // Collapse consecutive whitespaces into a single space
  }

  /**
   * Helper to calculate prompt SHA-256 hash for cache keys and audit logs.
   */
  public static calculatePromptHash(
    systemPrompt: string,
    history: LLMRequestMessage[],
    userMessage: string
  ): string {
    const normalizedUserMsg = this.normalizeText(userMessage);
    const normalizedHistory = history.map((h) => ({
      role: h.role,
      content: this.normalizeText(h.content),
    }));

    const combined = `${systemPrompt}|||${JSON.stringify(normalizedHistory)}|||${normalizedUserMsg}`;
    return crypto.createHash('sha256').update(combined).digest('hex');
  }

  /**
   * Initializes the Circuit Breaker for LLM calls if enabled.
   */
  private static getCircuitBreaker(): CircuitBreaker<any[], any> {
    if (this.circuitBreaker) {
      return this.circuitBreaker;
    }

    const runLLMChainBound = this.runLLMChain.bind(this);

    const llmTimeout = parseInt(process.env.LLM_TIMEOUT_MS || '20000', 10);

    // Initialize breaker wrapping the raw LLM execution chain
    const breaker = new CircuitBreaker(runLLMChainBound, {
      timeout: llmTimeout, // configurable timeout per attempt
      errorThresholdPercentage: 100, // Open after 100% of consecutive attempts fail
      volumeThreshold: 3, // Trigger breaker after 3 failures
      resetTimeout: 30000, // Half-open after 30 seconds
    });

    // Event listener logging
    breaker.on('open', () => {
      console.warn('[CIRCUIT-BREAKER] LLM service circuit breaker OPENED due to consecutive failures.');
    });

    breaker.on('halfOpen', () => {
      console.log('[CIRCUIT-BREAKER] LLM service circuit breaker entering HALF-OPEN state.');
    });

    breaker.on('close', () => {
      console.log('[CIRCUIT-BREAKER] LLM service circuit breaker CLOSED successfully.');
    });

    breaker.fallback(() => {
      console.warn('[CIRCUIT-BREAKER] LLM service circuit breaker is OPEN. Executing compliant fallback deflection.');
      return {
        content: "Mr. Finley is temporarily resting his mind due to high connection volume. Let's redirect our conversation to standard educational concepts regarding markets, risk-management, or budgeting principles.",
        modelUsed: 'Circuit-Breaker-Fallback'
      };
    });

    this.circuitBreaker = breaker;
    return this.circuitBreaker!;
  }

  /**
   * Execute Chat completion with semantic caching, resilient model cascade, and circuit breaking.
   */
  public static async executeChat(
    systemPrompt: string,
    history: LLMRequestMessage[],
    userMessage: string,
    options?: { skipCache?: boolean; trace?: any }
  ): Promise<LLMResponse> {
    const startTime = Date.now();
    const promptHash = this.calculatePromptHash(systemPrompt, history, userMessage);
    const cacheKey = `stb:llmcache:${promptHash}`;

    const cacheEnabled = process.env.CACHE_ENABLED === 'true';
    const cacheTtlMinutes = parseInt(process.env.CACHE_TTL_MINUTES || '120', 10);
    const skipCache = options?.skipCache || false;

    // 1. Semantic Cache check
    if (cacheEnabled && !skipCache) {
      try {
        console.log(`[SEMANTIC-CACHE] Checking semantic cache for: "${userMessage.substring(0, 30)}..."`);
        const semanticHit = await SemanticCacheService.get(userMessage);
        if (semanticHit) {
          const latencyMs = Date.now() - startTime;
          console.log(`[SEMANTIC-CACHE] Cache hit! Latency: ${latencyMs}ms`);
          return {
            content: semanticHit.content,
            modelUsed: 'Redis-Semantic-Cache',
            latencyMs,
            promptHash,
            promptVersion: this.PROMPT_VERSION,
          };
        }
        console.log('[SEMANTIC-CACHE] Cache miss.');
      } catch (err) {
        console.error('[SEMANTIC-CACHE] Failed to query semantic cache:', err);
      }
    }

    // 2. Invoke LLM Chain (with Opossum Circuit Breaker wrapper if toggled)
    let content: string;
    let modelUsed: string;

    const circuitBreakerEnabled = process.env.CIRCUIT_BREAKER_ENABLED === 'true';

    try {
      if (circuitBreakerEnabled) {
        console.log('[CIRCUIT-BREAKER] Routing LLM execution through Opossum Circuit Breaker...');
        const breaker = this.getCircuitBreaker();
        const breakerRes = await breaker.fire(systemPrompt, history, userMessage, cacheKey);
        content = breakerRes.content;
        modelUsed = breakerRes.modelUsed;
      } else {
        // Run cascade chain directly
        const result = await this.runLLMChain(systemPrompt, history, userMessage, cacheKey);
        content = result.content;
        modelUsed = result.modelUsed;
      }

      // Anonymize model name to prevent vendor information leakage
      const haikuModelName = process.env.ANTHROPIC_MODEL || 'claude-3-haiku-20240307';
      const sonnetModelName = process.env.ANTHROPIC_SONNET_MODEL || 'claude-3-5-sonnet-20240620';
      const backupModelName = process.env.DEFAULT_MODEL || 'gpt-4o-mini';

      let anonymizedModel = modelUsed;
      if (modelUsed === haikuModelName) {
        anonymizedModel = 'primary-llm';
      } else if (modelUsed === sonnetModelName) {
        anonymizedModel = 'secondary-llm';
      } else if (modelUsed === backupModelName) {
        anonymizedModel = 'fallback-llm';
      } else if (modelUsed.toLowerCase().includes('haiku')) {
        anonymizedModel = 'primary-llm';
      } else if (modelUsed.toLowerCase().includes('sonnet')) {
        anonymizedModel = 'secondary-llm';
      } else if (modelUsed.toLowerCase().includes('gpt-4') || modelUsed.toLowerCase().includes('local-llm')) {
        anonymizedModel = 'fallback-llm';
      }
      modelUsed = anonymizedModel;

      const latencyMs = Date.now() - startTime;

      // 3. Write semantic cache to Redis if successful and allowed
      if (
        cacheEnabled &&
        !skipCache &&
        modelUsed !== 'Circuit-Breaker-Fallback' &&
        modelUsed !== 'Redis-Semantic-Fallback'
      ) {
        try {
          await SemanticCacheService.set(userMessage, content, modelUsed);
          console.log('[SEMANTIC-CACHE] Successfully cached response in Redis.');
        } catch (err) {
          console.error('[SEMANTIC-CACHE] Failed to write cache to Redis:', err);
        }
      }

      const isCircuitOpen = modelUsed === 'Circuit-Breaker-Fallback';

      return {
        content,
        modelUsed,
        latencyMs,
        promptHash,
        promptVersion: this.PROMPT_VERSION,
        circuitOpen: isCircuitOpen,
      };
    } catch (err: any) {
      const latencyMs = Date.now() - startTime;
      console.error('[LLM-SERVICE] Critical execution failure:', err);
      return {
        content: 'Mr. Finley is temporarily unavailable to discuss financial concepts due to technical difficulties. Please try again shortly.',
        modelUsed: 'Fallback-Error-Redirection',
        latencyMs,
        promptHash,
        promptVersion: this.PROMPT_VERSION,
        circuitOpen: false,
      };
    }
  }

  /**
   * Executes the actual LLM fallback chain.
   */
  private static async runLLMChain(
    systemPrompt: string,
    history: LLMRequestMessage[],
    userMessage: string,
    cacheKey?: string
  ): Promise<{ content: string; modelUsed: string }> {
    const rawKey = process.env.ANTHROPIC_API_KEY;
    const anthropicKey = rawKey && rawKey !== 'PLACEHOLDER_FOR_ANTHROPIC_API_KEY' ? rawKey : undefined;
    const haikuModel = process.env.ANTHROPIC_MODEL || 'claude-3-haiku-20240307';
    const sonnetModel = process.env.ANTHROPIC_SONNET_MODEL || 'claude-3-5-sonnet-20240620';
    const backupModel = process.env.DEFAULT_MODEL || 'gpt-4o-mini';
 
     // 1. Try Claude Haiku (Primary)
     if (anthropicKey) {
       try {
         console.log(`[LLM-FALLBACK] Step 1: Requesting Claude Haiku (${haikuModel})...`);
         const content = await this.callAnthropicMessagesApi(
           anthropicKey,
           haikuModel,
           systemPrompt,
           history,
           userMessage
         );
         console.log('[LLM-FALLBACK] Step 1 SUCCESS: Claude Haiku responded.');
         return { content, modelUsed: haikuModel };
       } catch (err) {
         console.error(`[LLM-FALLBACK] Step 1 FAILED (Haiku): ${err instanceof Error ? err.message : String(err)}`);
       }
     }
 
     // 2. Try Claude Sonnet (Secondary)
     if (anthropicKey) {
       try {
         console.log(`[LLM-FALLBACK] Step 2: Requesting Claude Sonnet (${sonnetModel})...`);
         const content = await this.callAnthropicMessagesApi(
           anthropicKey,
           sonnetModel,
           systemPrompt,
           history,
           userMessage
         );
         console.log('[LLM-FALLBACK] Step 2 SUCCESS: Claude Sonnet responded.');
         return { content, modelUsed: sonnetModel };
       } catch (err) {
         console.error(`[LLM-FALLBACK] Step 2 FAILED (Sonnet): ${err instanceof Error ? err.message : String(err)}`);
       }
     }
 
      // 3. Try Cached Safe Fallback from Redis
      try {
        console.log('[LLM-FALLBACK] Step 3: Checking semantic cache for any historical cached answer...');
        const cachedFallback = await SemanticCacheService.get(userMessage);
        if (cachedFallback) {
          console.log('[LLM-FALLBACK] Step 3 SUCCESS: Recovered cached fallback.');
          return { content: cachedFallback.content, modelUsed: 'Redis-Semantic-Fallback' };
        }
        console.log('[LLM-FALLBACK] Step 3 FAILED: No cache found.');
      } catch (err) {
        console.error('[LLM-FALLBACK] Step 3 FAILED (Redis cache query error):', err);
      }
 
     // 4. Try Backup OpenAI-Compatible LLM API
     try {
       console.log(`[LLM-FALLBACK] Step 4: Requesting backup model (${backupModel})...`);
       const messages = [
         { role: 'system' as const, content: systemPrompt },
         ...history.map((h) => ({
           role: h.role === 'assistant' ? ('assistant' as const) : ('user' as const),
           content: h.content,
         })),
         { role: 'user' as const, content: userMessage },
       ];
       const content = await this.callOpenAiCompatibleApi(backupModel, messages);
       console.log('[LLM-FALLBACK] Step 4 SUCCESS: Backup model responded.');
       return { content, modelUsed: backupModel };
     } catch (err) {
       console.error(`[LLM-FALLBACK] Step 4 FAILED (Backup Model): ${err instanceof Error ? err.message : String(err)}`);
     }

    // 5. Ultimate Compliant Redirect Error
    console.error('[LLM-FALLBACK] All cascading models and cache lookups failed.');
    throw new Error('All configured LLM providers and semantic cache recovery fallbacks failed to respond.');
  }

  /**
   * Performs the HTTP request to the Native Anthropic Messages API.
   */
  private static async callAnthropicMessagesApi(
    apiKey: string,
    model: string,
    systemPrompt: string,
    history: LLMRequestMessage[],
    userMessage: string
  ): Promise<string> {
    const apiUrl = 'https://api.anthropic.com/v1/messages';

    const formattedMessages = [
      ...history.map((h) => ({
        role: h.role === 'assistant' ? ('assistant' as const) : ('user' as const),
        content: h.content,
      })),
      {
        role: 'user' as const,
        content: userMessage,
      }
    ];

    const llmTimeout = parseInt(process.env.LLM_TIMEOUT_MS || '20000', 10);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), llmTimeout); // configurable timeout

    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: model,
          max_tokens: process.env.LLM_MAX_TOKENS ? parseInt(process.env.LLM_MAX_TOKENS, 10) : 1024,
          system: systemPrompt,
          messages: formattedMessages,
          temperature: 0.0,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Anthropic base responded with status ${response.status}: ${errorText}`);
      }

      const data = await response.json();
      
      if (!data.content || data.content.length === 0 || !data.content[0].text) {
        throw new Error('Anthropic API returned empty or invalid response format.');
      }

      return data.content[0].text;
    } catch (err: unknown) {
      clearTimeout(timeoutId);
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('Anthropic API request timed out after 20 seconds.');
      }
      throw err;
    }
  }

  /**
   * Performs the HTTP request to the OpenAI-compatible standard LLM endpoint.
   */
  private static async callOpenAiCompatibleApi(
    model: string,
    messages: { role: 'system' | 'user' | 'assistant'; content: string }[]
  ): Promise<string> {
    const apiKey = process.env.LLM_API_KEY;
    const apiBaseUrl = process.env.LLM_API_BASE_URL || 'https://api.openai.com/v1';

    if (!apiKey) {
      throw new Error('Configuration error: LLM_API_KEY is not defined.');
    }

    const apiUrl = `${apiBaseUrl}/chat/completions`;

    const llmTimeout = parseInt(process.env.LLM_TIMEOUT_MS || '20000', 10);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), llmTimeout); // configurable timeout

    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: model,
          messages: messages,
          temperature: 0.0,
          max_tokens: process.env.LLM_MAX_TOKENS ? parseInt(process.env.LLM_MAX_TOKENS, 10) : 1024,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`LLM API base responded with status ${response.status}: ${errorText}`);
      }

      const data = await response.json();
      
      if (!data.choices || data.choices.length === 0 || !data.choices[0].message || !data.choices[0].message.content) {
        throw new Error('LLM API returned empty or invalid response format.');
      }

      return data.choices[0].message.content;
    } catch (err: unknown) {
      clearTimeout(timeoutId);
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('LLM API request timed out after 20 seconds.');
      }
      throw err;
    }
  }
}
