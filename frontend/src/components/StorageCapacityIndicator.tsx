import React from 'react';
import { FiHardDrive, FiAlertTriangle } from 'react-icons/fi';
import { useStorageQuota } from '../hooks/useStorageQuota';

interface StorageCapacityIndicatorProps {
  compact?: boolean;
  className?: string;
}

export const StorageCapacityIndicator: React.FC<StorageCapacityIndicatorProps> = ({
  compact = false,
  className = '',
}) => {
  const {
    usagePercent,
    isWarning,
    formattedUsage,
    formattedQuota,
    supported,
  } = useStorageQuota(15_000);

  if (!supported) return null;

  if (compact) {
    return (
      <div className={`space-y-1.5 ${className}`}>
        <div className="flex items-center justify-between text-xs">
          <div className="flex items-center space-x-1.5 text-fg-subtle">
            <FiHardDrive size={13} className={isWarning ? 'text-amber-400' : 'text-cyan/70'} />
            <span className="font-medium text-[11px]">Browser Storage</span>
          </div>
          <span className={`text-[11px] font-semibold ${isWarning ? 'text-amber-400 font-bold' : 'text-fg-muted'}`}>
            {usagePercent}%
          </span>
        </div>

        {/* Progress Bar */}
        <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-500 rounded-full ${
              isWarning
                ? 'bg-gradient-to-r from-amber-500 to-red-500'
                : 'bg-gradient-to-r from-cyan to-blue-500'
            }`}
            style={{ width: `${Math.max(2, usagePercent)}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-[11px] text-fg-subtle">
          <span>{formattedUsage} used</span>
          <span>{formattedQuota} total</span>
        </div>

        {isWarning && (
          <div className="flex items-start space-x-1.5 p-1.5 bg-amber-500/10 border border-amber-500/30 rounded-lg text-amber-300 text-[11px] mt-1">
            <FiAlertTriangle className="shrink-0 mt-0.5" size={11} />
            <span>Capacity &gt;90%. Browser quota nearly full.</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`p-4 glass rounded-2xl border ${isWarning ? 'border-amber-500/40 bg-amber-500/5' : 'border-white/10'} space-y-3 ${className}`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <div className={`p-2 rounded-xl ${isWarning ? 'bg-amber-500/20 text-amber-400' : 'bg-cyan/15 text-cyan'}`}>
            <FiHardDrive size={18} />
          </div>
          <div>
            <h4 className="text-sm font-semibold text-white">Local Browser Storage</h4>
            <p className="text-xs text-fg-subtle">OPFS and offline cache capacity</p>
          </div>
        </div>
        <div className="text-right">
          <span className={`text-sm font-bold ${isWarning ? 'text-amber-400' : 'text-cyan'}`}>
            {usagePercent}%
          </span>
          <p className="text-[11px] text-fg-subtle">of browser quota</p>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="h-2 w-full bg-white/10 rounded-full overflow-hidden">
        <div
          className={`h-full transition-all duration-500 rounded-full ${
            isWarning
              ? 'bg-gradient-to-r from-amber-500 via-orange-500 to-red-500 animate-pulse'
              : 'bg-gradient-to-r from-cyan to-blue-500'
          }`}
          style={{ width: `${Math.max(2, usagePercent)}%` }}
        />
      </div>

      <div className="flex items-center justify-between text-xs text-fg-muted">
        <span>{formattedUsage} consumed</span>
        <span>{formattedQuota} allocated</span>
      </div>

      {isWarning && (
        <div className="flex items-start space-x-2 p-2.5 bg-amber-500/15 border border-amber-500/30 rounded-xl text-amber-200 text-xs">
          <FiAlertTriangle className="shrink-0 mt-0.5 text-amber-400" size={14} />
          <div>
            <span className="font-semibold">Capacity warning (&gt;90%):</span> Your browser storage is nearly full. Clear cached files or upload to the cloud to prevent write errors.
          </div>
        </div>
      )}
    </div>
  );
};

export default StorageCapacityIndicator;

