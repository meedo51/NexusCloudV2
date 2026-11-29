/**
 * Single source of truth for navigation: sidebar, mobile menu and the Studio
 * page all read from here, so names and order stay consistent everywhere.
 */
import type { IconType } from 'react-icons';
import {
  FiFolder, FiStar, FiShare2, FiGrid, FiTrash2, FiFileText, FiBookOpen, FiImage, FiDatabase,
  FiColumns, FiEdit3, FiCode, FiLock, FiZap, FiHardDrive, FiActivity, FiUpload, FiUsers,
  FiServer, FiCloud, FiShield,
} from 'react-icons/fi';

export interface NavEntry {
  label: string;
  path: string;
  icon: IconType;
  /** Paths that also mark this entry as active (prefix match). */
  match?: string[];
  description?: string;
}

/** Main destinations (always visible). */
export const PRIMARY_NAV: NavEntry[] = [
  { label: 'My Files', path: '/', icon: FiFolder, match: ['/folder/', '/dashboard'] },
  { label: 'Favorites', path: '/favorites', icon: FiStar },
  { label: 'Shared', path: '/shares', icon: FiShare2 },
  { label: 'Studio', path: '/studio', icon: FiGrid },
  { label: 'Trash', path: '/trash', icon: FiTrash2 },
];

/** Studio apps (sidebar "Apps" group and the Studio page). */
export const APPS: NavEntry[] = [
  { label: 'Documents', path: '/documents', icon: FiFileText, description: 'Write and edit rich-text documents, with an AI writing assistant.' },
  { label: 'PDF Reader', path: '/pdf', icon: FiBookOpen, description: 'Read PDFs with highlights, bookmarks and notes.' },
  { label: 'Media', path: '/media', icon: FiImage, description: 'Play audio and video, and edit images.' },
  { label: 'Data', path: '/database', icon: FiDatabase, description: 'Explore CSV and JSON files, run queries and build charts.' },
  { label: 'Boards', path: '/teams', icon: FiColumns, description: 'Plan work on Kanban boards with cards and checklists.' },
  { label: 'Whiteboard', path: '/canvas', icon: FiEdit3, match: ['/canvas/'], description: 'Sketch diagrams and brainstorm on an infinite canvas.' },
  { label: 'Code Editor', path: '/editor', icon: FiCode, match: ['/editor/'], description: 'Edit code and text files with syntax highlighting.' },
  { label: 'Vault', path: '/vault', icon: FiLock, description: 'Keep secrets in an end-to-end encrypted vault.' },
  { label: 'Automations', path: '/automations', icon: FiZap, description: 'Run actions automatically when files change.' },
  { label: 'Google Drive', path: '/gdrive', icon: FiCloud, match: ['/gdrive/'], description: 'Browse your Google Drive and copy files both ways.' },
];

/** Less frequent tools (collapsed "More" group). */
export const MORE_NAV: NavEntry[] = [
  { label: 'Workspaces', path: '/workspaces', icon: FiUsers, match: ['/workspaces/'] },
  { label: 'Upload requests', path: '/upload-requests', icon: FiUpload },
  { label: 'Activity', path: '/activity', icon: FiActivity },
  { label: 'Backups & export', path: '/backups', icon: FiHardDrive },
  { label: 'WebDAV', path: '/webdav', icon: FiServer },
];

export const ADMIN_NAV: NavEntry = { label: 'Admin', path: '/admin', icon: FiShield };

export function isNavActive(entry: NavEntry, pathname: string): boolean {
  if (pathname === entry.path) return true;
  return (entry.match || []).some(prefix => pathname.startsWith(prefix));
}
