import net from 'net';
import dns from 'dns';

/**
 * Hardcoded restricted CIDR ranges (RFC 1918, Loopback, Link-Local, Cloud Metadata, etc.)
 */
export const RESTRICTED_IPV4_CIDRS: readonly string[] = [
  '0.0.0.0/8',         // Current network (only valid as source)
  '10.0.0.0/8',        // Private network RFC 1918
  '100.64.0.0/10',     // Carrier-grade NAT RFC 6598
  '127.0.0.0/8',       // Loopback RFC 1122
  '169.254.0.0/16',    // Link-local / Cloud metadata (includes 169.254.169.254)
  '172.16.0.0/12',     // Private network RFC 1918 (172.16.0.0 - 172.31.255.255)
  '192.0.0.0/24',      // IETF Protocol Assignments
  '192.0.2.0/24',      // TEST-NET-1 documentation
  '192.88.99.0/24',    // 6to4 relay anycast
  '192.168.0.0/16',    // Private network RFC 1918
  '198.18.0.0/15',     // Network benchmark tests
  '198.51.100.0/24',   // TEST-NET-2 documentation
  '203.0.113.0/24',    // TEST-NET-3 documentation
  '224.0.0.0/4',       // Multicast
  '240.0.0.0/4',       // Reserved for future use
  '255.255.255.255/32' // Broadcast
];

export const RESTRICTED_IPV6_PREFIXES: readonly string[] = [
  '::1',               // Loopback
  '::',                // Unspecified
  '0:0:0:0:0:0:0:1',   // Expanded loopback
  '0:0:0:0:0:0:0:0',   // Expanded unspecified
  'fc',                // Unique Local Address (ULA) fc00::/7 (fc00 - fdff)
  'fd',                // Unique Local Address (ULA)
  'fe8',               // Link-Local fe80::/10
  'fe9',
  'fea',
  'feb',
];

/**
 * Converts an IPv4 dotted-decimal string into an unsigned 32-bit integer.
 */
function ipv4ToLong(ip: string): number {
  const parts = ip.split('.').map(p => parseInt(p, 10));
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

/**
 * Checks whether an IPv4 address falls within a specified CIDR block.
 */
export function matchIPv4CIDR(ip: string, cidr: string): boolean {
  const [rangeIp, prefixStr] = cidr.split('/');
  const prefix = parseInt(prefixStr, 10);
  const ipLong = ipv4ToLong(ip);
  const rangeLong = ipv4ToLong(rangeIp);
  const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
  return (ipLong & mask) === (rangeLong & mask);
}

/**
 * Normalizes an IPv6 address string and extracts any embedded IPv4 address.
 */
function normalizeIPv6(ip: string): { isV4Mapped: boolean; v4Address?: string; normalized: string } {
  const clean = ip.toLowerCase().trim();
  // IPv4-mapped IPv6 (e.g. ::ffff:192.168.1.1 or ::ffff:7f00:1)
  if (clean.startsWith('::ffff:')) {
    const candidate = clean.slice(7);
    if (net.isIPv4(candidate)) {
      return { isV4Mapped: true, v4Address: candidate, normalized: clean };
    }
  }
  return { isV4Mapped: false, normalized: clean };
}

/**
 * Evaluates whether an IP address (IPv4 or IPv6) is restricted / blocklisted.
 */
export function isIpBlocked(ip: string): boolean {
  if (!ip || typeof ip !== 'string') return true;
  const trimmed = ip.trim();

  // IPv4 Evaluation
  if (net.isIPv4(trimmed)) {
    return RESTRICTED_IPV4_CIDRS.some(cidr => matchIPv4CIDR(trimmed, cidr));
  }

  // IPv6 Evaluation
  if (net.isIPv6(trimmed)) {
    const { isV4Mapped, v4Address, normalized } = normalizeIPv6(trimmed);
    if (isV4Mapped && v4Address) {
      return isIpBlocked(v4Address);
    }

    if (normalized === '::1' || normalized === '::' || normalized === '0:0:0:0:0:0:0:1' || normalized === '0:0:0:0:0:0:0:0') {
      return true;
    }

    // ULA (fc00::/7) and Link-Local (fe80::/10)
    for (const prefix of RESTRICTED_IPV6_PREFIXES) {
      if (normalized.startsWith(prefix)) return true;
    }

    return false;
  }

  // Non-IP format
  return true;
}

export interface WebhookValidationResult {
  valid: boolean;
  url?: URL;
  error?: string;
}

/**
 * Strictly validates webhook URLs before queuing or dispatching.
 * Enforces http:// and https:// schemes, validates syntax, and blocks restricted direct IPs.
 */
export function validateWebhookUrl(urlString: string): WebhookValidationResult {
  if (!urlString || typeof urlString !== 'string') {
    return { valid: false, error: 'Webhook URL must be a non-empty string' };
  }

  let parsed: URL;
  try {
    parsed = new URL(urlString.trim());
  } catch (err: any) {
    return { valid: false, error: `Invalid URL format: ${err.message}` };
  }

  // 1. Strictly enforce http:// and https:// protocols
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      valid: false,
      error: `Invalid protocol '${parsed.protocol}'. Outgoing webhooks strictly allow only 'http:' and 'https:'.`,
    };
  }

  // 2. Reject credentials embedded in URLs
  if (parsed.username || parsed.password) {
    return {
      valid: false,
      error: 'Embedded credentials (username/password) are not permitted in webhook URLs.',
    };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname) {
    return { valid: false, error: 'Webhook URL must contain a valid host name.' };
  }

  // 3. Reject direct localhost names and internal domains
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.corp') ||
    hostname.endsWith('.lan')
  ) {
    return {
      valid: false,
      error: `Target host '${hostname}' is an internal/loopback domain and is blocked.`,
    };
  }

  // 4. If hostname is already a raw IP address, evaluate against CIDR blocklist immediately
  if (net.isIP(hostname)) {
    if (isIpBlocked(hostname)) {
      return {
        valid: false,
        error: `Target IP address ${hostname} falls within a restricted internal/private/metadata CIDR range.`,
      };
    }
  }

  return { valid: true, url: parsed };
}

