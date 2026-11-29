import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  FiFileText,
  FiShield,
  FiCheckCircle,
  FiArrowLeft,
  FiMail,
  FiHardDrive,
  FiAlertTriangle,
} from 'react-icons/fi';

export default function TermsOfServicePage() {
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
              to="/privacy"
              className="text-sm text-white/60 hover:text-white transition-colors"
            >
              Privacy Policy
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
            <FiFileText size={14} /> Official Terms
          </div>
          <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl text-white mb-4">
            NexusCloud Terms of Service
          </h1>
          <p className="text-white/60 text-sm">
            Last Updated: <span className="text-white/90 font-medium">{lastUpdated}</span>
          </p>
        </motion.div>

        {/* Legal Text Sections */}
        <div className="space-y-10 text-white/80 text-sm leading-relaxed">
          {/* Section 1 */}
          <section className="p-8 rounded-2xl bg-white/[0.02] border border-white/10">
            <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
              <span className="text-cyan font-mono text-base">01.</span> Acceptance of Terms
            </h2>
            <p className="mb-3">
              By accessing, browsing, or utilizing the NexusCloud application and associated services (&quot;Service&quot;), you confirm that you have read, understood, and agree to be bound by these Terms of Service (&quot;Terms&quot;).
            </p>
            <p>
              If you do not agree with these Terms, you must immediately refrain from using NexusCloud.
            </p>
          </section>

          {/* Section 2 */}
          <section className="p-8 rounded-2xl bg-white/[0.02] border border-white/10">
            <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
              <span className="text-cyan font-mono text-base">02.</span> Description of Service
            </h2>
            <p className="mb-3">
              NexusCloud provides a high-performance, local-first cloud storage, document editing, and multi-cloud synchronization platform. The Service allows users to manage local files via Origin Private File System (OPFS), synchronize with remote cloud storage providers (such as Google Drive), collaborate in shared workspaces, and securely manage digital assets.
            </p>
          </section>

          {/* Section 3 */}
          <section className="p-8 rounded-2xl bg-white/[0.02] border border-white/10">
            <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
              <span className="text-cyan font-mono text-base">03.</span> User Accounts & Security
            </h2>
            <p className="mb-3">
              To use certain features of the Service, you must register for an account. You agree to:
            </p>
            <ul className="list-disc list-inside space-y-1.5 text-white/70 mb-3">
              <li>Provide accurate, current, and complete registration information.</li>
              <li>Maintain the security and confidentiality of your credentials, password, and two-factor authentication recovery codes.</li>
              <li>Notify us immediately of any unauthorized use or security breach related to your account.</li>
            </ul>
          </section>

          {/* Section 4 - Third-Party Integrations */}
          <section className="p-8 rounded-2xl bg-cyan/5 border border-cyan/20">
            <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
              <span className="text-cyan font-mono text-base">04.</span> Third-Party Services & Cloud Peers (Google Drive)
            </h2>
            <p className="mb-3">
              NexusCloud provides optional integration with third-party services, including Google Drive. By enabling Google Drive synchronization:
            </p>
            <ul className="list-disc list-inside space-y-2 text-white/70">
              <li>You authorize NexusCloud to interact with your Google Drive account solely on your behalf for requested file operations.</li>
              <li>You agree to comply with Google&apos;s Terms of Service and acceptable use policies.</li>
              <li>You acknowledge that NexusCloud does not claim ownership or rights over any data stored in your Google Drive.</li>
            </ul>
          </section>

          {/* Section 5 */}
          <section className="p-8 rounded-2xl bg-white/[0.02] border border-white/10">
            <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
              <span className="text-cyan font-mono text-base">05.</span> User Content & Intellectual Property
            </h2>
            <p className="mb-3">
              <strong>Your Content Remains Yours:</strong> You retain full copyright, intellectual property rights, and ownership of all files, documents, media, and data uploaded or created within NexusCloud.
            </p>
            <p>
              NexusCloud does not inspect, sell, or claim any proprietary interest in your content.
            </p>
          </section>

          {/* Section 6 */}
          <section className="p-8 rounded-2xl bg-white/[0.02] border border-white/10">
            <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
              <span className="text-cyan font-mono text-base">06.</span> Acceptable Use Policy
            </h2>
            <p className="mb-3">You agree not to use NexusCloud to:</p>
            <ul className="list-disc list-inside space-y-1.5 text-white/70">
              <li>Distribute malware, malicious code, or participate in denial-of-service attacks.</li>
              <li>Store or transmit illegal content or content that infringes third-party intellectual property.</li>
              <li>Attempt to circumvent security controls, authentication mechanisms, or storage quotas.</li>
            </ul>
          </section>

          {/* Section 7 */}
          <section className="p-8 rounded-2xl bg-white/[0.02] border border-white/10">
            <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
              <span className="text-cyan font-mono text-base">07.</span> Disclaimer of Warranties & Limitation of Liability
            </h2>
            <div className="p-4 rounded-xl bg-white/5 border border-white/10 text-white/70 text-xs mb-3 space-y-2">
              <p>
                THE SERVICE IS PROVIDED &quot;AS IS&quot; AND &quot;AS AVAILABLE&quot; WITHOUT WARRANTIES OF ANY KIND, EITHER EXPRESS OR IMPLIED.
              </p>
              <p>
                NEXUSCLOUD SHALL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, OR CONSEQUENTIAL DAMAGES ARISING FROM YOUR USE OF OR INABILITY TO USE THE SERVICE.
              </p>
            </div>
          </section>

          {/* Section 8 */}
          <section className="p-8 rounded-2xl bg-white/[0.02] border border-white/10">
            <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
              <span className="text-cyan font-mono text-base">08.</span> Contact
            </h2>
            <p className="mb-4">
              For any questions regarding these Terms of Service, please contact:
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
            <Link to="/privacy" className="hover:text-white transition-colors">Privacy Policy</Link>
            <Link to="/terms" className="text-cyan hover:underline">Terms of Service</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
