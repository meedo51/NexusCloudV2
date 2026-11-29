import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiMenu, FiX, FiUser, FiShield, FiChevronDown, FiZap } from 'react-icons/fi';
import { useAuth } from '../contexts/AuthContext';
import AIAssistantModal from './AIAssistantModal';
import GoogleDriveModal from './GoogleDriveModal';
import SearchBar from './SearchBar';

import SyncStatusBadge from './SyncStatusBadge';

interface TopBarProps {
  onToggleSidebar: () => void;
  sidebarOpen: boolean;
}

export default function TopBar({ onToggleSidebar, sidebarOpen }: TopBarProps) {
  const { user, isAdmin, logout } = useAuth();
  const navigate = useNavigate();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [googleDriveModalOpen, setGoogleDriveModalOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (dropdownOpen && dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [dropdownOpen]);

  const handleNav = (path: string) => {
    setDropdownOpen(false);
    navigate(path);
  };

  return (
    <>
      <header className="glass-strong px-4 md:px-6 py-3 flex items-center justify-between gap-4 z-20">
        <div className="flex items-center gap-3">
          <button
            onClick={onToggleSidebar}
            className="p-2 rounded-xl hover:bg-white/5 transition-colors text-cyan hidden md:block"
          >
            {sidebarOpen ? <FiX size={20} /> : <FiMenu size={20} />}
          </button>
          <h1 className="text-xl font-bold">
            <span className="text-gradient">NexusCloud</span>
          </h1>
        </div>

        {/* Global Search Bar */}
        <div className="hidden lg:block flex-1 max-w-md mx-4">
          <SearchBar className="w-full" placeholder="Search files & contents..." />
        </div>

        <div className="flex items-center gap-3">
          {/* Local-First & Sync Status Badge */}
          <SyncStatusBadge />

          {/* Google Drive Remote Peer */}
          <button
            onClick={() => navigate('/gdrive')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass hover:bg-white/10 border border-white/10 text-xs font-semibold text-white/80 hover:text-white transition-all shadow-sm"
            title="Google Drive Studio & Cloud Commander"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 87.3 78" xmlns="http://www.w3.org/2000/svg">
              <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da"/>
              <path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44c-.8 1.4-1.2 2.95-1.2 4.5h27.5z" fill="#00ac47"/>
              <path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z" fill="#ea4335"/>
              <path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.25z" fill="#00832d"/>
              <path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.25z" fill="#2684fc"/>
              <path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00"/>
            </svg>
            <span className="hidden sm:inline">Google Drive</span>
          </button>

          {/* Global NexusAI Button */}
          <button
            onClick={() => setAiModalOpen(true)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-gradient-to-r from-cyan/20 via-purple-500/20 to-pink-500/20 border border-cyan/30 text-xs font-semibold text-cyan hover:scale-105 transition-all shadow-md shadow-cyan/10"
          >
            <FiZap className="text-cyan animate-pulse" size={14} />
            <span className="bg-gradient-to-r from-cyan via-purple-300 to-pink-300 bg-clip-text text-transparent">
              NexusAI
            </span>
          </button>

        <div className="flex items-center gap-2 relative" ref={dropdownRef}>
          <button
            onClick={() => setDropdownOpen(!dropdownOpen)}
            className="flex items-center gap-2 hover:opacity-80 transition-opacity"
          >
            <div className="relative">
              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-cyan to-coral flex items-center justify-center text-xs font-bold">
                {user?.username?.charAt(0).toUpperCase()}
              </div>
              {isAdmin && (
                <div className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-cyan flex items-center justify-center shadow-sm">
                  <FiShield size={7} className="text-space" />
                </div>
              )}
            </div>
            <div className="hidden sm:block text-left">
              <p className="text-sm font-medium">{user?.displayName || user?.username}</p>
              <p className="text-xs text-white/40">{user?.email}</p>
            </div>
            <FiChevronDown size={14} className={`text-white/40 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`} />
          </button>

          {dropdownOpen && (
            <div className="absolute right-0 top-full mt-2 w-56 glass-strong rounded-xl border border-white/10 shadow-xl py-2 z-50">
              <div className="px-4 py-2 border-b border-white/5">
                <p className="text-sm font-medium truncate">{user?.displayName || user?.username}</p>
                <p className="text-xs text-white/40 truncate">{user?.email}</p>
                {isAdmin && (
                  <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full bg-cyan/20 text-cyan text-[10px] font-medium">
                    <FiShield size={9} /> Admin
                  </span>
                )}
              </div>
              <button
                onClick={() => handleNav('/profile')}
                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-white/70 hover:text-white hover:bg-white/5 transition-colors"
              >
                <FiUser size={15} />
                Profile
              </button>
              {isAdmin && (
                <button
                  onClick={() => handleNav('/admin')}
                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-cyan hover:bg-white/5 transition-colors border-t border-white/5"
                >
                  <FiShield size={15} />
                  Admin Dashboard
                </button>
              )}
              <button
                onClick={() => { setDropdownOpen(false); logout(); }}
                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-white/50 hover:text-coral hover:bg-white/5 transition-colors border-t border-white/5"
              >
                <FiX size={15} />
                Logout
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
    <AIAssistantModal isOpen={aiModalOpen} onClose={() => setAiModalOpen(false)} />
    <GoogleDriveModal isOpen={googleDriveModalOpen} onClose={() => setGoogleDriveModalOpen(false)} />
  </>
  );
}
