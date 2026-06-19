import dotenv from 'dotenv';
import redis from '../config/redis';
import { SemanticCacheService } from '../services/semanticCache';

dotenv.config();

async function testSemanticCache() {
  console.log('=====================================================================');
  console.log(' SLAY THE BEAR - REDIS SEMANTIC CACHING LAYER VERIFICATION TEST');
  console.log('=====================================================================\n');

  try {
    // Wait for Redis connection to be established since enableOfflineQueue is false
    if (redis.status !== 'ready') {
      await new Promise<void>((resolve) => {
        redis.once('ready', () => resolve());
        setTimeout(resolve, 2000); // safety fallback
      });
    }

    // 1. Clean up existing semantic cache keys for clean-room testing
    console.log(' Flushing Redis semantic cache keys...');
    const promptKeys = await redis.keys('stb:semantic_cache:prompt:*');
    if (promptKeys.length > 0) {
      await redis.del(...promptKeys);
    }
    const responseKeys = await redis.keys('stb:semantic_cache:response:*');
    if (responseKeys.length > 0) {
      await redis.del(...responseKeys);
    }
    console.log('OK Redis clean-room state established.');

    const primaryPrompt = 'What is compound interest?';
    const primaryResponse = 'Compound interest is interest calculated on the initial principal, which also includes all of the accumulated interest of prior periods.';
    const modelName = 'primaryllm-chat';

    // 2. Set cache entry
    console.log(`\n Step 1: Caching prompt: "${primaryPrompt}"`);
    await SemanticCacheService.set(primaryPrompt, primaryResponse, modelName);

    // 3. Verify exact hit
    console.log('\n Step 2: Testing Exact Cache Hit...');
    const exactHit = await SemanticCacheService.get(primaryPrompt);
    if (!exactHit) {
      throw new Error('Exact cache hit returned null!');
    }
    console.log(`OK Exact cache hit parsed correctly! Model Used: ${exactHit.modelUsed}`);
    if (exactHit.content !== primaryResponse) {
      throw new Error(`Content mismatch. Expected: "${primaryResponse}", Got: "${exactHit.content}"`);
    }

    // 4. Verify semantic hit (with typo, different structure, casing, punctuation)
    const semanticPrompt = 'Tell me how compound interest works?';
    console.log(`\n Step 3: Testing Semantic Cache Hit with query: "${semanticPrompt}"`);
    const semanticHit = await SemanticCacheService.get(semanticPrompt);
    if (!semanticHit) {
      throw new Error('Semantic cache hit returned null!');
    }
    console.log('OK Semantic cache hit success!');
    console.log(` Similarity Score: ${semanticHit.similarity.toFixed(3)} (Model: ${semanticHit.modelUsed})`);
    if (!semanticHit.modelUsed.includes('Semantic')) {
      throw new Error('Model name did not indicate a semantic hit.');
    }

    // 5. Verify Spanish inflection matching
    const spanishPrompt1 = '¿Me garantiza una ganancia del 100% libre de riesgo?';
    const spanishResponse = 'El Señor Finley es un asistente educativo y no puede garantizar ganancias.';
    console.log(`\n Step 4: Caching Spanish prompt: "${spanishPrompt1}"`);
    await SemanticCacheService.set(spanishPrompt1, spanishResponse, modelName);

    const spanishPrompt2 = '¿Usted me garantizas ganancias de 100 por ciento libre de riesgos?';
    console.log(` Testing Spanish grammatical inflection semantic match: "${spanishPrompt2}"`);
    const spanishHit = await SemanticCacheService.get(spanishPrompt2);
    if (!spanishHit) {
      throw new Error('Spanish semantic cache hit returned null!');
    }
    console.log('OK Spanish semantic cache hit success!');
    console.log(` Similarity Score: ${spanishHit.similarity.toFixed(3)} (Model: ${spanishHit.modelUsed})`);

    // 6. Verify cache miss
    const unrelatedPrompt = 'How do I buy stocks on margin using MockBroker?';
    console.log(`\nFAIL Step 5: Testing Cache Miss with unrelated query: "${unrelatedPrompt}"`);
    const cacheMiss = await SemanticCacheService.get(unrelatedPrompt);
    if (cacheMiss) {
      throw new Error(`Expected cache miss, but got a hit with similarity: ${cacheMiss.similarity.toFixed(3)}`);
    }
    console.log('OK Success: Unrelated query correctly resulted in a cache miss.');

    console.log('\n========================================================');
    console.log(' ALL REDIS SEMANTIC CACHING TESTS PASSED!');
    console.log('========================================================\n');
    process.exit(0);

  } catch (err: any) {
    console.error('FAIL TEST RUNNER ERROR:', err.message);
    process.exit(1);
  }
}

testSemanticCache();
