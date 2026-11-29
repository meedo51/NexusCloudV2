import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  FiHardDrive,
  FiCloud,
  FiZap,
  FiShield,
  FiLock,
  FiCheckCircle,
  FiArrowRight,
  FiFolder,
  FiFileText,
  FiRefreshCw,
  FiCode,
  FiEye,
  FiExternalLink,
  FiLayers,
  FiDatabase,
  FiShare2,
  FiKey,
  FiCpu,
  FiCheck,
  FiInfo,
  FiMail,
} from 'react-icons/fi';
import { useAuth } from '../contexts/AuthContext';

export default function LandingPage() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="min-h-screen bg-space text-white flex flex-col selection:bg-cyan/20 selection:text-cyan">
      {/* Top Navigation Bar */}
      <header className="border-b border-white/10 bg-space/90 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3.5 group">
            <img
              src="/nexuscloud-logo-120.png"
              alt="NexusCloud Logo"
              className="w-11 h-11 rounded-xl shadow-lg shadow-cyan/25 group-hover:scale-105 transition-transform object-contain border border-cyan/30 bg-[#0B0F19] p-1"
            />
            <div className="flex flex-col">
              <span className="text-xl font-extrabold tracking-tight bg-gradient-to-r from-cyan via-blue-400 to-indigo-300 bg-clip-text text-transparent">
                NexusCloud
              </span>
              <span className="text-[10px] text-cyan uppercase tracking-wider font-semibold">Local-First Cloud Workspace</span>
            </div>
          </Link>

          <nav className="hidden lg:flex items-center gap-8 text-sm text-white/70 font-medium">
            <a href="#app-purpose" className="hover:text-cyan transition-colors">Purpose of App</a>
            <a href="#gdrive-transparency" className="hover:text-cyan transition-colors">Google Drive Integration</a>
            <a href="#app-features" className="hover:text-cyan transition-colors">Features</a>
            <a href="#data-security" className="hover:text-cyan transition-colors">Security</a>
            <Link to="/privacy" className="hover:text-cyan transition-colors">Privacy Policy</Link>
            <Link to="/terms" className="hover:text-cyan transition-colors">Terms of Service</Link>
          </nav>

          <div className="flex items-center gap-3">
            {isAuthenticated ? (
              <Link
                to="/dashboard"
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan to-blue-500 text-space font-bold text-sm hover:shadow-lg hover:shadow-cyan/25 hover:opacity-95 transition-all flex items-center gap-2"
              >
                Open Workspace <FiArrowRight size={15} />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-4 py-2 rounded-xl text-white/80 hover:text-white text-sm font-medium hover:bg-white/5 transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan to-blue-500 text-space font-bold text-sm hover:shadow-lg hover:shadow-cyan/25 hover:opacity-95 transition-all"
                >
                  Create Account
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden pt-16 pb-20 border-b border-white/5 bg-gradient-to-b from-cyan/[0.03] to-transparent">
        <div className="gradient-mesh opacity-25" />
        <div className="max-w-5xl mx-auto px-6 text-center relative z-10">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
          >
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-cyan/10 border border-cyan/20 text-cyan text-xs font-semibold uppercase tracking-wider mb-6">
              <FiZap size={14} /> Official Application Overview & Verification Documentation
            </div>

            <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-white mb-6 leading-tight">
              Sovereign Cloud Storage & <br className="hidden sm:inline" />
              <span className="bg-gradient-to-r from-cyan via-blue-400 to-indigo-400 bg-clip-text text-transparent">
                Google Drive Remote Sync
              </span>
            </h1>

            <p className="text-lg sm:text-xl text-white/80 max-w-3xl mx-auto mb-10 leading-relaxed font-normal">
              <strong>NexusCloud</strong> is a high-performance, local-first cloud file management platform. It enables users to store files client-side with native hardware speeds (OPFS), organize folders, edit code and documents, and seamlessly synchronize data with Google Drive.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-10">
              <Link
                to={isAuthenticated ? "/dashboard" : "/login"}
                className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-gradient-to-r from-cyan via-cyan to-blue-500 text-space font-bold text-base hover:shadow-xl hover:shadow-cyan/20 hover:opacity-95 transition-all flex items-center justify-center gap-2 group"
              >
                {isAuthenticated ? "Launch Dashboard" : "Get Started Free"}
                <FiArrowRight className="group-hover:translate-x-1 transition-transform" size={18} />
              </Link>
              <Link
                to="/privacy"
                className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white font-medium text-base transition-colors flex items-center justify-center gap-2"
              >
                <FiShield className="text-cyan" /> View Privacy Policy
              </Link>
            </div>

            {/* Quick Badges */}
            <div className="flex flex-wrap items-center justify-center gap-6 text-xs text-white/60">
              <span className="flex items-center gap-2"><FiCheck className="text-emerald-400" /> No Third-Party Tracking</span>
              <span className="flex items-center gap-2"><FiCheck className="text-emerald-400" /> Zero RAM Streaming Transfers</span>
              <span className="flex items-center gap-2"><FiCheck className="text-emerald-400" /> Google Limited Use Compliant</span>
              <span className="flex items-center gap-2"><FiCheck className="text-emerald-400" /> Local-First OPFS Storage</span>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Section 1: Explicit Purpose of the Application */}
      <section id="app-purpose" className="py-20 border-b border-white/5 bg-white/[0.01]">
        <div className="max-w-6xl mx-auto px-6">
          <div className="p-8 sm:p-12 rounded-3xl bg-gradient-to-br from-white/[0.04] to-cyan/[0.02] border border-cyan/30 shadow-2xl mb-16">
            <div className="max-w-4xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan/10 border border-cyan/20 text-cyan text-xs font-bold uppercase tracking-wider mb-4">
                <FiInfo size={14} /> Purpose of the Application
              </div>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-white mb-6">
                What is the Purpose of NexusCloud?
              </h2>
              <p className="text-base sm:text-lg text-white/80 leading-relaxed mb-6">
                The primary purpose of <strong>NexusCloud</strong> is to provide users with a secure, sovereign, and ultra-fast workspace to store, organize, view, edit, and synchronize files across their devices and cloud providers.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4">
                <div className="p-6 rounded-2xl bg-space/80 border border-white/10">
                  <h3 className="text-lg font-bold text-cyan mb-2 flex items-center gap-2">
                    <FiHardDrive size={18} /> 1. Local-First High-Speed Storage
                  </h3>
                  <p className="text-sm text-white/70 leading-relaxed">
                    Stores files locally inside the browser&apos;s Origin Private File System (OPFS). This provides instant 0ms file loading, offline accessibility, and hardware-accelerated media streaming without saturating memory.
                  </p>
                </div>

                <div className="p-6 rounded-2xl bg-space/80 border border-white/10">
                  <h3 className="text-lg font-bold text-cyan mb-2 flex items-center gap-2">
                    <FiCloud size={18} /> 2. Google Drive Remote Sync Peer
                  </h3>
                  <p className="text-sm text-white/70 leading-relaxed">
                    Enables users to connect their Google Drive account to import files into their local workspace, backup local documents to Google Drive, and edit remote Google Drive files in real-time.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="p-8 rounded-3xl bg-white/[0.03] border border-white/10 hover:border-cyan/30 transition-all flex flex-col gap-4">
              <div className="w-12 h-12 rounded-2xl bg-cyan/10 border border-cyan/20 flex items-center justify-center text-cyan">
                <FiZap size={24} />
              </div>
              <h3 className="text-xl font-bold text-white">0ms Local Latency</h3>
              <p className="text-sm text-white/60 leading-relaxed">
                Utilizes browser Dedicated Web Workers and SyncAccessHandles to process multi-gigabyte files with zero main-thread lag.
              </p>
            </div>

            <div className="p-8 rounded-3xl bg-white/[0.03] border border-white/10 hover:border-cyan/30 transition-all flex flex-col gap-4">
              <div className="w-12 h-12 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
                <FiRefreshCw size={24} />
              </div>
              <h3 className="text-xl font-bold text-white">Bidirectional Sync</h3>
              <p className="text-sm text-white/60 leading-relaxed">
                Seamlessly transfer files between local disk and remote Google Drive folders with chunked, resumable uploads and zero RAM exhaustion.
              </p>
            </div>

            <div className="p-8 rounded-3xl bg-white/[0.03] border border-white/10 hover:border-cyan/30 transition-all flex flex-col gap-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                <FiShield size={24} />
              </div>
              <h3 className="text-xl font-bold text-white">Strict Data Privacy</h3>
              <p className="text-sm text-white/60 leading-relaxed">
                Files and OAuth tokens remain under your exclusive control. NexusCloud does not sell, inspect, or use your data for advertising or AI training.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Google Drive Transparency & Scopes Breakdown */}
      <section id="gdrive-transparency" className="py-20 border-b border-white/5 bg-gradient-to-b from-transparent via-cyan/[0.02] to-transparent">
        <div className="max-w-6xl mx-auto px-6">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan/10 border border-cyan/20 text-cyan text-xs font-semibold uppercase tracking-wider mb-3">
              <FiCloud size={14} /> Google OAuth2 Integration & Scopes
            </div>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-white mb-4">
              Why NexusCloud Requests Google Drive Permissions
            </h2>
            <p className="text-white/60 text-base leading-relaxed">
              When you connect your Google account, NexusCloud requests access strictly to fulfill user-initiated file management and synchronization actions.
            </p>
          </div>

          {/* Scopes Table */}
          <div className="overflow-hidden rounded-3xl border border-white/10 bg-white/[0.02] mb-10">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/10 bg-white/5 text-xs uppercase tracking-wider text-white/60 font-semibold">
                <tr>
                  <th className="p-5">OAuth Scope</th>
                  <th className="p-5">Why NexusCloud Needs It</th>
                  <th className="p-5">How Your Data is Handled</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-white/80">
                <tr>
                  <td className="p-5 font-mono text-xs text-cyan">
                    https://www.googleapis.com/auth/drive
                  </td>
                  <td className="p-5 text-xs leading-relaxed">
                    Allows users to browse their Google Drive files, create folders, rename, move, star, edit text/code files, and stream files between Google Drive and their local OPFS storage.
                  </td>
                  <td className="p-5 text-xs text-emerald-400">
                    Transfers stream directly between your browser and Google API endpoints. Files are never stored on unauthorized third-party servers.
                  </td>
                </tr>
                <tr>
                  <td className="p-5 font-mono text-xs text-cyan">
                    https://www.googleapis.com/auth/userinfo.profile
                  </td>
                  <td className="p-5 text-xs leading-relaxed">
                    Displays your Google account name and avatar in the Google Drive Studio header so you know which account is active.
                  </td>
                  <td className="p-5 text-xs text-emerald-400">
                    Rendered purely in your client session. Never shared or sold.
                  </td>
                </tr>
                <tr>
                  <td className="p-5 font-mono text-xs text-cyan">
                    https://www.googleapis.com/auth/userinfo.email
                  </td>
                  <td className="p-5 text-xs leading-relaxed">
                    Identifies your Google account email to manage file sharing permissions and verify sync ownership.
                  </td>
                  <td className="p-5 text-xs text-emerald-400">
                    Kept private. No promotional emails or spam.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Google Limited Use Compliance Callout */}
          <div className="p-8 rounded-3xl bg-cyan/5 border border-cyan/20 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-cyan/20 border border-cyan/30 flex items-center justify-center text-cyan">
                <FiLock size={18} />
              </div>
              <h3 className="text-lg font-bold text-white">Google API Services User Data Policy (Limited Use Disclosure)</h3>
            </div>
            <p className="text-sm text-cyan-100/90 leading-relaxed font-mono bg-space/80 p-4 rounded-2xl border border-cyan/30">
              NexusCloud&apos;s use and transfer to any other app of information received from Google APIs will adhere to the{' '}
              <a
                href="https://developers.google.com/terms/api-services-user-data-policy"
                target="_blank"
                rel="noreferrer"
                className="text-cyan underline font-bold hover:text-white inline-flex items-center gap-1"
              >
                Google API Services User Data Policy <FiExternalLink size={12} />
              </a>
              , including the Limited Use requirements.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-white/80 pt-2">
              <div className="flex items-center gap-2">
                <FiCheckCircle className="text-emerald-400 flex-shrink-0" />
                <span>No human will read your Google Drive files or personal data.</span>
              </div>
              <div className="flex items-center gap-2">
                <FiCheckCircle className="text-emerald-400 flex-shrink-0" />
                <span>Data is never used for advertising or marketing profiling.</span>
              </div>
              <div className="flex items-center gap-2">
                <FiCheckCircle className="text-emerald-400 flex-shrink-0" />
                <span>No AI/ML model training on your private Google Drive files.</span>
              </div>
              <div className="flex items-center gap-2">
                <FiCheckCircle className="text-emerald-400 flex-shrink-0" />
                <span>You can disconnect Google Drive and revoke access at any time.</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Feature Suite Showcase */}
      <section id="app-features" className="py-20 border-b border-white/5 bg-white/[0.01]">
        <div className="max-w-6xl mx-auto px-6">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <span className="text-cyan text-xs font-bold uppercase tracking-wider">Features</span>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-white mt-2 mb-4">
              Powerful Tools Built for Productivity & Privacy
            </h2>
            <p className="text-white/60 text-base leading-relaxed">
              Explore the built-in applications and capabilities available inside NexusCloud.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="p-6 rounded-2xl bg-white/[0.02] border border-white/10 hover:border-cyan/30 transition-all">
              <FiFolder className="text-cyan mb-3" size={26} />
              <h4 className="font-bold text-white mb-1.5 text-base">Dual-Pane Commander</h4>
              <p className="text-xs text-white/60 leading-relaxed">Split-screen file browser comparing local OPFS and Google Drive with drag-and-drop transfers.</p>
            </div>

            <div className="p-6 rounded-2xl bg-white/[0.02] border border-white/10 hover:border-cyan/30 transition-all">
              <FiCode className="text-emerald-400 mb-3" size={26} />
              <h4 className="font-bold text-white mb-1.5 text-base">Live Code & Text Editor</h4>
              <p className="text-xs text-white/60 leading-relaxed">Syntax-highlighted code editor, markdown viewer, and live document editor with direct saving.</p>
            </div>

            <div className="p-6 rounded-2xl bg-white/[0.02] border border-white/10 hover:border-cyan/30 transition-all">
              <FiEye className="text-purple-400 mb-3" size={26} />
              <h4 className="font-bold text-white mb-1.5 text-base">Media Studio & PDF</h4>
              <p className="text-xs text-white/60 leading-relaxed">Hardware-accelerated media streaming for video/audio and high-resolution PDF reader.</p>
            </div>

            <div className="p-6 rounded-2xl bg-white/[0.02] border border-white/10 hover:border-cyan/30 transition-all">
              <FiShare2 className="text-blue-400 mb-3" size={26} />
              <h4 className="font-bold text-white mb-1.5 text-base">Share & Permissions</h4>
              <p className="text-xs text-white/60 leading-relaxed">Invite collaborators, manage roles (Viewer, Commenter, Editor), and generate password-protected links.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: Security Architecture */}
      <section id="data-security" className="py-20 border-b border-white/5">
        <div className="max-w-6xl mx-auto px-6">
          <div className="p-10 rounded-3xl bg-white/[0.02] border border-white/10">
            <div className="max-w-3xl">
              <span className="text-cyan text-xs font-bold uppercase tracking-wider">Zero-Trust Architecture</span>
              <h2 className="text-3xl font-extrabold text-white mt-2 mb-4">
                Enterprise-Grade Security & Storage Isolation
              </h2>
              <p className="text-white/70 text-sm leading-relaxed mb-6">
                NexusCloud uses modern cryptography and browser security isolation to safeguard your files:
              </p>
              <ul className="space-y-3 text-sm text-white/80">
                <li className="flex items-start gap-3">
                  <FiCheckCircle className="text-cyan mt-1 flex-shrink-0" />
                  <span><strong>Transport Security:</strong> All API communication is strictly encrypted with TLS 1.3 / HTTPS.</span>
                </li>
                <li className="flex items-start gap-3">
                  <FiCheckCircle className="text-cyan mt-1 flex-shrink-0" />
                  <span><strong>Origin Isolation:</strong> OPFS storage and IndexedDB caches are strictly isolated to your verified domain.</span>
                </li>
                <li className="flex items-start gap-3">
                  <FiCheckCircle className="text-cyan mt-1 flex-shrink-0" />
                  <span><strong>Encrypted Vaults:</strong> Optional client-side AES-256 encrypted vaults for sensitive credentials and files.</span>
                </li>
                <li className="flex items-start gap-3">
                  <FiCheckCircle className="text-cyan mt-1 flex-shrink-0" />
                  <span><strong>Two-Factor Authentication:</strong> Support for TOTP 2FA and WebAuthn Passkeys.</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/10 py-12 bg-space text-xs text-white/50">
        <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <img
              src="/nexuscloud-logo-120.png"
              alt="NexusCloud Logo"
              className="w-9 h-9 rounded-xl border border-cyan/30 bg-[#0B0F19] object-contain shadow-md p-0.5"
            />
            <div>
              <span className="font-bold text-white text-sm">NexusCloud</span>
              <p className="text-[11px] text-white/40">© {new Date().getFullYear()} NexusCloud. All rights reserved.</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-6 text-white/70 font-medium">
            <Link to="/privacy" className="hover:text-cyan transition-colors">Privacy Policy</Link>
            <Link to="/terms" className="hover:text-cyan transition-colors">Terms of Service</Link>
            <a href="mailto:xuspanel@gmail.com" className="hover:text-white transition-colors flex items-center gap-1">
              <FiMail size={13} className="text-cyan" /> xuspanel@gmail.com
            </a>
            <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer" className="hover:text-white transition-colors inline-flex items-center gap-1">
              Google User Data Policy <FiExternalLink size={11} />
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
