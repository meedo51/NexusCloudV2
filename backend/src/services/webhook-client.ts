import http from 'http';
import https from 'https';
import dns from 'dns';
import net from 'net';
import axios, { AxiosInstance } from 'axios';
import { isIpBlocked, validateWebhookUrl } from './webhook-validator';

const MAX_PAYLOAD_BYTES = 1024 * 1024; // 1 MB cap
const WEBHOOK_TIMEOUT_MS = 5000;       // 5 seconds strict timeout

/**
 * Custom DNS Lookup hook for HTTP/HTTPS agents to prevent DNS Rebinding attacks.
 * Resolves hostname, evaluates all candidate IPs against the blocklist, and
 * aborts connection before TCP socket establishment if a private/internal IP is returned.
 */
export function ssrfDnsLookup(
  hostname: string,
  options: any,
  callback?: (err: Error | null, address?: any, family?: number) => void
): void {
  const cb = typeof options === 'function' ? options : callback;
  if (!cb) return;

  const opts = typeof options === 'object' ? options : {};

  // 1. Direct IP check
  if (net.isIP(hostname)) {
    if (isIpBlocked(hostname)) {
      const err: any = new Error(
        `[SSRF Protection] Connection refused: direct IP ${hostname} is in a restricted CIDR block.`
      );
      err.code = 'ERR_SSRF_BLOCKED';
      return cb(err);
    }
    return cb(null, hostname, net.isIPv4(hostname) ? 4 : 6);
  }

  // 2. Reject internal domain naming patterns
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    const err: any = new Error(`[SSRF Protection] Connection refused: domain ${hostname} is restricted.`);
    err.code = 'ERR_SSRF_BLOCKED';
    return cb(err);
  }

  // 3. Resolve all DNS records and test all returned addresses against blocklist
  dns.lookup(hostname, { all: true }, (err, addresses) => {
    if (err) return cb(err);

    if (!addresses || addresses.length === 0) {
      return cb(new Error(`DNS resolution returned 0 addresses for host: ${hostname}`));
    }

    // Validate every resolved IP address
    for (const item of addresses) {
      if (isIpBlocked(item.address)) {
        const blockErr: any = new Error(
          `[SSRF/DNS Rebinding Blocked] Hostname ${hostname} resolved to protected internal address ${item.address}. Connection aborted before TCP handshake.`
        );
        blockErr.code = 'ERR_SSRF_BLOCKED';
        return cb(blockErr);
      }
    }

    if (opts && opts.all) {
      return cb(null, addresses as any);
    }

    // Handshake will only proceed to this verified non-internal IP
    cb(null, addresses[0].address, addresses[0].family);
  });
}

// Dedicated Agents enforcing custom DNS lookup and connection timeouts
const secureHttpAgent = new http.Agent({
  lookup: ssrfDnsLookup,
  keepAlive: false,
  timeout: WEBHOOK_TIMEOUT_MS,
});

const secureHttpsAgent = new https.Agent({
  lookup: ssrfDnsLookup,
  keepAlive: false,
  timeout: WEBHOOK_TIMEOUT_MS,
});

/**
 * Pre-configured Axios instance for hardened webhook delivery.
 * - Enforces DNS Rebinding protection via custom lookup hook
 * - 5-second strict connection & response timeout
 * - 1MB maximum allowable response payload
 * - Prevents proxy bypasses
 */
export const secureWebhookClient: AxiosInstance = axios.create({
  httpAgent: secureHttpAgent,
  httpsAgent: secureHttpsAgent,
  proxy: false, // Ensure requests bypass any ambient proxy and go through secure agents
  timeout: WEBHOOK_TIMEOUT_MS, // 5-second total timeout
  maxContentLength: MAX_PAYLOAD_BYTES, // 1MB response size limit
  maxBodyLength: MAX_PAYLOAD_BYTES,
  headers: {
    'User-Agent': 'NexusCloud-Automations/2.0 (+https://cloud.s2u.me)',
    'Content-Type': 'application/json',
  },
  validateStatus: () => true, // Return response without throwing on 4xx/5xx to log HTTP status
});

export interface WebhookDispatchOptions {
  url: string;
  payload: Record<string, any>;
  headers?: Record<string, string>;
}

export interface WebhookDispatchResult {
  success: boolean;
  statusCode?: number;
  data?: any;
  error?: string;
  durationMs: number;
}

/**
 * Securely dispatches an outgoing webhook after full scheme & IP verification.
 */
export async function dispatchSecureWebhook(options: WebhookDispatchOptions): Promise<WebhookDispatchResult> {
  const startTime = Date.now();

  // Phase 1 URL & Scheme validation
  const validation = validateWebhookUrl(options.url);
  if (!validation.valid || !validation.url) {
    return {
      success: false,
      error: validation.error || 'URL validation failed',
      durationMs: Date.now() - startTime,
    };
  }

  try {
    const response = await secureWebhookClient.post(options.url, options.payload, {
      headers: options.headers,
    });

    const isOk = response.status >= 200 && response.status < 300;
    return {
      success: isOk,
      statusCode: response.status,
      data: response.data,
      durationMs: Date.now() - startTime,
      error: !isOk ? `HTTP Error ${response.status} ${response.statusText}` : undefined,
    };
  } catch (err: any) {
    let errorMsg = err.message || 'Webhook request failed';
    if (err.code === 'ERR_SSRF_BLOCKED' || err.message?.includes('SSRF')) {
      errorMsg = `Security Violation: ${err.message}`;
    } else if (err.code === 'ECONNABORTED' || err.message?.includes('timeout')) {
      errorMsg = `Connection timeout: request exceeded ${WEBHOOK_TIMEOUT_MS}ms`;
    } else if (err.message?.includes('maxContentLength')) {
      errorMsg = `Response payload exceeded 1MB limit`;
    }

    return {
      success: false,
      error: errorMsg,
      durationMs: Date.now() - startTime,
    };
  }
}

