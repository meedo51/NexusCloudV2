import { FiMonitor, FiSun, FiMoon } from 'react-icons/fi';
import { useTheme, ThemePreference } from '../contexts/ThemeContext';

const OPTIONS: { value: ThemePreference; label: string; icon: JSX.Element }[] = [
  { value: 'system', label: 'System', icon: <FiMonitor size={14} aria-hidden /> },
  { value: 'light', label: 'Light', icon: <FiSun size={14} aria-hidden /> },
  { value: 'dark', label: 'Dark', icon: <FiMoon size={14} aria-hidden /> },
];

/** Three-way appearance switch (follow the device, light, dark). */
export default function ThemeSwitcher({ className = '' }: { className?: string }) {
  const { preference, setPreference } = useTheme();
  return (
    <div role="radiogroup" aria-label="Appearance" className={`grid grid-cols-3 gap-1 p-1 rounded-xl bg-white/5 border border-line ${className}`}>
      {OPTIONS.map(o => {
        const on = preference === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => setPreference(o.value)}
            className={`flex items-center justify-center gap-1.5 h-8 rounded-lg text-xs font-medium transition-colors ${
              on ? 'bg-surface-raised text-fg shadow-sm border border-line-strong' : 'text-fg-muted hover:text-fg'
            }`}
          >
            {o.icon}{o.label}
          </button>
        );
      })}
    </div>
  );
}
