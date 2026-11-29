import { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiArrowLeft } from 'react-icons/fi';
import { IconButton } from './Button';

const WIDTHS = { narrow: 'max-w-3xl', default: 'max-w-6xl', wide: 'max-w-7xl', full: 'max-w-none' } as const;

/** Standard page container: same width rules and vertical rhythm on every page. */
export function Page({ children, width = 'default', className = '' }: { children: ReactNode; width?: keyof typeof WIDTHS; className?: string }) {
  return <div className={`${WIDTHS[width]} mx-auto w-full space-y-6 ${className}`}>{children}</div>;
}

export interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  /** Show a back button (navigates back, or to `backTo`). */
  back?: boolean | string;
  below?: ReactNode;
}

/** The one page-title style used across the app. */
export function PageHeader({ title, subtitle, icon, actions, back, below }: PageHeaderProps) {
  const navigate = useNavigate();
  return (
    <header className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          {back && (
            <IconButton
              label="Back"
              variant="secondary"
              icon={<FiArrowLeft size={18} />}
              onClick={() => (typeof back === 'string' ? navigate(back) : navigate(-1))}
            />
          )}
          {icon && <div className="w-10 h-10 rounded-xl bg-cyan/10 text-cyan flex items-center justify-center shrink-0">{icon}</div>}
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-white leading-tight truncate">{title}</h1>
            {subtitle && <div className="text-sm text-fg-muted mt-1">{subtitle}</div>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {below}
    </header>
  );
}

/** Consistent empty state. */
export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: ReactNode; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-16 px-4">
      {icon && <div className="w-14 h-14 rounded-2xl bg-white/5 border border-line flex items-center justify-center text-fg-subtle mb-4">{icon}</div>}
      <p className="text-base font-semibold text-white">{title}</p>
      {description && <p className="text-sm text-fg-muted mt-1 max-w-sm">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** Surface card with the standard border and padding. */
export function Card({ children, className = '', padded = true }: { children: ReactNode; className?: string; padded?: boolean }) {
  return <section className={`glass rounded-2xl border border-line ${padded ? 'p-5' : ''} ${className}`}>{children}</section>;
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`rounded-xl bg-white/5 animate-pulse ${className}`} aria-hidden />;
}
