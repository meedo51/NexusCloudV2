import { Link } from 'react-router-dom';
import { FiArrowRight, FiHardDrive } from 'react-icons/fi';
import { APPS, NavEntry } from '../config/navigation';
import { Page, PageHeader } from '../components/ui';

const EXTRA: NavEntry[] = [
  { label: 'Backups & export', path: '/backups', icon: FiHardDrive, description: 'Download a full copy of your files and documents.' },
];

function AppCard({ app }: { app: NavEntry }) {
  const Icon = app.icon;
  return (
    <Link
      to={app.path}
      className="group flex flex-col gap-3 p-5 rounded-2xl glass border border-line hover:border-cyan/30 hover:bg-white/[0.03] transition-colors"
    >
      <div className="w-11 h-11 rounded-xl bg-cyan/10 text-cyan flex items-center justify-center">
        <Icon size={20} aria-hidden />
      </div>
      <div className="flex-1">
        <h2 className="text-base font-semibold text-white">{app.label}</h2>
        {app.description && <p className="text-sm text-fg-muted mt-1">{app.description}</p>}
      </div>
      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-cyan">
        Open <FiArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" aria-hidden />
      </span>
    </Link>
  );
}

/** Studio: all apps in one place (same names and order as the sidebar). */
export default function StudioPage() {
  return (
    <Page>
      <PageHeader title="Studio" subtitle="Apps for working with your files." />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {[...APPS, ...EXTRA].map(app => <AppCard key={app.path} app={app} />)}
      </div>
    </Page>
  );
}
