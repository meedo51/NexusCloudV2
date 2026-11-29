import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { FiChevronDown, FiChevronRight } from 'react-icons/fi';
import { useAuth } from '../contexts/AuthContext';
import { PRIMARY_NAV, APPS, MORE_NAV, ADMIN_NAV, isNavActive, NavEntry } from '../config/navigation';
import QuotaMeter from './QuotaMeter';

const GROUP_KEY = 'nexuscloud_sidebar_groups';

function readGroups(): Record<string, boolean> {
  try { return { apps: true, more: false, ...JSON.parse(localStorage.getItem(GROUP_KEY) || '{}') }; }
  catch { return { apps: true, more: false }; }
}

function NavRow({ entry, small }: { entry: NavEntry; small?: boolean }) {
  const { pathname } = useLocation();
  const active = isNavActive(entry, pathname);
  const Icon = entry.icon;
  return (
    <NavLink
      to={entry.path}
      aria-current={active ? 'page' : undefined}
      className={`flex items-center gap-3 px-3 ${small ? 'py-2 text-[13px]' : 'py-2.5 text-sm'} rounded-xl transition-colors ${
        active ? 'bg-cyan/10 text-cyan font-medium' : 'text-fg-muted hover:text-white hover:bg-white/5'
      }`}
    >
      <Icon size={small ? 15 : 17} className="shrink-0" aria-hidden />
      <span className="truncate">{entry.label}</span>
    </NavLink>
  );
}

function Group({ id, label, open, onToggle, items }: { id: string; label: string; open: boolean; onToggle: (id: string) => void; items: NavEntry[] }) {
  return (
    <div className="pt-3">
      <button
        onClick={() => onToggle(id)}
        aria-expanded={open}
        className="w-full flex items-center justify-between px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-fg-subtle hover:text-fg-muted rounded-lg"
      >
        {label}
        {open ? <FiChevronDown size={13} aria-hidden /> : <FiChevronRight size={13} aria-hidden />}
      </button>
      {open && <div className="mt-1 space-y-0.5">{items.map(e => <NavRow key={e.path} entry={e} small />)}</div>}
    </div>
  );
}

export default function Sidebar() {
  const { isAdmin } = useAuth();
  const [groups, setGroups] = useState<Record<string, boolean>>(readGroups);
  const toggle = (id: string) => setGroups(prev => {
    const next = { ...prev, [id]: !prev[id] };
    try { localStorage.setItem(GROUP_KEY, JSON.stringify(next)); } catch {}
    return next;
  });

  return (
    <aside className="h-full w-[260px] glass-strong border-r border-line flex flex-col" aria-label="Main navigation">
      <div className="h-16 px-5 flex items-center gap-2.5 border-b border-line shrink-0">
        <img src="/favicon.svg" alt="" className="w-7 h-7" />
        <span className="font-bold text-white">NexusCloud</span>
      </div>

      <nav className="flex-1 overflow-y-auto p-3 custom-scrollbar">
        <div className="space-y-0.5">
          {PRIMARY_NAV.map(e => <NavRow key={e.path} entry={e} />)}
        </div>
        <Group id="apps" label="Apps" open={!!groups.apps} onToggle={toggle} items={APPS} />
        <Group id="more" label="More" open={!!groups.more} onToggle={toggle} items={MORE_NAV} />
        {isAdmin && (
          <div className="pt-3 mt-3 border-t border-line">
            <NavRow entry={ADMIN_NAV} />
          </div>
        )}
      </nav>

      <div className="p-4 border-t border-line">
        <QuotaMeter />
      </div>
    </aside>
  );
}
