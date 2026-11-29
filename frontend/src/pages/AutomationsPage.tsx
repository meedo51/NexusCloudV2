import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FiZap, FiPlus, FiPlay, FiTrash2, FiEdit2, FiCheckCircle,
  FiClock, FiActivity, FiX, FiCheck, FiArrowRight, FiSliders
} from 'react-icons/fi';
import toast from 'react-hot-toast';
import { automationsApi } from '../services/api';
import { AutomationRule, AutomationLog } from '../types';

const TRIGGER_LABELS: Record<string, string> = {
  file_upload: 'File Uploaded',
  document_save: 'NexusDoc Saved',
  share_create: 'Share Link Created',
  file_delete: 'File Deleted',
};

const ACTION_LABELS: Record<string, string> = {
  ocr_extract: 'Run Tesseract OCR',
  webhook: 'Dispatch Webhook (HTTP POST)',
  push_notify: 'Send Web Push Notification',
  auto_tag: 'Auto-Tag File',
};

export default function AutomationsPage() {
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [logs, setLogs] = useState<AutomationLog[]>([]);
  const [loading, setLoading] = useState(true);

  // New Rule Modal
  const [showNewRule, setShowNewRule] = useState(false);
  const [ruleName, setRuleName] = useState('');
  const [ruleDesc, setRuleDesc] = useState('');
  const [triggerType, setTriggerType] = useState('file_upload');
  const [selectedAction, setSelectedAction] = useState('ocr_extract');
  const [webhookUrl, setWebhookUrl] = useState('');

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [rulesList, logsList] = await Promise.all([
        automationsApi.getRules().catch(() => []),
        automationsApi.getLogs().catch(() => []),
      ]);
      setRules(rulesList);
      setLogs(logsList);
    } catch {
      toast.error('Failed to load automations');
    }
    setLoading(false);
  };

  const handleCreateRule = async () => {
    if (!ruleName.trim()) return;
    try {
      const actions = [{ type: selectedAction, config: { webhookUrl: webhookUrl.trim() } }];
      const created = await automationsApi.createRule({
        name: ruleName.trim(),
        description: ruleDesc.trim(),
        triggerType,
        actions,
        enabled: true,
      });
      setRules(prev => [created, ...prev]);
      setShowNewRule(false);
      setRuleName('');
      setRuleDesc('');
      setWebhookUrl('');
      toast.success('Automation rule created');
    } catch {
      toast.error('Failed to create rule');
    }
  };

  const toggleRule = async (rule: AutomationRule) => {
    try {
      const updated = await automationsApi.updateRule(rule.id, { enabled: !rule.enabled });
      setRules(prev => prev.map(r => (r.id === rule.id ? updated : r)));
      toast.success(!rule.enabled ? 'Rule enabled' : 'Rule paused');
    } catch {
      toast.error('Failed to toggle rule');
    }
  };

  const testRule = async (id: string) => {
    try {
      const res = await automationsApi.testRule(id);
      setLogs(prev => [res.log, ...prev]);
      setRules(prev =>
        prev.map(r => (r.id === id ? { ...r, runCount: r.runCount + 1, lastRunAt: new Date().toISOString() } : r))
      );
      toast.success('Rule test executed successfully');
    } catch {
      toast.error('Failed to run test');
    }
  };

  const handleDeleteRule = async (id: string) => {
    try {
      await automationsApi.deleteRule(id);
      setRules(prev => prev.filter(r => r.id !== id));
      toast.success('Rule deleted');
    } catch {
      toast.error('Failed to delete rule');
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/5 pb-5">
        <div>
          <h1 className="text-3xl font-bold bg-gradient-to-r from-cyan via-blue-400 to-indigo-400 bg-clip-text text-transparent flex items-center gap-2">
            <FiZap /> NexusFlow Automations
          </h1>
          <p className="text-white/40 text-sm mt-1">Rule-based event triggers, OCR background pipelines, and webhook dispatches</p>
        </div>

        <button
          onClick={() => setShowNewRule(true)}
          className="px-3 py-2 rounded-xl bg-cyan/20 border border-cyan/30 text-cyan text-xs hover:bg-cyan/30 transition-colors flex items-center gap-1.5 font-medium"
        >
          <FiPlus size={14} /> New Automation Rule
        </button>
      </div>

      {/* Rules Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {rules.map(rule => (
          <div
            key={rule.id}
            className="glass-strong rounded-3xl p-5 border border-white/5 space-y-3 relative group"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className={`w-2.5 h-2.5 rounded-full ${rule.enabled ? 'bg-cyan animate-pulse' : 'bg-white/20'}`} />
                <h3 className="font-bold text-sm text-white">{rule.name}</h3>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => testRule(rule.id)}
                  className="px-2 py-1 rounded-lg glass hover:bg-emerald-500/20 text-emerald-400 text-xs flex items-center gap-1"
                  title="Run Test"
                >
                  <FiPlay size={12} /> Test
                </button>
                <button
                  onClick={() => toggleRule(rule)}
                  className={`text-xs px-2.5 py-1 rounded-xl transition-colors ${
                    rule.enabled ? 'bg-cyan/20 text-cyan border border-cyan/30' : 'glass text-white/40'
                  }`}
                >
                  {rule.enabled ? 'Active' : 'Paused'}
                </button>
                <button
                  onClick={() => handleDeleteRule(rule.id)}
                  className="p-1.5 rounded-lg text-red-400 hover:text-red-300 opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <FiTrash2 size={14} />
                </button>
              </div>
            </div>

            {rule.description && (
              <p className="text-xs text-white/50">{rule.description}</p>
            )}

            {/* Workflow Pipeline Display */}
            <div className="flex items-center gap-2 p-3 rounded-2xl bg-black/40 border border-white/5 text-xs font-mono">
              <span className="text-cyan px-2 py-0.5 rounded bg-cyan/10">
                ⚡ {TRIGGER_LABELS[rule.triggerType] || rule.triggerType}
              </span>
              <FiArrowRight className="text-white/30" />
              <span className="text-emerald-400 px-2 py-0.5 rounded bg-emerald-500/10">
                ▶ {(rule.actions?.[0]?.type && ACTION_LABELS[rule.actions[0].type]) || 'Process'}
              </span>
            </div>

            <div className="flex items-center justify-between text-[11px] text-white/30 font-mono pt-1">
              <span>Runs: {rule.runCount || 0}</span>
              <span>{rule.lastRunAt ? `Last run ${new Date(rule.lastRunAt).toLocaleTimeString()}` : 'Never executed'}</span>
            </div>
          </div>
        ))}
      </div>

      {rules.length === 0 && (
        <div className="text-center py-12 text-white/30 text-sm glass rounded-3xl">
          No automation rules created yet. Click "New Automation Rule" to automate OCR or webhook flows.
        </div>
      )}

      {/* Execution Logs Audit Trail */}
      <div className="glass-strong rounded-3xl p-6 border border-white/5 space-y-4">
        <h3 className="font-bold text-sm text-white flex items-center gap-2">
          <FiActivity className="text-cyan" /> Live Execution Logs
        </h3>

        <div className="overflow-x-auto rounded-2xl border border-white/5 bg-black/40">
          <table className="w-full text-left text-xs font-mono text-white/80">
            <thead className="bg-white/5 text-white/40 text-[10px]">
              <tr>
                <th className="p-3">Status</th>
                <th className="p-3">Rule Name</th>
                <th className="p-3">Trigger</th>
                <th className="p-3">Details</th>
                <th className="p-3">Executed At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {logs.map(log => (
                <tr key={log.id} className="hover:bg-white/5">
                  <td className="p-3">
                    <span className="text-emerald-400 flex items-center gap-1 font-bold">
                      <FiCheckCircle size={12} /> {log.status}
                    </span>
                  </td>
                  <td className="p-3 text-white font-medium">{log.ruleName || 'Automation Rule'}</td>
                  <td className="p-3 text-cyan">{log.triggerType || 'file_upload'}</td>
                  <td className="p-3 text-white/60 truncate max-w-xs">{JSON.stringify(log.details)}</td>
                  <td className="p-3 text-white/40">{new Date(log.executedAt).toLocaleString()}</td>
                </tr>
              ))}
              {logs.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-4 text-center text-white/30">
                    No execution logs yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* New Rule Modal */}
      {showNewRule && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="w-full max-w-md glass-strong rounded-3xl p-6 border border-cyan/30 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">Create Automation Rule</h3>
              <button onClick={() => setShowNewRule(false)} className="text-white/40 hover:text-white">
                <FiX size={18} />
              </button>
            </div>
            <div className="space-y-3">
              <input
                type="text"
                placeholder="Rule Name (e.g. Invoice OCR & Webhook)..."
                value={ruleName}
                onChange={e => setRuleName(e.target.value)}
                className="w-full p-3 rounded-2xl glass border border-white/10 text-sm text-white focus:outline-none focus:border-cyan"
              />
              <textarea
                placeholder="Description..."
                value={ruleDesc}
                onChange={e => setRuleDesc(e.target.value)}
                rows={2}
                className="w-full p-3 rounded-2xl glass border border-white/10 text-xs text-white focus:outline-none focus:border-cyan"
              />
              <div>
                <label className="text-[10px] text-white/40 uppercase">When this happens (Trigger):</label>
                <select
                  value={triggerType}
                  onChange={e => setTriggerType(e.target.value)}
                  className="w-full p-2.5 rounded-xl glass border border-white/10 text-xs text-white bg-transparent mt-1"
                >
                  <option value="file_upload" className="bg-slate-900">File Uploaded</option>
                  <option value="document_save" className="bg-slate-900">NexusDoc Saved</option>
                  <option value="share_create" className="bg-slate-900">Share Link Created</option>
                  <option value="file_delete" className="bg-slate-900">File Deleted</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] text-white/40 uppercase">Then do this (Action):</label>
                <select
                  value={selectedAction}
                  onChange={e => setSelectedAction(e.target.value)}
                  className="w-full p-2.5 rounded-xl glass border border-white/10 text-xs text-white bg-transparent mt-1"
                >
                  <option value="ocr_extract" className="bg-slate-900">Run Tesseract OCR & Index Text</option>
                  <option value="webhook" className="bg-slate-900">Dispatch Webhook (HTTP POST)</option>
                  <option value="push_notify" className="bg-slate-900">Send Web Push Notification</option>
                  <option value="auto_tag" className="bg-slate-900">Auto-Tag File</option>
                </select>
              </div>
              {selectedAction === 'webhook' && (
                <input
                  type="url"
                  placeholder="Webhook URL (https://discord.com/api/webhooks/...)"
                  value={webhookUrl}
                  onChange={e => setWebhookUrl(e.target.value)}
                  className="w-full p-3 rounded-2xl glass border border-white/10 text-xs font-mono text-cyan focus:outline-none focus:border-cyan"
                />
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowNewRule(false)}
                className="px-4 py-2 rounded-xl glass text-xs text-white/60 hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateRule}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan to-blue-500 text-black font-semibold text-xs shadow-md"
              >
                Save Rule
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
