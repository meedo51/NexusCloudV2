import { useState, useEffect } from 'react';
import { filesApi } from '../services/api';
import { FileTypeConfig } from '../types';

let cachedTypes: FileTypeConfig[] | null = null;
let fetchPromise: Promise<FileTypeConfig[]> | null = null;

export function useAllowedFileTypes() {
  const [allowedTypes, setAllowedTypes] = useState<FileTypeConfig[]>(cachedTypes || []);
  const [isLoading, setIsLoading] = useState(!cachedTypes);

  useEffect(() => {
    let isMounted = true;

    const loadTypes = async () => {
      try {
        if (!fetchPromise) {
          fetchPromise = filesApi.getAllowedTypes().catch((err) => {
            fetchPromise = null;
            throw err;
          });
        }
        const data = await fetchPromise;
        cachedTypes = data;
        if (isMounted) {
          setAllowedTypes(data);
          setIsLoading(false);
        }
      } catch (err) {
        console.warn('[useAllowedFileTypes] Failed to load allowed file types:', err);
        if (isMounted) setIsLoading(false);
      }
    };

    loadTypes();

    return () => {
      isMounted = false;
    };
  }, []);

  // Format accept for react-dropzone: Record<string, string[]>
  const acceptObject = (() => {
    if (allowedTypes.length === 0) return undefined;

    const accept: Record<string, string[]> = {};

    for (const t of allowedTypes) {
      if (!t.enabled) continue;
      const ext = t.extension.startsWith('.') ? t.extension.toLowerCase() : `.${t.extension.toLowerCase()}`;
      const mime = (t.mimeType || 'application/octet-stream').toLowerCase();

      if (!accept[mime]) accept[mime] = [];
      if (!accept[mime].includes(ext)) accept[mime].push(ext);

      // Handle CSV MIME type inconsistencies:
      // Browsers frequently send .csv files as application/vnd.ms-excel, text/plain, or application/octet-stream
      if (t.extension.toLowerCase() === 'csv') {
        const csvMimes = [
          'text/csv',
          'application/vnd.ms-excel',
          'text/plain',
          'application/csv',
          'text/x-csv',
          'text/comma-separated-values',
          'application/octet-stream',
        ];
        for (const m of csvMimes) {
          if (!accept[m]) accept[m] = [];
          if (!accept[m].includes('.csv')) accept[m].push('.csv');
        }
      }
    }

    return Object.keys(accept).length > 0 ? accept : undefined;
  })();

  // Comma-separated accept string for native HTML <input type="file" accept={acceptString} />
  const acceptString = (() => {
    if (allowedTypes.length === 0) return undefined;
    const parts = new Set<string>();

    for (const t of allowedTypes) {
      if (!t.enabled) continue;
      const ext = t.extension.startsWith('.') ? t.extension.toLowerCase() : `.${t.extension.toLowerCase()}`;
      parts.add(ext);
      if (t.mimeType && t.mimeType !== 'application/octet-stream') {
        parts.add(t.mimeType);
      }
    }

    if (allowedTypes.some((t) => t.extension.toLowerCase() === 'csv' && t.enabled)) {
      parts.add('.csv');
      parts.add('text/csv');
      parts.add('application/vnd.ms-excel');
      parts.add('text/plain');
    }

    return Array.from(parts).join(',');
  })();

  return {
    allowedTypes,
    acceptObject,
    acceptString,
    isLoading,
  };
}

export default useAllowedFileTypes;

