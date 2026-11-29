import { forwardRef, ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md';

const base =
  'inline-flex items-center justify-center gap-2 font-semibold rounded-xl transition-colors select-none ' +
  'disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap';

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-cyan text-space hover:bg-cyan/85 shadow-sm shadow-cyan/20',
  secondary: 'bg-white/5 border border-line-strong text-fg hover:bg-white/10',
  ghost: 'text-fg-muted hover:text-white hover:bg-white/5',
  danger: 'bg-coral/15 border border-coral/30 text-coral hover:bg-coral/25',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs',
  md: 'h-10 px-4 text-sm',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  loading?: boolean;
}

/** The one button style used across the app. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, loading, className = '', children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      {...rest}
    >
      {loading ? <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
});

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** Required: used as the accessible name and the tooltip. */
  label: string;
  icon: ReactNode;
  variant?: 'ghost' | 'secondary' | 'primary';
  size?: 'sm' | 'md';
  active?: boolean;
}

/** Square icon-only button. Always has an accessible label. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, icon, variant = 'ghost', size = 'md', active, className = '', type = 'button', ...rest },
  ref,
) {
  const dims = size === 'sm' ? 'w-8 h-8' : 'w-10 h-10';
  const look = active
    ? 'bg-cyan/15 text-cyan border border-cyan/30'
    : variant === 'primary'
      ? 'bg-cyan text-space hover:bg-cyan/85'
      : variant === 'secondary'
        ? 'bg-white/5 border border-line-strong text-fg hover:bg-white/10'
        : 'text-fg-muted hover:text-white hover:bg-white/5';
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      aria-pressed={active === undefined ? undefined : active}
      className={`inline-flex items-center justify-center rounded-xl transition-colors shrink-0 disabled:opacity-50 ${dims} ${look} ${className}`}
      {...rest}
    >
      {icon}
    </button>
  );
});
