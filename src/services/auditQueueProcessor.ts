import redis from '../config/redis';
import { AuditLog } from '../models/AuditLog';
import * as Sentry from '@sentry/node';

export class AuditQueueProcessor {
  private static readonly QUEUE_KEY = 'stb:audit_queue';
  private static isRunning = false;

  /**
   * Starts the background sequential audit log queue consumer.
   */
  public static startWorker(): void {
    if (this.isRunning) {
      return;
    }
    this.isRunning = true;
    console.log('[AUDIT-WORKER] Starting background immutable ledger worker queue processor...');
    
    // Kick off asynchronous loop without blocking the main event loop
    this.processLoop().catch((err) => {
      console.error('[AUDIT-WORKER] Background loop processor crashed:', err);
    });
  }

  /**
   * Gracefully stops the worker process loop.
   */
  public static stopWorker(): void {
    this.isRunning = false;
    console.log('[AUDIT-WORKER] Background ledger worker shutdown signal received.');
  }

  /**
   * Sequentially pulls and processes items from the Redis list queue.
   */
  private static async processLoop(): Promise<void> {
    while (this.isRunning) {
      let rawItem: string | null = null;
      try {
        // Pop the first item from the Redis queue list (FIFO)
        rawItem = await redis.lpop(this.QUEUE_KEY);
        if (!rawItem) {
          // If queue is empty, sleep for 100ms to save CPU
          await new Promise((resolve) => setTimeout(resolve, 100));
          continue;
        }

        const params = JSON.parse(rawItem);

        // Process audit log blockchain chain insertion sequentially.
        // Retry on duplicate sequence_number (E11000) — a synchronous-fallback
        // writer won the tip during a Redis flap; re-chaining is expected, not
        // an error worth alerting on.
        const MAX_LEDGER_RETRIES = 5;
        let attempt = 0;
        // eslint-disable-next-line no-constant-condition
        while (true) {
          try {
            await new AuditLog(params).save();
            break;
          } catch (saveErr: any) {
            if (saveErr?.code === 11000 && attempt < MAX_LEDGER_RETRIES) {
              attempt += 1;
              continue;
            }
            throw saveErr;
          }
        }
      } catch (err: any) {
        console.error('[AUDIT-WORKER] Critical failure writing queued audit log block:', err);
        Sentry.captureException(err, {
          tags: {
            logType: 'audit_queue_worker_failure',
          },
        });
        
        // Zero-Loss re-enqueue: push the failed block back to the front of the queue to retry
        if (rawItem) {
          try {
            await redis.lpush(this.QUEUE_KEY, rawItem);
            console.log('[AUDIT-WORKER] Successfully re-enqueued failed log block for retry.');
          } catch (redisErr) {
            console.error('[AUDIT-WORKER] Failed to re-enqueue item back to Redis:', redisErr);
          }
        }
        
        // Sleep 1 second before retrying to prevent rapid error storm
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
  }
}
