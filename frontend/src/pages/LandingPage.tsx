import { Link } from 'react-router-dom';
import {
  FiArrowRight, FiCheck, FiCheckCircle, FiCloud, FiExternalLink, FiFileText, FiFolder,
  FiLock, FiMail, FiMessageCircle, FiShare2, FiShield, FiSmartphone, FiUploadCloud, FiWifiOff,
} from 'react-icons/fi';
import type { IconType } from 'react-icons';
import { useAuth } from '../contexts/AuthContext';

/*
 * Public home page. Written in plain language for people deciding whether to sign up.
 * The "Google Drive" section and the Privacy / Terms links are also what Google's
 * OAuth verification reviewers read, so keep them accurate and easy to find.
 */

const FEATURES: { icon: IconType; title: string; text: string }[] = [
  { icon: FiUploadCloud, title: 'Keep all your files in one place', text: 'Upload documents, photos, videos and anything else. Organise them in folders, star favourites and find them again with search.' },
  { icon: FiWifiOff, title: 'Works when you are offline', text: 'Files you open are kept on your device, so they load instantly and are still there when the connection drops.' },
  { icon: FiFileText, title: 'Open and edit in the browser', text: 'Write documents, edit code and notes, read PDFs and play music or video without installing anything.' },
  { icon: FiShare2, title: 'Share safely', text: 'Send a link to a file or folder. Add a password or an expiry date, and choose whether people can only view or also download.' },
  { icon: FiMessageCircle, title: 'Ask questions about your files', text: 'The built-in assistant can summarise a file or answer questions about it. It only reads the files you point it to.' },
  { icon: FiSmartphone, title: 'Use it on any device', text: 'Works on computers, tablets and phones. Install it like an app from your browser if you want an icon on your home screen.' },
];

const STEPS = [
  { title: 'Create a free account', text: 'All you need is a username, an email address and a password.' },
  { title: 'Add your files', text: 'Drag files into the window or tap Upload. Folders keep things tidy.' },
  { title: 'Open, edit and share', text: 'Click a file to open it. Use Share when you want someone else to see it.' },
];

const SAFETY = [
  { title: 'Your files are private', text: 'Only you can see your files unless you choose to share them.' },
  { title: 'Encrypted on the way', text: 'Everything travels over a secure (HTTPS) connection.' },
  { title: 'Extra sign-in protection', text: 'Turn on two-step sign-in with an authenticator app or a passkey.' },
  { title: 'A vault for secrets', text: 'Keep passwords and sensitive notes in a vault that is encrypted on your own device.' },
  { title: 'Take your data with you', text: 'Download everything you have stored, at any time.' },
  { title: 'No ads, no selling', text: 'We do not show ads, sell your data or use your files to train AI models.' },
];

const SCOPES = [
  {
    scope: 'https://www.googleapis.com/auth/drive',
    why: 'Lets you browse your Google Drive inside NexusCloud, and copy, move, rename, create or edit files and folders there when you ask it to.',
    how: 'Used only for actions you start. File transfers go between your browser, NexusCloud and Google. Nothing is shared with anyone else.',
  },
  {
    scope: 'https://www.googleapis.com/auth/userinfo.profile',
    why: 'Shows your Google name and picture so you can see which Google account is connected.',
    how: 'Shown only to you. Never shared or sold.',
  },
  {
    scope: 'https://www.googleapis.com/auth/userinfo.email',
    why: 'Shows which Google account is connected and lets you share Drive files with other people by email.',
    how: 'Kept private. We do not send you marketing email.',
  },
];

function PrimaryCta({ authed, className = '' }: { authed: boolean; className?: string }) {
  return (
    <Link
      to={authed ? '/dashboard' : '/register'}
      className={`inline-flex items-center justify-center gap-2 h-12 px-7 rounded-xl bg-cyan text-space font-bold hover:bg-cyan/85 transition-colors ${className}`}
    >
      {authed ? 'Open my files' : 'Create a free account'} <FiArrowRight aria-hidden />
    </Link>
  );
}

export default function LandingPage() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="min-h-screen bg-space text-fg flex flex-col selection:bg-cyan/20">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-cyan focus:text-space font-semibold">
        Skip to content
      </a>

      <header className="border-b border-line bg-space/90 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-3">
            <img src="/nexuscloud-logo-120.png" alt="" width={36} height={36} className="w-9 h-9 rounded-xl border border-cyan/30 bg-space p-0.5 object-contain" />
            <span className="text-lg font-extrabold tracking-tight text-white">NexusCloud</span>
          </Link>

          <nav aria-label="Page sections" className="hidden md:flex items-center gap-6 text-sm text-fg-muted">
            <a href="#features" className="hover:text-white transition-colors">Features</a>
            <a href="#safety" className="hover:text-white transition-colors">Privacy & safety</a>
            <a href="#google-drive" className="hover:text-white transition-colors">Google Drive</a>
          </nav>

          <div className="flex items-center gap-2">
            {isAuthenticated ? (
              <Link to="/dashboard" className="h-10 px-4 inline-flex items-center gap-2 rounded-xl bg-cyan text-space font-bold text-sm hover:bg-cyan/85 transition-colors">
                Open my files <FiArrowRight aria-hidden />
              </Link>
            ) : (
              <>
                <Link to="/login" className="h-10 px-4 inline-flex items-center rounded-xl text-sm font-medium text-fg-muted hover:text-white hover:bg-white/5 transition-colors">
                  Sign in
                </Link>
                <Link to="/register" className="h-10 px-4 inline-flex items-center rounded-xl bg-cyan text-space font-bold text-sm hover:bg-cyan/85 transition-colors">
                  Sign up
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="main" className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-line">
          <div className="absolute inset-0 bg-gradient-to-b from-cyan/[0.06] to-transparent pointer-events-none" aria-hidden />
          <div className="relative max-w-4xl mx-auto px-4 sm:px-6 py-20 sm:py-28 text-center">
            <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-white leading-tight">
              Your files, safe and <span className="text-cyan">ready wherever you are</span>
            </h1>
            <p className="mt-6 text-lg sm:text-xl text-fg-muted max-w-2xl mx-auto leading-relaxed">
              NexusCloud is a private online drive. Store your files, open and edit them in your browser,
              share them with a link, and keep working even when you are offline.
            </p>
            <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-3">
              <PrimaryCta authed={isAuthenticated} className="w-full sm:w-auto" />
              <a href="#features" className="w-full sm:w-auto inline-flex items-center justify-center h-12 px-7 rounded-xl border border-line-strong bg-white/5 text-white font-medium hover:bg-white/10 transition-colors">
                See what it does
              </a>
            </div>
            <ul className="mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-fg-subtle">
              {['Free to start', 'No ads', 'Works offline', 'Connect Google Drive if you want to'].map(t => (
                <li key={t} className="flex items-center gap-2"><FiCheck className="text-emerald-400" aria-hidden /> {t}</li>
              ))}
            </ul>
          </div>
        </section>

        {/* Features */}
        <section id="features" aria-labelledby="features-title" className="py-20 border-b border-line scroll-mt-16">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <div className="max-w-2xl mb-12">
              <h2 id="features-title" className="text-3xl sm:text-4xl font-extrabold text-white">What you can do</h2>
              <p className="mt-3 text-fg-muted">Everything you need to keep your files organised, in one simple place.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {FEATURES.map(f => (
                <div key={f.title} className="p-6 rounded-2xl bg-white/[0.03] border border-line">
                  <div className="w-11 h-11 rounded-xl bg-cyan/10 border border-cyan/20 flex items-center justify-center text-cyan mb-4">
                    <f.icon size={20} aria-hidden />
                  </div>
                  <h3 className="text-lg font-bold text-white">{f.title}</h3>
                  <p className="mt-2 text-sm text-fg-muted leading-relaxed">{f.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section aria-labelledby="how-title" className="py-20 border-b border-line bg-white/[0.015]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <h2 id="how-title" className="text-3xl sm:text-4xl font-extrabold text-white mb-12">Getting started takes a minute</h2>
            <ol className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {STEPS.map((s, i) => (
                <li key={s.title} className="p-6 rounded-2xl border border-line bg-space">
                  <span className="inline-flex w-9 h-9 items-center justify-center rounded-full bg-cyan text-space font-bold mb-4" aria-hidden>{i + 1}</span>
                  <h3 className="text-lg font-bold text-white">{s.title}</h3>
                  <p className="mt-2 text-sm text-fg-muted leading-relaxed">{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Safety */}
        <section id="safety" aria-labelledby="safety-title" className="py-20 border-b border-line scroll-mt-16">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <div className="max-w-2xl mb-12">
              <h2 id="safety-title" className="text-3xl sm:text-4xl font-extrabold text-white flex items-center gap-3">
                <FiShield className="text-cyan shrink-0" aria-hidden /> Privacy & safety
              </h2>
              <p className="mt-3 text-fg-muted">Your files belong to you. Here is how we look after them.</p>
            </div>
            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-6">
              {SAFETY.map(s => (
                <li key={s.title} className="flex gap-3">
                  <FiCheckCircle className="text-emerald-400 mt-1 shrink-0" aria-hidden />
                  <div>
                    <h3 className="font-semibold text-white">{s.title}</h3>
                    <p className="mt-1 text-sm text-fg-muted leading-relaxed">{s.text}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-10 text-sm text-fg-muted">
              Read the full details in our <Link to="/privacy" className="text-cyan underline underline-offset-2 hover:text-white">Privacy Policy</Link> and{' '}
              <Link to="/terms" className="text-cyan underline underline-offset-2 hover:text-white">Terms of Service</Link>.
            </p>
          </div>
        </section>

        {/* Google Drive (also read by Google OAuth verification reviewers) */}
        <section id="google-drive" aria-labelledby="gdrive-title" className="py-20 border-b border-line bg-white/[0.015] scroll-mt-16">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <div className="max-w-3xl mb-10">
              <h2 id="gdrive-title" className="text-3xl sm:text-4xl font-extrabold text-white flex items-center gap-3">
                <FiCloud className="text-cyan shrink-0" aria-hidden /> How NexusCloud uses Google Drive
              </h2>
              <p className="mt-4 text-fg-muted leading-relaxed">
                Connecting Google Drive is optional. If you connect it, you can see your Drive files next to your
                NexusCloud files, copy files between them, and edit Drive files without leaving NexusCloud.
                NexusCloud only touches your Drive when you ask it to, and you can disconnect at any time.
              </p>
            </div>

            <h3 className="text-lg font-bold text-white mb-4">Permissions we ask Google for</h3>
            <div className="rounded-2xl border border-line overflow-hidden mb-10">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm min-w-[640px]">
                  <thead className="bg-white/5 text-xs uppercase tracking-wider text-fg-subtle">
                    <tr>
                      <th scope="col" className="p-4 font-semibold">Permission</th>
                      <th scope="col" className="p-4 font-semibold">Why we need it</th>
                      <th scope="col" className="p-4 font-semibold">How your data is handled</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 text-fg-muted">
                    {SCOPES.map(s => (
                      <tr key={s.scope} className="align-top">
                        <td className="p-4 font-mono text-xs text-cyan break-all">{s.scope}</td>
                        <td className="p-4 leading-relaxed">{s.why}</td>
                        <td className="p-4 leading-relaxed">{s.how}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="p-6 sm:p-8 rounded-2xl bg-cyan/5 border border-cyan/20">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <FiLock className="text-cyan" aria-hidden /> Google API Services User Data Policy (Limited Use)
              </h3>
              <p className="mt-3 text-sm text-fg leading-relaxed">
                NexusCloud&apos;s use and transfer to any other app of information received from Google APIs will adhere to the{' '}
                <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer" className="text-cyan underline underline-offset-2 hover:text-white inline-flex items-center gap-1">
                  Google API Services User Data Policy <FiExternalLink size={12} aria-hidden />
                </a>
                , including the Limited Use requirements.
              </p>
              <ul className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-fg-muted">
                {[
                  'No person reads your Google Drive files or personal data.',
                  'Your Google data is never used for advertising.',
                  'Your Google Drive files are never used to train AI models.',
                  'You can disconnect Google Drive and remove access at any time.',
                ].map(t => (
                  <li key={t} className="flex items-start gap-2"><FiCheckCircle className="text-emerald-400 mt-0.5 shrink-0" aria-hidden /> {t}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Final call to action */}
        <section aria-labelledby="cta-title" className="py-20">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center">
            <FiFolder className="mx-auto text-cyan mb-4" size={32} aria-hidden />
            <h2 id="cta-title" className="text-3xl sm:text-4xl font-extrabold text-white">Ready to get organised?</h2>
            <p className="mt-3 text-fg-muted">Create your free account and upload your first file in under a minute.</p>
            <div className="mt-8"><PrimaryCta authed={isAuthenticated} /></div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line py-10 text-sm text-fg-subtle">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col md:flex-row items-center justify-between gap-6">
          <p>© {new Date().getFullYear()} NexusCloud</p>
          <nav aria-label="Legal" className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-fg-muted">
            <Link to="/privacy" className="hover:text-white transition-colors">Privacy Policy</Link>
            <Link to="/terms" className="hover:text-white transition-colors">Terms of Service</Link>
            <a href="mailto:xuspanel@gmail.com" className="hover:text-white transition-colors inline-flex items-center gap-1.5">
              <FiMail size={13} aria-hidden /> xuspanel@gmail.com
            </a>
            <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer" className="hover:text-white transition-colors inline-flex items-center gap-1">
              Google User Data Policy <FiExternalLink size={11} aria-hidden />
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
