import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  FiShield,
  FiLock,
  FiEyeOff,
  FiHardDrive,
  FiCheckCircle,
  FiArrowLeft,
  FiMail,
  FiExternalLink,
  FiKey,
  FiServer,
} from 'react-icons/fi';

export default function PrivacyPolicyPage() {
  const lastUpdated = 'August 20, 2026';

  return (
    <div className="min-h-screen bg-space text-white flex flex-col selection:bg-cyan/20 selection:text-cyan">
      {/* Top Navigation */}
      <header className="border-b border-white/10 bg-space/80 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3 group">
            <img
              src="/nexuscloud-logo-120.png"
              alt="NexusCloud Logo"
              className="w-9 h-9 rounded-xl shadow-lg shadow-cyan/20 group-hover:scale-105 transition-transform object-contain border border-cyan/30 bg-[#0B0F19]"
            />
            <span className="text-xl font-bold tracking-tight bg-gradient-to-r from-cyan via-blue-400 to-indigo-300 bg-clip-text text-transparent">
              NexusCloud
            </span>
          </Link>
          <div className="flex items-center gap-4">
            <Link
              to="/terms"
              className="text-sm text-white/60 hover:text-white transition-colors"
            >
              Terms of Service
            </Link>
            <Link
              to="/login"
              className="px-4 py-2 rounded-lg bg-cyan/10 hover:bg-cyan/20 text-cyan text-sm font-medium border border-cyan/20 transition-all"
            >
              Sign In
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-4xl mx-auto px-6 py-12 w-full">
        {/* Title Header */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-12 text-center"
        >
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-cyan/10 border border-cyan/20 text-cyan text-xs font-semibold uppercase tracking-wider mb-4">
            <FiShield size={14} /> Official Privacy Policy
          </div>
          <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl text-white mb-4">
            NexusCloud Privacy Policy
          </h1>
          <p className="text-white/60 text-sm">
            Last Updated: <span className="text-white/90 font-medium">{lastUpdated}</span>
          </p>
        </motion.div>

        {/* Highlights Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-12">
          <div className="p-5 rounded-2xl bg-white/5 border border-white/10 flex flex-col gap-2">
            <div className="w-10 h-10 rounded-xl bg-cyan/10 border border-cyan/20 flex items-center justify-center text-cyan mb-2">
              <FiEyeOff size={20} />
            </div>
            <h3 className="font-semibold text-white">Zero Tracking or Ads</h3>
            <p className="text-xs text-white/60 leading-relaxed">
              We do not sell, rent, or monetize your personal files, metadata, or Google Drive content.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-white/5 border border-white/10 flex flex-col gap-2">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 mb-2">
              <FiLock size={20} />
            </div>
            <h3 className="font-semibold text-white">Local-First Storage</h3>
            <p className="text-xs text-white/60 leading-relaxed">
              Files are stored client-side in your Origin Private File System (OPFS) and synced under your direct control.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-white/5 border border-white/10 flex flex-col gap-2">
            <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 mb-2">
              <FiKey size={20} />
            </div>
            <h3 className="font-semibold text-white">Google Limited Use</h3>
            <p className="text-xs text-white/60 leading-relaxed">
              Google Drive integration strictly complies with Google API Services User Data Policy.
            </p>
          </div>
        </div>

        {/* Legal Text Sections */}
        <div className="space-y-10 text-white/80 text-sm leading-relaxed">
          {/* Section 1 */}
          <section className="p-8 rounded-2xl bg-white/[0.02] border border-white/10">
            <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
              <span className="text-cyan font-mono text-base">01.</span> Introduction & Overview
            </h2>
            <p className="mb-3">
              NexusCloud (&quot;we&quot;, &quot;us&quot;, or &quot;our&quot;) is committed to protecting your privacy and ensuring you have complete sovereignty over your data. This Privacy Policy explains how our local-first cloud storage and file management platform collects, uses, processes, and protects your information when you access or use the NexusCloud web application and related services.
            </p>
            <p>
              By using NexusCloud, you agree to the collection and use of information in accordance with this policy. If you do not agree with any part of this policy, please discontinue use of the service.
            </p>
          </section>

          {/* Section 2 - Google API & User Data */}
          <section className="p-8 rounded-2xl bg-cyan/5 border border-cyan/20">
            <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
              <span className="text-cyan font-mono text-base">02.</span> Google API Services User Data Policy & Limited Use Disclosure
            </h2>
            <div className="p-4 rounded-xl bg-space/80 border border-cyan/30 text-cyan-200 text-xs mb-4 leading-relaxed font-mono">
              NexusCloud&apos;s use and transfer to any other app of information received from Google APIs will adhere to the{' '}
              <a
                href="https://developers.google.com/terms/api-services-user-data-policy"
                target="_blank"
                rel="noreferrer"
                className="underline font-semibold hover:text-white inline-flex items-center gap-1"
              >
                Google API Services User Data Policy <FiExternalLink size={11} />
              </a>
              , including the Limited Use requirements.
            </div>

            <p className="mb-3">
              When you choose to connect your Google Drive account to NexusCloud via Google OAuth 2.0, NexusCloud requests explicit permission to access specific scopes:
            </p>
            <ul className="list-disc list-inside space-y-1.5 mb-4 text-white/70">
              <li><code className="text-cyan bg-white/5 px-1.5 py-0.5 rounded text-xs">https://www.googleapis.com/auth/drive</code>: Used strictly to allow you to browse, create, edit, rename, and transfer files between Google Drive and your NexusCloud workspace.</li>
              <li><code className="text-cyan bg-white/5 px-1.5 py-0.5 rounded text-xs">https://www.googleapis.com/auth/userinfo.profile</code> & <code className="text-cyan bg-white/5 px-1.5 py-0.5 rounded text-xs">userinfo.email</code>: Used solely to display your Google profile avatar and email inside the Google Drive Studio interface.</li>
            </ul>

            <h4 className="font-semibold text-white mb-2">Our Guarantees Regarding Google Data:</h4>
            <div className="space-y-2">
              <div className="flex items-start gap-2.5">
                <FiCheckCircle className="text-emerald-400 mt-1 flex-shrink-0" size={16} />
                <span><strong>No Human Read Access:</strong> NexusCloud staff or systems do not read your Google Drive files or personal content.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <FiCheckCircle className="text-emerald-400 mt-1 flex-shrink-0" size={16} />
                <span><strong>No AI/ML Training:</strong> Your Google Drive data is never used to train machine learning models or artificial intelligence algorithms.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <FiCheckCircle className="text-emerald-400 mt-1 flex-shrink-0" size={16} />
                <span><strong>Direct Browser-to-Google Transfer:</strong> Google Drive transfers stream directly between your browser Web Worker and Google&apos;s servers using client-side OAuth2 tokens.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <FiCheckCircle className="text-emerald-400 mt-1 flex-shrink-0" size={16} />
                <span><strong>Instant Revocation:</strong> You can disconnect and revoke Google Drive access at any time via the Studio menu or through your <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer" className="text-cyan underline">Google Account Security Settings</a>.</span>
              </div>
            </div>
          </section>

          {/* Section 3 */}
          <section className="p-8 rounded-2xl bg-white/[0.02] border border-white/10">
            <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
              <span className="text-cyan font-mono text-base">03.</span> Information We Collect
            </h2>
            <div className="space-y-4">
              <div>
                <h3 className="font-semibold text-white mb-1">Account Information</h3>
                <p className="text-white/70">
                  When you register for an account, we store your chosen username, email address, password hash (hashed via Argon2/bcrypt), and account creation timestamps.
                </p>
              </div>
              <div>
                <h3 className="font-semibold text-white mb-1">User Content & Files</h3>
                <p className="text-white/70">
                  Files you upload, create, or import into NexusCloud are stored in your encrypted local Origin Private File System (OPFS) and/or synchronized to your designated private workspace.
                </p>
              </div>
              <div>
                <h3 className="font-semibold text-white mb-1">Operational & Activity Logs</h3>
                <p className="text-white/70">
                  For security and audit purposes, NexusCloud maintains an internal activity log (e.g. login events, file deletions, quota checks) visible to you in your Activity Log dashboard.
                </p>
              </div>
            </div>
          </section>

          {/* Section 4 */}
          <section className="p-8 rounded-2xl bg-white/[0.02] border border-white/10">
            <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
              <span className="text-cyan font-mono text-base">04.</span> Data Security & Storage Architecture
            </h2>
            <p className="mb-3">
              We enforce strict industry-leading security practices across our software stack:
            </p>
            <ul className="list-disc list-inside space-y-2 text-white/70">
              <li><strong>Transport Encryption:</strong> All data in transit is encrypted using TLS 1.3 / HTTPS.</li>
              <li><strong>Local-First Isolation:</strong> Client-side storage uses browser-isolated Origin Private File System (OPFS) and IndexedDB accessible only to your authenticated origin.</li>
              <li><strong>Authentication & Tokens:</strong> Stateless JSON Web Tokens (JWT) with HTTP-only, secure, SameSite cookies and PKCE OAuth2 verification.</li>
              <li><strong>Two-Factor Authentication (2FA):</strong> Support for TOTP two-factor authentication and encrypted recovery backup codes.</li>
            </ul>
          </section>

          {/* Section 5 */}
          <section className="p-8 rounded-2xl bg-white/[0.02] border border-white/10">
            <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
              <span className="text-cyan font-mono text-base">05.</span> Your Rights & Data Deletion
            </h2>
            <p className="mb-3">
              You maintain complete ownership and control over your data:
            </p>
            <ul className="list-disc list-inside space-y-1.5 text-white/70 mb-4">
              <li><strong>Export:</strong> You can download or export all your files and workspaces at any time.</li>
              <li><strong>Deletion:</strong> You can permanently purge files, empty trash, and delete your account directly from your settings.</li>
              <li><strong>Cache Clearing:</strong> You can clear your local OPFS browser cache anytime without affecting cloud peers.</li>
            </ul>
          </section>

          {/* Section 6 - Contact */}
          <section className="p-8 rounded-2xl bg-white/[0.02] border border-white/10">
            <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
              <span className="text-cyan font-mono text-base">06.</span> Contact & Inquiries
            </h2>
            <p className="mb-4">
              If you have any questions, concerns, or requests regarding this Privacy Policy or your data, please contact our privacy team:
            </p>
            <a
              href="mailto:xuspanel@gmail.com"
              className="flex items-center gap-3 p-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 transition-colors w-fit group"
            >
              <FiMail className="text-cyan group-hover:scale-110 transition-transform" size={18} />
              <span className="font-mono text-white select-all">xuspanel@gmail.com</span>
            </a>
          </section>
        </div>

        {/* Bottom Back Button */}
        <div className="mt-12 text-center">
          <Link
            to="/"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white text-sm font-medium transition-all"
          >
            <FiArrowLeft size={16} /> Return to NexusCloud Home
          </Link>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-white/10 py-8 bg-space/60 text-center text-xs text-fg-subtle">
        <div className="max-w-5xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p>© {new Date().getFullYear()} NexusCloud. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <Link to="/privacy" className="text-cyan hover:underline">Privacy Policy</Link>
            <Link to="/terms" className="hover:text-white transition-colors">Terms of Service</Link>
            <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer" className="hover:text-white transition-colors">Google User Data Policy</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
