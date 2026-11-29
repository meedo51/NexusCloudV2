import { useState, useEffect, useCallback } from 'react';

export interface StorageQuota {
  usage: number;           // Bytes used
  quota: number;           // Total quota in bytes
  usagePercent: number;    // 0 to 100
  isWarning: boolean;      // True if >= 90%
  formattedUsage: string;  // e.g. "124.5 MB"
  formattedQuota: string;  // e.g. "2.5 GB"
  supported: boolean;
  refresh: () => Promise<void>;
}

export function formatBytes(bytes: number, decimals = 1): string {
  if (bytes <= 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

export function useStorageQuota(pollIntervalMs = 20_000): StorageQuota {
  const [quotaData, setQuotaData] = useState<Omit<StorageQuota, 'refresh'>>({
    usage: 0,
    quota: 0,
    usagePercent: 0,
    isWarning: false,
    formattedUsage: '0 B',
    formattedQuota: '0 B',
    supported: typeof navigator !== 'undefined' && Boolean(navigator.storage?.estimate),
  });

  const checkQuota = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.storage || !navigator.storage.estimate) {
      setQuotaData(prev => ({ ...prev, supported: false }));
      return;
    }

    try {
      const estimate = await navigator.storage.estimate();
      const usage = estimate.usage || 0;
      const quota = estimate.quota || 0;
      const usagePercent = quota > 0 ? Math.min(100, Math.round((usage / quota) * 100)) : 0;
      const isWarning = usagePercent >= 90;

      setQuotaData({
        usage,
        quota,
        usagePercent,
        isWarning,
        formattedUsage: formatBytes(usage),
        formattedQuota: formatBytes(quota),
        supported: true,
      });
    } catch (err) {
      console.warn('[useStorageQuota] Failed to estimate storage:', err);
    }
  }, []);

  useEffect(() => {
    checkQuota();

    // Poll periodically
    const interval = setInterval(checkQuota, pollIntervalMs);

    // Refresh on window focus and on storage quota events
    const onFocus = () => checkQuota();
    const onCustomRefresh = () => checkQuota();

    window.addEventListener('focus', onFocus);
    window.addEventListener('nexuscloud:storage-updated', onCustomRefresh);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('nexuscloud:storage-updated', onCustomRefresh);
    };
  }, [checkQuota, pollIntervalMs]);

  return {
    ...quotaData,
    refresh: checkQuota,
  };
}

