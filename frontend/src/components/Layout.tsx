import { Suspense, useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import MobileNav from './MobileNav';
import TopBar from './TopBar';
import { Skeleton } from './ui';

const SIDEBAR_KEY = 'nexuscloud_sidebar_open';

function PageFallback() {
  return (
    <div className="max-w-6xl mx-auto w-full space-y-6" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-4 w-80" />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-40" />)}
      </div>
    </div>
  );
}

export default function Layout() {
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => {
    try { return localStorage.getItem(SIDEBAR_KEY) !== 'false'; } catch { return true; }
  });
  const toggleSidebar = () => setSidebarOpen(open => {
    try { localStorage.setItem(SIDEBAR_KEY, String(!open)); } catch {}
    return !open;
  });

  return (
    <div className="flex h-[100dvh] bg-space overflow-hidden pt-safe">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:rounded-xl focus:bg-cyan focus:text-space">
        Skip to content
      </a>
      <div className="gradient-mesh" />

      {sidebarOpen && (
        <div className="hidden md:block shrink-0">
          <Sidebar />
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar onToggleSidebar={toggleSidebar} sidebarOpen={sidebarOpen} />
        {/* Side padding never drops below 1rem (safe-area insets only add to it). */}
        <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto outline-none py-5 md:py-8 pb-24 md:pb-8 px-[max(1rem,env(safe-area-inset-left))] md:px-8">
          <Suspense fallback={<PageFallback />}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      <MobileNav />
    </div>
  );
}
