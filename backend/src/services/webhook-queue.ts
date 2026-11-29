import Queue, { Job } from 'bull';
import { dispatchSecureWebhook, WebhookDispatchOptions, WebhookDispatchResult } from './webhook-client';
import { prepare } from '../database';
import { v4 as uuidv4 } from 'uuid';

export interface WebhookJobData {
  userId: string;
  ruleId?: string;
  ruleName?: string;
  event: string;
  url: string;
  payload: Record<string, any>;
  headers?: Record<string, string>;
}

const REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379';

// Flag to track whether Bull Redis connection is active
let isRedisAvailable = false;
let bullQueue: Queue.Queue<WebhookJobData> | null = null;

try {
  bullQueue = new Queue<WebhookJobData>('nexuscloud-webhooks', REDIS_URL, {
    defaultJobOptions: {
      attempts: 3, // Maximum 3 retries
      backoff: {
        type: 'exponential',
        delay: 1000, // 1s, 2s, 4s exponential backoff
      },
      timeout: 10000, // Overall job safety timeout
      removeOnComplete: true,
      removeOnFail: false,
    },
    settings: {
      maxStalledCount: 2,
    },
  });

  bullQueue.on('ready', () => {
    isRedisAvailable = true;
    console.log('[Webhook Queue] Bull Redis connection established');
  });

  bullQueue.on('error', (err: any) => {
    isRedisAvailable = false;
    // Non-fatal warning if Redis is not running in local container environment
  });

  // Bull Worker Processor
  bullQueue.process(async (job: Job<WebhookJobData>) => {
    const data = job.data;
    const result = await processWebhookJob(data, job.attemptsMade + 1);

    if (!result.success) {
      throw new Error(result.error || 'Webhook delivery failed');
    }

    return result;
  });

  bullQueue.on('failed', async (job, err) => {
    console.warn(`[Webhook Queue] Job ${job.id} failed attempt ${job.attemptsMade} of 3:`, err.message);
  });
} catch (e: any) {
  isRedisAvailable = false;
}

/**
 * Executes the secure webhook dispatch and logs execution audit
 */
async function processWebhookJob(
  data: WebhookJobData,
  attemptNumber: number
): Promise<WebhookDispatchResult> {
  const result = await dispatchSecureWebhook({
    url: data.url,
    payload: data.payload,
    headers: data.headers,
  });

  // Record or update automation logs if ruleId is present
  if (data.userId) {
    try {
      const logId = uuidv4();
      const status = result.success ? 'success' : attemptNumber >= 3 ? 'failed' : 'retry_scheduled';
      await prepare(`
        INSERT INTO automation_logs (id, ruleId, userId, status, details)
        VALUES ($1, $2, $3, $4, $5)
      `).run(
        logId,
        data.ruleId || null,
        data.userId,
        status,
        JSON.stringify({
          url: data.url,
          event: data.event,
          ruleName: data.ruleName || 'Webhook Trigger',
          attempt: attemptNumber,
          statusCode: result.statusCode,
          durationMs: result.durationMs,
          error: result.error,
          timestamp: new Date().toISOString(),
        })
      );
    } catch (logErr: any) {
      console.warn('[Webhook Queue] Failed to record automation log:', logErr.message);
    }
  }

  return result;
}

/**
 * Resilient In-Memory Queue with identical 3-retries + exponential backoff
 * used as seamless fallback when Redis server is not deployed
 */
async function executeWithFallbackBackoff(data: WebhookJobData): Promise<WebhookDispatchResult> {
  const maxAttempts = 3;
  let lastResult: WebhookDispatchResult = { success: false, durationMs: 0, error: 'Not executed' };

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    lastResult = await processWebhookJob(data, attempt);
    if (lastResult.success) {
      return lastResult;
    }

    // If SSRF blocked or URL invalid, do not retry
    if (lastResult.error?.includes('Security Violation') || lastResult.error?.includes('Invalid protocol')) {
      break;
    }

    if (attempt < maxAttempts) {
      // Exponential backoff: 1000ms, 2000ms
      const backoffDelay = 1000 * Math.pow(2, attempt - 1);
      await new Promise(res => setTimeout(res, backoffDelay));
    }
  }

  return lastResult;
}

/**
 * Enqueue a webhook job into the hardened queue.
 * Dispatches through Bull when Redis is active; otherwise executes via fallback worker
 * with strict 3-attempt exponential backoff.
 */
export async function enqueueWebhook(data: WebhookJobData): Promise<void> {
  if (isRedisAvailable && bullQueue) {
    try {
      await bullQueue.add(data, {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 1000,
        },
      });
      return;
    } catch {
      // Fallback if Redis fails at runtime
    }
  }

  // Execute asynchronously in background with retry backoff
  setImmediate(() => {
    executeWithFallbackBackoff(data).catch(err => {
      console.error('[Webhook Fallback Error]:', err.message);
    });
  });
}

