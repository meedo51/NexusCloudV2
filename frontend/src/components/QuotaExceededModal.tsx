import React from 'react';
import toast, { Toast } from 'react-hot-toast';
import { resumeUploadQueue } from '../services/sync';

interface QuotaExceededModalProps {
  t: Toast;
  message?: string;
}

export const QuotaExceededModal: React.FC<QuotaExceededModalProps> = ({ t, message }) => {
  return (
    <div
      className={`${
        t.visible ? 'animate-enter' : 'animate-leave'
      } max-w-md w-full bg-[#121926] border border-red-500/50 shadow-2xl rounded-2xl p-4 text-white pointer-events-auto transition-all`}
    >
      <div className="flex items-start gap-3">
        <div className="p-2.5 rounded-xl bg-red-500/20 text-red-400 shrink-0">
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
            />
          </svg>
        </div>
        <div className="flex-1 space-y-1">
          <div className="flex items-center justify-between">
            <h4 className="font-semibold text-sm text-red-300">Storage Quota Exceeded</h4>
            <span className="text-[11px] font-semibold uppercase px-1.5 py-0.5 rounded bg-red-500/30 text-red-300">
              Uploads Paused
            </span>
          </div>
          <p className="text-xs text-white/70 leading-relaxed">
            {message ||
              'Local browser storage quota has been reached. The offline upload queue has been paused to protect your workspace from data loss.'}
          </p>
          <div className="flex items-center gap-2 pt-2.5">
            <button
              type="button"
              onClick={() => {
                toast.dismiss(t.id);
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('nexuscloud:clear-opfs-cache'));
                }
              }}
              className="px-3 py-1.5 bg-red-500/25 hover:bg-red-500/35 text-red-200 border border-red-500/35 rounded-xl text-xs font-medium transition"
            >
              Clear Cached Files
            </button>
            <button
              type="button"
              onClick={() => {
                resumeUploadQueue();
                toast.dismiss(t.id);
                toast.success('Offline upload queue resumed');
              }}
              className="px-3 py-1.5 bg-white/10 hover:bg-white/15 text-white/80 rounded-xl text-xs font-medium transition"
            >
              Resume Queue
            </button>
            <button
              type="button"
              onClick={() => toast.dismiss(t.id)}
              className="px-2.5 py-1.5 text-fg-subtle hover:text-white/70 text-xs transition"
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export function showQuotaExceededModal(message?: string): void {
  toast.custom((t) => <QuotaExceededModal t={t} message={message} />, {
    id: 'opfs-quota-exceeded-modal',
    duration: 15000,
  });
}

export default QuotaExceededModal;

