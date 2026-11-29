import { useState, useEffect } from 'react';
import transcodeClient, { TranscodeEvent } from '../services/transcodeClient';

export function useTranscodeProgress(
  fileId: string,
  initialStatus?: string,
  onComplete?: () => void
) {
  const [status, setStatus] = useState<string>(initialStatus || 'ready');
  const [percent, setPercent] = useState<number>(0);

  useEffect(() => {
    if (initialStatus) {
      setStatus(initialStatus);
    }
  }, [initialStatus]);

  useEffect(() => {
    if (status !== 'pending' && status !== 'processing') return;

    const handler = (data: TranscodeEvent) => {
      if (data.fileId === fileId) {
        setStatus(data.status);
        setPercent(data.percent);
        if (data.status === 'ready' && onComplete) {
          onComplete();
        }
      }
    };

    transcodeClient.on(`progress:${fileId}`, handler);
    return () => {
      transcodeClient.off(`progress:${fileId}`, handler);
    };
  }, [fileId, status, onComplete]);

  return { status, percent };
}

export default useTranscodeProgress;

