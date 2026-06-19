import { Langfuse } from 'langfuse';

class LangfuseService {
  private langfuse: Langfuse | null = null;
  private enabled: boolean = false;

  constructor() {
    const publicKey = process.env.LANGFUSE_PUBLIC_KEY;
    const secretKey = process.env.LANGFUSE_SECRET_KEY;
    const baseUrl = process.env.LANGFUSE_BASE_URL || 'https://cloud.langfuse.com';

    if (
      publicKey &&
      secretKey &&
      publicKey !== 'PLACEHOLDER' &&
      secretKey !== 'PLACEHOLDER' &&
      !publicKey.includes('mock') &&
      !secretKey.includes('mock')
    ) {
      try {
        this.langfuse = new Langfuse({ publicKey, secretKey, baseUrl });
        this.enabled = true;
        console.log('[LANGFUSE] Client initialized successfully.');
      } catch (err) {
        console.error('[LANGFUSE] Failed to initialize Langfuse Client SDK:', err);
      }
    } else {
      if (process.env.NODE_ENV !== 'test') {
        console.log('[LANGFUSE] Client disabled (missing, mock, or placeholder keys).');
      }
    }
  }

  /**
   * Start a new trace.
   */
  public getTrace(options: {
    id?: string;
    name: string;
    userId?: string;
    sessionId?: string;
    input?: any;
    output?: any;
    metadata?: any;
    tags?: string[];
  }): any {
    if (!this.enabled || !this.langfuse) {
      return this.createMockTrace();
    }
    try {
      return this.langfuse.trace(options);
    } catch (err) {
      console.error('[LANGFUSE] Failed to create trace:', err);
      return this.createMockTrace();
    }
  }

  /**
   * Flush all buffered tracing events to Langfuse.
   */
  public async flush(): Promise<void> {
    if (!this.enabled || !this.langfuse) return;
    try {
      await this.langfuse.flushAsync();
    } catch (err) {
      console.error('[LANGFUSE] Failed to flush tracing events:', err);
    }
  }

  /**
   * Helper to create a fully type-compatible mock trace/span object.
   */
  private createMockTrace(): any {
    const mockObs: any = {
      update: () => mockObs,
      end: () => mockObs,
      span: () => mockObs,
      generation: () => mockObs,
      event: () => mockObs,
      score: () => mockObs,
    };
    return mockObs;
  }
}

export const langfuseService = new LangfuseService();
