import { useRef, useState, ReactNode } from 'react';
import { FiRefreshCw } from 'react-icons/fi';

interface PullToRefreshProps {
  onRefresh: () => void;
  children: ReactNode;
}

export default function PullToRefresh({ onRefresh, children }: PullToRefreshProps) {
  const [pulling, setPulling] = useState(false);
  const [offset, setOffset] = useState(0);
  const startY = useRef(0);
  const threshold = 80;

  const onTouchStart = (e: React.TouchEvent) => {
    startY.current = e.touches[0].clientY;
  };

  const onTouchMove = (e: React.TouchEvent) => {
    if (window.scrollY > 0) return;
    const diff = e.touches[0].clientY - startY.current;
    if (diff > 0) {
      setPulling(true);
      setOffset(Math.min(diff * 0.5, threshold + 20));
    }
  };

  const onTouchEnd = () => {
    if (offset >= threshold) onRefresh();
    setPulling(false);
    setOffset(0);
  };

  return (
    <div
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      className="relative"
    >
      {pulling && (
        <div
          className="absolute top-0 left-0 right-0 flex justify-center pointer-events-none z-10"
          style={{ transform: `translateY(${offset - 36}px)` }}
        >
          <FiRefreshCw
            size={22}
            className={`text-cyan transition-transform duration-200 ${offset >= threshold ? 'rotate-180' : ''}`}
          />
        </div>
      )}
      {children}
    </div>
  );
}
