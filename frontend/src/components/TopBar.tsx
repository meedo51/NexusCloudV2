import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiMenu, FiUser, FiShield, FiChevronDown, FiZap, FiLogOut, FiSearch, FiSidebar } from 'react-icons/fi';
import ThemeSwitcher from './ThemeSwitcher';
import { useAuth } from '../contexts/AuthContext';
import AIAssistantModal from './AIAssistantModal';
import SearchBar from './SearchBar';
import SyncStatusBadge from './SyncStatusBadge';
import { IconButton } from './ui';

interface TopBarProps {
  onToggleSidebar: () => void;
  sidebarOpen: boolean;
}

/** Focus the global search from anywhere: window.dispatchEvent(new Event('nexuscloud:focus-search')). */
export const FOCUS_SEARCH_EVENT = 'nexuscloud:focus-search';

export default function TopBar({ onToggleSidebar, sidebarOpen }: TopBarProps) {
  const { user, isAdmin, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  useEffect(() => {
    const focus = () => { if (searchRef.current) searchRef.current.focus(); else navigate('/search'); };
    window.addEventListener(FOCUS_SEARCH_EVENT, focus);
    return () => window.removeEventListener(FOCUS_SEARCH_EVENT, focus);
  }, [navigate]);

  const go = (path: string) => { setMenuOpen(false); navigate(path); };
  const initial = (user?.displayName || user?.username || '?').charAt(0).toUpperCase();

  return (
    <>
      <header className="h-16 shrink-0 glass-strong border-b border-line px-3 md:px-5 flex items-center gap-3 z-20">
        <IconButton
          className="hidden md:inline-flex"
          label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
          icon={sidebarOpen ? <FiSidebar size={18} /> : <FiMenu size={18} />}
          onClick={onToggleSidebar}
        />
        {/* Brand: shown when the sidebar (which carries it) is not visible */}
        <div className={`flex items-center gap-2 ${sidebarOpen ? 'md:hidden' : ''}`}>
          <img src="/favicon.svg" alt="" className="w-7 h-7" />
          <span className="font-bold text-white">NexusCloud</span>
        </div>

        <div className="hidden md:block flex-1 max-w-xl">
          <SearchBar inputRef={searchRef} className="w-full" placeholder="Search files and their contents" />
        </div>
        <div className="flex-1 md:hidden" />

        <div className="flex items-center gap-2">
          <IconButton className="md:hidden" label="Search" icon={<FiSearch size={18} />} onClick={() => navigate('/search')} />
          <div className="hidden sm:block"><SyncStatusBadge /></div>
          <button
            onClick={() => setAiOpen(true)}
            className="h-10 inline-flex items-center gap-2 px-3 rounded-xl border border-cyan/30 bg-cyan/10 text-cyan text-sm font-semibold hover:bg-cyan/20 transition-colors"
          >
            <FiZap size={16} aria-hidden />
            <span className="hidden sm:inline">Ask AI</span>
            <span className="sm:hidden sr-only">Ask AI</span>
          </button>

          <div className="relative" ref={menuRef}>
            <button
              onClick={() => setMenuOpen(o => !o)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="Account menu"
              className="h-10 flex items-center gap-2 pl-1 pr-2 rounded-xl hover:bg-white/5 transition-colors"
            >
              <span className="relative w-8 h-8 rounded-full bg-gradient-to-br from-cyan to-blue-500 flex items-center justify-center text-sm font-bold text-space">
                {initial}
                {isAdmin && (
                  <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-space border border-cyan flex items-center justify-center">
                    <FiShield size={8} className="text-cyan" aria-hidden />
                  </span>
                )}
              </span>
              <span className="hidden lg:block text-left max-w-[160px]">
                <span className="block text-sm font-medium text-white truncate">{user?.displayName || user?.username}</span>
              </span>
              <FiChevronDown size={14} className={`text-fg-subtle transition-transform ${menuOpen ? 'rotate-180' : ''}`} aria-hidden />
            </button>

            {menuOpen && (
              <div role="menu" className="absolute right-0 top-full mt-2 w-64 glass-strong rounded-xl border border-line-strong shadow-xl py-2 z-50">
                <div className="px-4 py-2 border-b border-line mb-1">
                  <p className="text-sm font-medium text-white truncate">{user?.displayName || user?.username}</p>
                  <p className="text-xs text-fg-subtle truncate">{user?.email}</p>
                </div>
                <MenuItem icon={<FiUser size={15} />} onClick={() => go('/profile')}>Profile &amp; security</MenuItem>
                {isAdmin && <MenuItem icon={<FiShield size={15} />} onClick={() => go('/admin')}>Admin</MenuItem>}
                <div className="px-4 py-2">
                  <p className="text-xs text-fg-subtle mb-1.5">Appearance</p>
                  <ThemeSwitcher />
                </div>
                <div className="my-1 border-t border-line" />
                <MenuItem icon={<FiLogOut size={15} />} onClick={() => { setMenuOpen(false); logout(); }} danger>Sign out</MenuItem>
              </div>
            )}
          </div>
        </div>
      </header>
      <AIAssistantModal isOpen={aiOpen} onClose={() => setAiOpen(false)} />
    </>
  );
}

function MenuItem({ icon, children, onClick, danger }: { icon: React.ReactNode; children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-4 py-2.5 text-sm transition-colors ${danger ? 'text-fg-muted hover:text-coral hover:bg-coral/10' : 'text-fg-muted hover:text-white hover:bg-white/5'}`}
    >
      {icon}
      {children}
    </button>
  );
}
