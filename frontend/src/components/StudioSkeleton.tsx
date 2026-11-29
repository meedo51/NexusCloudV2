import { motion } from 'framer-motion';

export default function StudioSkeleton() {
  return (
    <div className="flex flex-col h-full w-full bg-[#0B0F19] text-gray-200 select-none overflow-hidden animate-pulse">
      {/* Studio Header Bar Skeleton */}
      <div className="h-14 border-b border-gray-800 bg-[#0E1322] px-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gray-800/80 animate-pulse" />
          <div className="h-5 w-36 rounded bg-gray-800/80" />
          <div className="h-4 w-20 rounded-full bg-cyan-500/20 border border-cyan-500/30" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-8 w-20 rounded-lg bg-gray-800/70" />
          <div className="h-8 w-24 rounded-lg bg-cyan-500/30 border border-cyan-500/40" />
        </div>
      </div>

      {/* Sub-toolbar Skeleton */}
      <div className="h-11 border-b border-gray-800/80 bg-[#0B0F19]/90 px-6 flex items-center gap-4">
        <div className="h-6 w-16 rounded bg-gray-800/60" />
        <div className="h-6 w-16 rounded bg-gray-800/60" />
        <div className="h-4 w-px bg-gray-800" />
        <div className="h-6 w-24 rounded bg-gray-800/60" />
        <div className="h-6 w-20 rounded bg-gray-800/60" />
      </div>

      {/* Main Studio Body Skeleton */}
      <div className="flex-1 flex items-center justify-center relative p-8">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-cyan-900/10 via-transparent to-transparent pointer-events-none" />

        <div className="flex flex-col items-center justify-center space-y-4">
          <motion.div
            className="w-12 h-12 rounded-xl border border-cyan-500/40 bg-cyan-500/10 flex items-center justify-center shadow-lg shadow-cyan-500/10"
            animate={{ scale: [1, 1.05, 1], opacity: [0.7, 1, 0.7] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
          >
            <div className="w-5 h-5 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
          </motion.div>
          <div className="text-sm font-medium text-cyan-400/80 tracking-wider uppercase">
            Loading Studio Module...
          </div>
          <div className="flex gap-1.5 justify-center">
            {[0, 1, 2].map((i) => (
              <motion.div
                key={i}
                className="w-2 h-2 rounded-full bg-cyan-400/60"
                animate={{ y: [0, -6, 0] }}
                transition={{ duration: 0.7, repeat: Infinity, delay: i * 0.18 }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

