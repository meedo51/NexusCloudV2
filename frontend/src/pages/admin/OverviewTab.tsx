import { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FiUsers, FiFile, FiHardDrive, FiActivity, FiFileText, FiSearch, FiPlus, FiEdit2, FiTrash2, FiX, FiChevronLeft, FiChevronRight, FiRefreshCw, FiServer, FiDatabase, FiCpu, FiClock, FiMonitor, FiCheckCircle, FiAlertCircle, FiSave, FiUserCheck, FiUserX, FiArrowUp, FiArrowDown, FiFolder, FiSliders } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { adminApi } from '../../services/api';
import { UserPublic, FileItem, SystemHealth, AdminSettings, ActivityLogEntry, AdminStats } from '../../types';
import { formatBytes, formatDate, formatDateTime, formatUptime, PIE_COLORS, Pagination, DeleteConfirmModal, containerVariants, itemVariants } from './shared';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line, AreaChart, Area, PieChart, Pie, Cell } from 'recharts';

export default function OverviewTab({ stats, statsLoading }: { stats: AdminStats | null; statsLoading: boolean }) {
  const statCards = stats ? [
    { label: 'Total Users', value: stats.totalUsers.toLocaleString(), icon: FiUsers, color: 'text-cyan' },
    { label: 'Total Files', value: (stats.totalFiles + stats.totalFolders).toLocaleString(), icon: FiFile, color: 'text-purple' },
    { label: 'Storage Used', value: formatBytes(stats.totalStorage), icon: FiHardDrive, color: 'text-pink' },
    { label: 'Active Now', value: stats.activeUsers24h.toLocaleString(), icon: FiActivity, color: 'text-green' },
    { label: 'Documents', value: stats.totalDocuments.toLocaleString(), icon: FiFileText, color: 'text-yellow' },
  ] : [];

  const sortedStorageByType = stats ? [...stats.storageByType].sort((a, b) => b.totalSize - a.totalSize) : [];
  const pieData = sortedStorageByType.slice(0, 5).map(s => ({
    name: s.mimeType.split('/')[1]?.toUpperCase() || s.mimeType,
    value: s.totalSize,
  }));
  const otherSize = sortedStorageByType.slice(5).reduce((sum, s) => sum + s.totalSize, 0);
  if (otherSize > 0) pieData.push({ name: 'Other', value: otherSize });

  return (
          <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="visible"
            key="overview"
            className="space-y-6"
          >
            {statsLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="glass-card rounded-2xl p-5 space-y-3">
                    <div className="h-4 rounded shimmer w-1/2" />
                    <div className="h-8 rounded shimmer w-3/4" />
                    <div className="h-3 rounded shimmer w-1/3" />
                  </div>
                ))}
              </div>
            ) : (
              <motion.div variants={containerVariants} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                {statCards.map((card, i) => (
                  <motion.div
                    key={card.label}
                    variants={itemVariants}
                    whileHover={{ y: -4, transition: { duration: 0.2 } }}
                    className="glass-card rounded-2xl p-5 hover:bg-white/[0.04] transition-colors"
                  >
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-sm text-fg-subtle">{card.label}</span>
                      <card.icon className={card.color} size={20} />
                    </div>
                    <div className="text-2xl font-bold text-white">{card.value}</div>
                  </motion.div>
                ))}
              </motion.div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <motion.div variants={itemVariants} className="glass-card rounded-2xl p-6">
                <h3 className="text-lg font-semibold text-white mb-4">Storage by Type</h3>
                {pieData.length === 0 ? (
                  <div className="h-64 flex items-center justify-center text-fg-subtle">No data</div>
                ) : (
                  <ResponsiveContainer width="100%" height={280}>
                    <PieChart>
                      <Pie
                        data={pieData}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={100}
                        paddingAngle={3}
                        dataKey="value"
                        label={({ name, percent }: { name?: string; percent?: number }) => `${name ?? ''} ${((percent ?? 0) * 100).toFixed(0)}%`}
                      >
                        {pieData.map((_, idx) => (
                          <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{ background: '#1a1f2e', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', color: '#fff' }}
                      formatter={(value: any) => formatBytes(Number(value))}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </motion.div>

              <motion.div variants={itemVariants} className="glass-card rounded-2xl p-6">
                <h3 className="text-lg font-semibold text-white mb-4">Top Users</h3>
                {!stats || stats.topUsers.length === 0 ? (
                  <div className="h-64 flex items-center justify-center text-fg-subtle">No data</div>
                ) : (
                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart data={stats.topUsers.map(u => ({ name: u.username, storage: u.usedStorageBytes }))}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                      <XAxis dataKey="name" tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 12 }} />
                      <YAxis tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 12 }} tickFormatter={(v: any) => formatBytes(Number(v))} />
                      <Tooltip
                        contentStyle={{ background: '#1a1f2e', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', color: '#fff' }}
                        formatter={(value: any) => formatBytes(Number(value))}
                      />
                      <Bar dataKey="storage" fill="#00E5FF" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </motion.div>
            </div>

            <motion.div variants={itemVariants} className="glass-card rounded-2xl p-6">
              <h3 className="text-lg font-semibold text-white mb-4">Storage Growth (30 days)</h3>
              {!stats || stats.storageGrowth.length === 0 ? (
                <div className="h-64 flex items-center justify-center text-fg-subtle">No data</div>
              ) : (
                <ResponsiveContainer width="100%" height={280}>
                  <AreaChart data={stats.storageGrowth}>
                    <defs>
                      <linearGradient id="colorStorage" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#00E5FF" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#00E5FF" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="date" tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 12 }} />
                    <YAxis tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 12 }} tickFormatter={(v: any) => formatBytes(Number(v))} />
                    <Tooltip
                      contentStyle={{ background: '#1a1f2e', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', color: '#fff' }}
                      formatter={(value: any) => formatBytes(Number(value))}
                    />
                    <Area type="monotone" dataKey="total" stroke="#00E5FF" fillOpacity={1} fill="url(#colorStorage)" />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </motion.div>
          </motion.div>
  );
}
