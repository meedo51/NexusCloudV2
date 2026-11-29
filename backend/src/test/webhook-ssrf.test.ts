import { describe, it, expect } from 'vitest';
import { isIpBlocked, validateWebhookUrl, matchIPv4CIDR } from '../services/webhook-validator';
import { ssrfDnsLookup } from '../services/webhook-client';

describe('Phase 1: URL Scheme & IP Blocklist Validator', () => {
  it('strictly enforces http:// and https:// schemes', () => {
    expect(validateWebhookUrl('https://example.com/webhook').valid).toBe(true);
    expect(validateWebhookUrl('http://api.external.com/notify').valid).toBe(true);

    expect(validateWebhookUrl('ftp://example.com/webhook').valid).toBe(false);
    expect(validateWebhookUrl('file:///etc/passwd').valid).toBe(false);
    expect(validateWebhookUrl('gopher://127.0.0.1').valid).toBe(false);
    expect(validateWebhookUrl('javascript:alert(1)').valid).toBe(false);
    expect(validateWebhookUrl('data:text/html;base64,...').valid).toBe(false);
  });

  it('rejects embedded credentials in webhook URLs', () => {
    const res = validateWebhookUrl('https://admin:secret@example.com/webhook');
    expect(res.valid).toBe(false);
    expect(res.error).toContain('Embedded credentials');
  });

  it('rejects localhost and internal hostname variants', () => {
    expect(validateWebhookUrl('http://localhost:8080/hook').valid).toBe(false);
    expect(validateWebhookUrl('http://app.localhost/hook').valid).toBe(false);
    expect(validateWebhookUrl('http://service.local/hook').valid).toBe(false);
    expect(validateWebhookUrl('http://db.internal/hook').valid).toBe(false);
  });

  it('blocks loopback IP addresses (127.0.0.0/8 and ::1)', () => {
    expect(isIpBlocked('127.0.0.1')).toBe(true);
    expect(isIpBlocked('127.0.1.5')).toBe(true);
    expect(isIpBlocked('::1')).toBe(true);
    expect(isIpBlocked('0:0:0:0:0:0:0:1')).toBe(true);
    expect(isIpBlocked('::ffff:127.0.0.1')).toBe(true);
  });

  it('blocks private IPv4 networks (RFC 1918)', () => {
    // 10.0.0.0/8
    expect(isIpBlocked('10.0.0.1')).toBe(true);
    expect(isIpBlocked('10.254.1.20')).toBe(true);

    // 172.16.0.0/12
    expect(isIpBlocked('172.16.0.1')).toBe(true);
    expect(isIpBlocked('172.24.10.5')).toBe(true);
    expect(isIpBlocked('172.31.255.255')).toBe(true);
    expect(isIpBlocked('172.32.0.1')).toBe(false); // Outside 172.16/12

    // 192.168.0.0/16
    expect(isIpBlocked('192.168.1.1')).toBe(true);
    expect(isIpBlocked('192.168.100.200')).toBe(true);
  });

  it('blocks cloud provider metadata and link-local IPs (169.254.169.254)', () => {
    expect(isIpBlocked('169.254.169.254')).toBe(true);
    expect(isIpBlocked('169.254.1.1')).toBe(true);
    expect(isIpBlocked('::ffff:169.254.169.254')).toBe(true);
  });

  it('blocks IPv6 link-local and unique local addresses', () => {
    expect(isIpBlocked('fe80::1')).toBe(true);
    expect(isIpBlocked('fc00::1')).toBe(true);
    expect(isIpBlocked('fd12:3456::1')).toBe(true);
  });

  it('permits valid public IP addresses', () => {
    expect(isIpBlocked('8.8.8.8')).toBe(false);
    expect(isIpBlocked('1.1.1.1')).toBe(false);
    expect(isIpBlocked('93.184.216.34')).toBe(false);
    expect(isIpBlocked('2607:f8b0:4005:805::200e')).toBe(false);
  });
});

describe('Phase 2: DNS Rebinding Mitigation (ssrfDnsLookup)', () => {
  it('immediately rejects direct protected IP before TCP handshake', () => {
    return new Promise<void>((resolve, reject) => {
      ssrfDnsLookup('127.0.0.1', {}, (err) => {
        try {
          expect(err).toBeInstanceOf(Error);
          expect((err as any)?.code).toBe('ERR_SSRF_BLOCKED');
          resolve();
        } catch (e) {
          reject(e);
        }
      });
    });
  });

  it('immediately rejects metadata IP before TCP handshake', () => {
    return new Promise<void>((resolve, reject) => {
      ssrfDnsLookup('169.254.169.254', {}, (err) => {
        try {
          expect(err).toBeInstanceOf(Error);
          expect((err as any)?.code).toBe('ERR_SSRF_BLOCKED');
          resolve();
        } catch (e) {
          reject(e);
        }
      });
    });
  });

  it('blocks localhost hostname via DNS resolution hook', () => {
    return new Promise<void>((resolve, reject) => {
      ssrfDnsLookup('localhost', {}, (err) => {
        try {
          expect(err).toBeInstanceOf(Error);
          expect((err as any)?.code).toBe('ERR_SSRF_BLOCKED');
          resolve();
        } catch (e) {
          reject(e);
        }
      });
    });
  });
});
