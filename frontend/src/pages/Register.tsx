import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '../contexts/AuthContext';
import toast from 'react-hot-toast';

export default function Register() {
  const { register, isAuthenticated } = useAuth();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  if (isAuthenticated) return <Navigate to="/" replace />;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username || !email || !password) {
      toast.error('Please fill in all fields');
      return;
    }
    if (password.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }
    setLoading(true);
    try {
      await register(username, email, password);
      toast.success('Account created!');
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Registration failed');
    }
    setLoading(false);
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4">
      <div className="gradient-mesh" />
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass-strong rounded-3xl p-8 w-full max-w-sm"
      >
        <div className="mb-4">
          <Link
            to="/home"
            className="text-xs text-fg-subtle hover:text-cyan transition-colors inline-flex items-center gap-1.5"
          >
            ← Back to NexusCloud Home
          </Link>
        </div>

        <div className="text-center mb-6">
          <h1 className="text-3xl font-bold mb-1">
            <span className="text-gradient">NexusCloud</span>
          </h1>
          <p className="text-cyan text-xs font-semibold uppercase tracking-wider mb-2">Local-First Cloud Workspace</p>
          <p className="text-fg-subtle text-xs">Create your sovereign storage & Google Drive sync account</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-xs text-fg-subtle block mb-1.5">Username</label>
            <input
              value={username}
              onChange={e => setUsername(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
              placeholder="Choose a username"
            />
          </div>
          <div>
            <label className="text-xs text-fg-subtle block mb-1.5">Email</label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
              placeholder="your@email.com"
            />
          </div>
          <div>
            <label className="text-xs text-fg-subtle block mb-1.5">Password</label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
              placeholder="At least 8 characters"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan to-cyan/80 text-space font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {loading ? 'Creating account...' : 'Create Account'}
          </button>
        </form>

        <p className="text-center text-sm text-fg-subtle mt-6">
          Already have an account?{' '}
          <Link to="/login" className="text-cyan hover:underline">Sign in</Link>
        </p>

        <div className="flex items-center justify-center gap-4 mt-6 text-xs text-fg-subtle">
          <Link to="/privacy" className="hover:text-fg-muted transition-colors">Privacy Policy</Link>
          <span>•</span>
          <Link to="/terms" className="hover:text-fg-muted transition-colors">Terms of Service</Link>
        </div>
      </motion.div>
    </div>
  );
}
