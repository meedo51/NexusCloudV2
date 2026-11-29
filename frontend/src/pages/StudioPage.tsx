import { motion } from 'framer-motion';
import {
  FiFileText, FiCode, FiDatabase, FiImage, FiUsers, FiShield,
  FiBookOpen, FiLock, FiZap, FiHardDrive, FiEdit3
} from 'react-icons/fi';
import { StudioAppCard } from '../components/Navigation';
import { useAuth } from '../contexts/AuthContext';

const apps = [
  {
    id: 'nexusdocs',
    name: 'NexusDocs',
    icon: <FiFileText size={24} className="text-cyan" />,
    description: 'Create, edit, and collaborate on rich text documents with a powerful editor & AI Copilot.',
    status: 'active',
    color: 'from-cyan/20 to-blue-500/20',
    path: '/documents',
  },
  {
    id: 'nexuspdf',
    name: 'NexusPDF',
    icon: <FiBookOpen size={24} className="text-purple-400" />,
    description: 'Smart PDF reader with highlights, bookmarks, notes, page thumbnails, and reading modes.',
    status: 'active',
    color: 'from-purple-500/20 to-cyan-500/20',
    path: '/pdf',
  },
  {
    id: 'nexusmedia',
    name: 'NexusMedia',
    icon: <FiImage size={24} className="text-pink-400" />,
    description: 'Waveform audio player, video theater with markers, and canvas image editor.',
    status: 'active',
    color: 'from-pink-500/20 to-purple-500/20',
    path: '/media',
  },
  {
    id: 'nexusdb',
    name: 'NexusDB',
    icon: <FiDatabase size={24} className="text-violet-400" />,
    description: 'Interactive CSV/JSON grid, in-browser SQL runner, and 1-click dynamic chart builder.',
    status: 'active',
    color: 'from-violet/20 to-purple-500/20',
    path: '/database',
  },
  {
    id: 'nexusteams',
    name: 'NexusTeams',
    icon: <FiUsers size={24} className="text-amber-400" />,
    description: 'Team collaboration hub with Kanban boards, milestones, checklists, and task cards.',
    status: 'active',
    color: 'from-amber/20 to-orange-500/20',
    path: '/teams',
  },
  {
    id: 'nexuscanvas',
    name: 'NexusCanvas',
    icon: <FiEdit3 size={24} className="text-emerald-400" />,
    description: 'Infinite collaborative whiteboard for diagrams, flowcharts, and sticky brainstorming notes.',
    status: 'active',
    color: 'from-emerald/20 to-green-500/20',
    path: '/canvas',
  },
  {
    id: 'nexuscode',
    name: 'NexusCode',
    icon: <FiCode size={24} className="text-cyan" />,
    description: 'Multi-language code IDE with in-browser runner sandboxes and visual diff inspector.',
    status: 'active',
    color: 'from-cyan/20 to-emerald-500/20',
    path: '/editor',
  },
  {
    id: 'vault',
    name: 'NexusVault',
    icon: <FiLock size={24} className="text-emerald-400" />,
    description: 'Zero-knowledge client-side encrypted vault with AES-GCM-256 and PBKDF2.',
    status: 'active',
    color: 'from-emerald/20 to-cyan-500/20',
    path: '/vault',
  },
  {
    id: 'automations',
    name: 'NexusFlow',
    icon: <FiZap size={24} className="text-blue-400" />,
    description: 'Rule-based automation engine, OCR background workers, and webhook dispatches.',
    status: 'active',
    color: 'from-blue-500/20 to-indigo-500/20',
    path: '/automations',
  },
  {
    id: 'backups',
    name: 'Disaster Recovery',
    icon: <FiHardDrive size={24} className="text-purple-400" />,
    description: 'Point-in-time PostgreSQL database snapshots and archive dumps.',
    status: 'active',
    color: 'from-purple-500/20 to-pink-500/20',
    path: '/backups',
  },
];

export default function StudioPage() {
  const { isAdmin } = useAuth();

  const adminApp = {
    id: 'admin',
    name: 'Admin Dashboard',
    icon: <FiShield size={24} className="text-cyan" />,
    description: 'System administration, user management, settings, audit logs, and server health monitoring.',
    status: 'active',
    color: 'from-cyan/30 to-blue-500/30',
    path: '/admin',
  };

  const displayedApps = isAdmin ? [adminApp, ...apps] : apps;

  return (
    <div className="p-6">
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-8"
      >
        <h1 className="text-3xl font-bold bg-gradient-to-r from-cyan to-blue-400 bg-clip-text text-transparent">
          Studio
        </h1>
        <p className="text-white/40 text-sm mt-1">Your creative workspace hub</p>
      </motion.div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {displayedApps.map((app, i) => (
          <motion.div
            key={app.id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.08 }}
          >
            <StudioAppCard {...app} />
          </motion.div>
        ))}
      </div>
    </div>
  );
}
