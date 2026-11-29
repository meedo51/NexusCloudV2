import { useState, useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { FiFolder, FiSearch, FiGrid, FiMenu, FiUser, FiLogOut } from 'react-icons/fi';
import { useAuth } from '../contexts/AuthContext';
import ThemeSwitcher from './ThemeSwitcher';
import { PRIMARY_NAV, APPS, MORE_NAV, ADMIN_NAV, isNavActive, NavEntry } from '../config/navigation';
import { Modal } from './ui';
import QuotaMeter from './QuotaMeter';

const TABS: NavEntry[] = [
  { label: 'Files', path: '/', icon: FiFolder, match: ['/folder/', '/dashboard'] },
  { label: 'Search', path: '/search', icon: FiSearch },
  { label: 'Studio', path: '/studio', icon: FiGrid },
];

function SheetLink({ entry, onNavigate }: { entry: NavEntry; onNavigate: () => void }) {
  const { pathname } = useLocation();
  const active = isNavActive(entry, pathname);
  const Icon = entry.icon;
  return (
    <NavLink
      to={entry.path}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={`flex items-center gap-3 px-3 py-3 rounded-xl text-sm ${active ? 'bg-cyan/10 text-cyan font-medium' : 'text-fg-muted hover:text-white hover:bg-white/5'}`}
    >
      <Icon size={17} aria-hidden />
      {entry.label}
    </NavLink>
  );
}

function SheetGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="pt-3">
      <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-fg-subtle">{title}</p>
      <div className="space-y-0.5">{children}</div>
    </div>
  );
}

export default function MobileNav() {
  const { pathname } = useLocation();
  const { isAdmin, logout } = useAuth();
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [pathname]);
  const close = () => setOpen(false);

  return (
    <>
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 glass-strong border-t border-line pb-safe" aria-label="Main navigation">
        <div className="grid grid-cols-4">
          {TABS.map(tab => {
            const active = isNavActive(tab, pathname);
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.path}
                to={tab.path}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium ${active ? 'text-cyan' : 'text-fg-subtle'}`}
              >
                <Icon size={20} aria-hidden />
                {tab.label}
              </NavLink>
            );
          })}
          <button
            onClick={() => setOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={open}
            className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium ${open ? 'text-cyan' : 'text-fg-subtle'}`}
          >
            <FiMenu size={20} aria-hidden />
            Menu
          </button>
        </div>
      </nav>

      <Modal open={open} onClose={close} title="Menu" size="md">
        <div className="space-y-0.5">
          {PRIMARY_NAV.map(e => <SheetLink key={e.path} entry={e} onNavigate={close} />)}
        </div>
        <SheetGroup title="Apps">{APPS.map(e => <SheetLink key={e.path} entry={e} onNavigate={close} />)}</SheetGroup>
        <SheetGroup title="More">{MORE_NAV.map(e => <SheetLink key={e.path} entry={e} onNavigate={close} />)}</SheetGroup>
        <SheetGroup title="Appearance"><div className="px-3 py-1"><ThemeSwitcher /></div></SheetGroup>
        <SheetGroup title="Account">
          <SheetLink entry={{ label: 'Profile & security', path: '/profile', icon: FiUser }} onNavigate={close} />
          {isAdmin && <SheetLink entry={ADMIN_NAV} onNavigate={close} />}
          <button
            onClick={() => { close(); logout(); }}
            className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-sm text-fg-muted hover:text-coral hover:bg-coral/10"
          >
            <FiLogOut size={17} aria-hidden /> Sign out
          </button>
        </SheetGroup>
        <div className="mt-4 p-4 rounded-xl bg-white/5 border border-line"><QuotaMeter /></div>
      </Modal>
    </>
  );
}
