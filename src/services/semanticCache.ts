import crypto from 'crypto';
import redis from '../config/redis';
import env from '../config/env';

export interface SemanticCacheHit {
  content: string;
  modelUsed: string;
  similarity: number;
}

export class SemanticCacheService {
  private static readonly PROMPT_PREFIX = 'stb:semantic_cache:prompt:';
  private static readonly RESPONSE_PREFIX = 'stb:semantic_cache:response:';
  private static readonly MAX_INDEXED_PROMPTS = 1000;
  private static readonly SCAN_COUNT = 50;

  private static readonly STOP_WORDS = new Set([
    // English
    'what', 'is', 'a', 'an', 'the', 'and', 'or', 'but', 'if', 'then', 'else', 'to', 'of', 'in', 'for', 'on', 'with', 'at', 'by', 'from', 'about', 'tell', 'me', 'how', 'works', 'explain', 'can', 'you', 'get', 'give', 'please', 'show', 'describe', 'some', 'any', 'my', 'your', 'i', 'we', 'they', 'he', 'she', 'it', 'do', 'does', 'did', 'percent', 'percentage', 'dollars', 'dollar', 'usd', 'eur', 'cents', 'cent',
    // Spanish
    'que', 'es', 'un', 'una', 'el', 'la', 'y', 'o', 'pero', 'si', 'entonces', 'a', 'de', 'en', 'para', 'con', 'por', 'sobre', 'dime', 'me', 'como', 'funciona', 'explica', 'puedes', 'tu', 'obtener', 'dar', 'por favor', 'muestra', 'describe', 'algun', 'algunos', 'mi', 'su', 'yo', 'nosotros', 'ellos', 'hace', 'hacen', 'hizo', 'usted', 'ustedes', 'ciento', 'porciento', 'porcentaje', 'dolares', 'dolar', 'euros', 'euro'
  ]);

  /**
   * Simple stemmer for English and Spanish to normalize roots, plurals, and common verb suffixes.
   */
  private static stem(word: string): string {
    if (word.length <= 3) return word;
    // 1. Strip Spanish/English plural and verb tense suffixes
    let stemmed = word.replace(/(?:as|es|os|an|amos|aron|ando|ado|s)$/, '');
    // 2. Strip trailing grammatical vowels typical of Spanish/Romance word endings
    stemmed = stemmed.replace(/(?:a|e|o)$/, '');
    // 3. Strip English continuous/past verb endings
    stemmed = stemmed.replace(/(?:ing|ed)$/, '');
    return stemmed.length > 2 ? stemmed : word;
  }

  /**
   * Helper to normalize text (lowercase, collapse spaces, strip common punctuation).
   */
  private static normalizeText(text: string): string {
    return text
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Tokenizes text into features (words and character trigrams) to capture semantics and grammatical inflections.
   */
  private static getFeatures(text: string): Map<string, number> {
    const features = new Map<string, number>();
    const cleaned = this.normalizeText(text);
    const words = cleaned.split(/\s+/).filter((w) => w.length > 0);

    // 1. Add word tokens (excluding stop words and stemmed)
    for (const word of words) {
      if (word.length > 2 && !this.STOP_WORDS.has(word)) {
        const stemmed = this.stem(word);
        features.set(stemmed, (features.get(stemmed) || 0) + 1.0);
      }
    }

    // 2. Add character trigrams to handle typos and grammatical tenses/inflections
    for (const word of words) {
      if (word.length >= 3 && !this.STOP_WORDS.has(word)) {
        const stemmed = this.stem(word);
        for (let i = 0; i <= stemmed.length - 3; i++) {
          const trigram = `_trig_${stemmed.substring(i, i + 3)}`;
          features.set(trigram, (features.get(trigram) || 0) + 0.4); // Lower weight for trigrams
        }
      }
    }

    return features;
  }

  /**
   * Calculates cosine similarity between two feature maps.
   */
  private static calculateCosineSimilarity(text1: string, text2: string): number {
    const f1 = this.getFeatures(text1);
    const f2 = this.getFeatures(text2);

    const allKeys = new Set([...f1.keys(), ...f2.keys()]);
    let dotProduct = 0;
    let mag1 = 0;
    let mag2 = 0;

    for (const key of allKeys) {
      const v1 = f1.get(key) || 0;
      const v2 = f2.get(key) || 0;
      dotProduct += v1 * v2;
      mag1 += v1 * v1;
      mag2 += v2 * v2;
    }

    if (mag1 === 0 || mag2 === 0) return 0;
    return dotProduct / (Math.sqrt(mag1) * Math.sqrt(mag2));
  }

  /**
   * Checks the cache for a semantic or exact match.
   */
  public static async get(prompt: string): Promise<SemanticCacheHit | null> {
    const cacheEnabled = process.env.CACHE_ENABLED === 'true';
    if (!cacheEnabled) return null;

    const normalized = this.normalizeText(prompt);
    if (!normalized) return null;

    // Generate prompt hash
    const hash = crypto.createHash('sha256').update(normalized).digest('hex');

    // 1. Exact match fast-path
    const exactResponse = await redis.get(`${this.RESPONSE_PREFIX}${hash}`);
    if (exactResponse) {
      try {
        const parsed = JSON.parse(exactResponse);
        console.log(`[SEMANTIC-CACHE] Exact cache hit for hash: ${hash}`);
        return {
          content: parsed.content,
          modelUsed: parsed.modelUsed || 'Redis-Exact-Cache',
          similarity: 1.0,
        };
      } catch (err) {
        console.error('[SEMANTIC-CACHE] Error parsing exact cache response:', err);
      }
    }

    // 2. Semantic lookup fallback
    console.log('[SEMANTIC-CACHE] Exact match missed. Scanning for semantically similar prompts...');
    
    // Fetch all active prompt index keys using SCAN
    const storedPrompts: Record<string, string> = {};
    let cursor = '0';
    try {
      do {
        const scanResult = await redis.scan(cursor, 'MATCH', `${this.PROMPT_PREFIX}*`, 'COUNT', this.SCAN_COUNT);
        cursor = scanResult[0];
        const keys = scanResult[1];
        if (keys.length > 0) {
          const pipeline = redis.pipeline();
          for (const key of keys) {
            pipeline.get(key);
          }
          const values = await pipeline.exec();
          if (values) {
            for (let i = 0; i < keys.length; i++) {
              const key = keys[i];
              const execResult = values[i];
              const val = execResult && execResult[1] ? (execResult[1] as string) : null;
              if (val) {
                const storedHash = key.substring(this.PROMPT_PREFIX.length);
                storedPrompts[storedHash] = val;
              }
            }
          }
        }

        if (Object.keys(storedPrompts).length >= this.MAX_INDEXED_PROMPTS) {
          console.warn(`[SEMANTIC-CACHE] Max indexed prompts limit (${this.MAX_INDEXED_PROMPTS}) reached. Stopping scan.`);
          cursor = '0';
        }
      } while (cursor !== '0');
    } catch (err) {
      console.error('[SEMANTIC-CACHE] Failed to scan prompt index keys:', err);
      return null;
    }

    if (Object.keys(storedPrompts).length === 0) {
      return null;
    }

    const threshold = env.SEMANTIC_CACHE_THRESHOLD;
    let bestHash: string | null = null;
    let bestPrompt: string | null = null;
    let bestScore = 0;

    for (const [storedHash, storedPromptText] of Object.entries(storedPrompts)) {
      const similarity = this.calculateCosineSimilarity(normalized, storedPromptText);
      if (similarity > bestScore) {
        bestScore = similarity;
        bestHash = storedHash;
        bestPrompt = storedPromptText;
      }
    }

    if (bestScore >= threshold && bestHash) {
      console.log(
        `[SEMANTIC-CACHE] Semantic cache hit! Score: ${bestScore.toFixed(3)} (Threshold: ${threshold})`
      );
      console.log(`[SEMANTIC-CACHE] Matched query: "${bestPrompt}"`);

      const responseData = await redis.get(`${this.RESPONSE_PREFIX}${bestHash}`);
      if (responseData) {
        try {
          const parsed = JSON.parse(responseData);
          const ttlSeconds = parseInt(process.env.CACHE_TTL_MINUTES || '120', 10) * 60;
          
          // Populate the exact match index to optimize future requests for the new prompt variation
          await redis.set(
            `${this.RESPONSE_PREFIX}${hash}`,
            JSON.stringify({ content: parsed.content, modelUsed: `${parsed.modelUsed} (Semantic)` }),
            'EX',
            ttlSeconds
          );
          await redis.set(
            `${this.PROMPT_PREFIX}${hash}`,
            normalized,
            'EX',
            ttlSeconds
          );

          return {
            content: parsed.content,
            modelUsed: `${parsed.modelUsed} (Semantic)`,
            similarity: bestScore,
          };
        } catch (err) {
          console.error('[SEMANTIC-CACHE] Error parsing semantic cache response:', err);
        }
      }
    } else {
      console.log(`[SEMANTIC-CACHE] No semantic match found. Best score was: ${bestScore.toFixed(3)}`);
    }

    return null;
  }

  /**
   * Caches a new prompt and response pair.
   */
  public static async set(prompt: string, content: string, modelUsed: string): Promise<void> {
    const cacheEnabled = process.env.CACHE_ENABLED === 'true';
    if (!cacheEnabled) return;

    const normalized = this.normalizeText(prompt);
    if (!normalized) return;

    const hash = crypto.createHash('sha256').update(normalized).digest('hex');
    const ttlSeconds = parseInt(process.env.CACHE_TTL_MINUTES || '120', 10) * 60;

    // Save response payload
    await redis.set(
      `${this.RESPONSE_PREFIX}${hash}`,
      JSON.stringify({ content, modelUsed }),
      'EX',
      ttlSeconds
    );

    // Register in prompt index for future similarity scans with matching TTL
    await redis.set(
      `${this.PROMPT_PREFIX}${hash}`,
      normalized,
      'EX',
      ttlSeconds
    );
    console.log(`[SEMANTIC-CACHE] Cached response and indexed prompt for hash: ${hash}`);
  }
}
