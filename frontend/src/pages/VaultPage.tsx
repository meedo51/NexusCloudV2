import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FiLock, FiUnlock, FiKey, FiPlus, FiTrash2, FiEye, FiEyeOff,
  FiCopy, FiShield, FiFileText, FiX, FiCheck
} from 'react-icons/fi';
import toast from 'react-hot-toast';
import { vaultApi } from '../services/api';
import { EncryptedVault, VaultItem } from '../types';

// Web Crypto Helper for Zero-Knowledge Vault (PBKDF2 + AES-GCM-256)
async function deriveKey(passphrase: string, salt: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: enc.encode(salt),
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function computeVerifier(passphrase: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const data = enc.encode(passphrase + salt + 'nexus-vault-verifier');
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function encryptData(text: string, key: CryptoKey): Promise<{ cipherText: string; iv: string }> {
  const enc = new TextEncoder();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    enc.encode(text)
  );
  return {
    cipherText: btoa(String.fromCharCode(...new Uint8Array(encrypted))),
    iv: btoa(String.fromCharCode(...iv)),
  };
}

async function decryptData(cipherText: string, iv: string, key: CryptoKey): Promise<string> {
  const dec = new TextDecoder();
  const encryptedBytes = Uint8Array.from(atob(cipherText), c => c.charCodeAt(0));
  const ivBytes = Uint8Array.from(atob(iv), c => c.charCodeAt(0));
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: ivBytes },
    key,
    encryptedBytes
  );
  return dec.decode(decrypted);
}

export default function VaultPage() {
  const [vaults, setVaults] = useState<EncryptedVault[]>([]);
  const [activeVault, setActiveVault] = useState<EncryptedVault | null>(null);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [passphrase, setPassphrase] = useState('');
  const [cryptoKey, setCryptoKey] = useState<CryptoKey | null>(null);
  const [items, setItems] = useState<VaultItem[]>([]);
  const [decryptedMap, setDecryptedMap] = useState<Record<string, { name: string; data: string }>>({});
  const [visibleMap, setVisibleMap] = useState<Record<string, boolean>>({});

  // New Vault Modal
  const [showNewVault, setShowNewVault] = useState(false);
  const [newVaultName, setNewVaultName] = useState('');
  const [newVaultPass, setNewVaultPass] = useState('');

  // Add Item Modal
  const [showAddItem, setShowAddItem] = useState(false);
  const [newItemTitle, setNewItemTitle] = useState('');
  const [newItemContent, setNewItemContent] = useState('');

  useEffect(() => {
    loadVaults();
  }, []);

  const loadVaults = async () => {
    try {
      const list = await vaultApi.list();
      setVaults(list);
      if (list.length > 0) {
        setActiveVault(list[0]);
      }
    } catch {}
  };

  const handleCreateVault = async () => {
    if (!newVaultName.trim() || !newVaultPass.trim()) return;
    try {
      const salt = crypto.randomUUID();
      const verifier = await computeVerifier(newVaultPass, salt);
      const v = await vaultApi.create({
        name: newVaultName.trim(),
        salt,
        verifier,
      });
      setVaults(prev => [...prev, v]);
      setActiveVault(v);
      setShowNewVault(false);
      setNewVaultName('');
      setNewVaultPass('');
      toast.success('Zero-knowledge vault created');
    } catch {
      toast.error('Failed to create vault');
    }
  };

  const handleUnlock = async () => {
    if (!activeVault || !passphrase) return;
    try {
      const verifier = await computeVerifier(passphrase, activeVault.salt);
      await vaultApi.unlock(activeVault.id, verifier);
      const key = await deriveKey(passphrase, activeVault.salt);
      setCryptoKey(key);
      setIsUnlocked(true);
      toast.success('Vault unlocked (AES-GCM-256)');

      // Fetch items and decrypt them in browser
      const vaultItems = await vaultApi.getItems(activeVault.id);
      setItems(vaultItems);

      const dMap: Record<string, { name: string; data: string }> = {};
      for (const item of vaultItems) {
        try {
          const dName = await decryptData(item.encryptedName, item.iv, key);
          const dData = await decryptData(item.encryptedData, item.iv, key);
          dMap[item.id] = { name: dName, data: dData };
        } catch {}
      }
      setDecryptedMap(dMap);
    } catch {
      toast.error('Invalid master passphrase');
    }
  };

  const handleAddItem = async () => {
    if (!activeVault || !cryptoKey || !newItemTitle.trim() || !newItemContent.trim()) return;
    try {
      const encTitle = await encryptData(newItemTitle.trim(), cryptoKey);
      const encContent = await encryptData(newItemContent.trim(), cryptoKey);

      const item = await vaultApi.addItem(activeVault.id, {
        encryptedName: encTitle.cipherText,
        encryptedData: encContent.cipherText,
        iv: encTitle.iv,
        size: newItemContent.length,
      });

      setItems(prev => [item, ...prev]);
      setDecryptedMap(prev => ({
        ...prev,
        [item.id]: { name: newItemTitle.trim(), data: newItemContent.trim() },
      }));
      setNewItemTitle('');
      setNewItemContent('');
      setShowAddItem(false);
      toast.success('Secret added to encrypted vault');
    } catch {
      toast.error('Failed to encrypt & save item');
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    if (!activeVault) return;
    try {
      await vaultApi.deleteItem(activeVault.id, itemId);
      setItems(prev => prev.filter(i => i.id !== itemId));
      toast.success('Item deleted');
    } catch {
      toast.error('Failed to delete item');
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/5 pb-5">
        <div>
          <h1 className="text-3xl font-bold bg-gradient-to-r from-emerald-400 via-cyan-400 to-blue-500 bg-clip-text text-transparent flex items-center gap-2">
            <FiShield /> NexusVault
          </h1>
          <p className="text-white/40 text-sm mt-1">Zero-Knowledge client-side encrypted storage (AES-GCM-256 + PBKDF2)</p>
        </div>

        <button
          onClick={() => setShowNewVault(true)}
          className="px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-xs hover:bg-emerald-500/30 transition-colors flex items-center gap-1.5 font-medium"
        >
          <FiPlus size={14} /> New Vault
        </button>
      </div>

      {!isUnlocked ? (
        /* Vault Unlock Screen */
        <div className="max-w-md mx-auto my-12 glass-strong rounded-3xl p-8 border border-emerald-500/30 shadow-2xl space-y-6 text-center">
          <div className="w-20 h-20 mx-auto rounded-3xl bg-gradient-to-tr from-emerald-500/20 to-cyan-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shadow-lg shadow-emerald-500/10">
            <FiLock size={36} />
          </div>

          <div>
            <h2 className="text-xl font-bold text-white">
              {activeVault?.name || 'Encrypted Vault'}
            </h2>
            <p className="text-xs text-white/40 mt-1">
              Enter your master passphrase. Encryption and decryption occur strictly on your device.
            </p>
          </div>

          <div className="space-y-3">
            <input
              type="password"
              placeholder="Master Passphrase..."
              value={passphrase}
              onChange={e => setPassphrase(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleUnlock()}
              className="w-full p-3.5 rounded-2xl glass border border-white/10 text-sm text-white focus:outline-none focus:border-emerald-400 text-center font-mono"
            />
            <button
              onClick={handleUnlock}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-400 to-cyan-500 text-black font-bold text-sm shadow-lg shadow-emerald-500/20 hover:scale-[1.02] transition-all flex items-center justify-center gap-2"
            >
              <FiUnlock size={18} /> Unlock Vault
            </button>
          </div>
        </div>
      ) : (
        /* Unlocked Vault Contents */
        <div className="space-y-5">
          <div className="flex items-center justify-between glass rounded-2xl p-4 border border-emerald-500/30">
            <div className="flex items-center gap-3">
              <span className="w-3 h-3 rounded-full bg-emerald-400 animate-ping" />
              <div>
                <h3 className="font-bold text-sm text-white">{activeVault?.name}</h3>
                <span className="text-[11px] text-emerald-400 font-mono">Status: Decrypted & Active</span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowAddItem(true)}
                className="px-3 py-1.5 rounded-xl bg-cyan/20 border border-cyan/30 text-cyan text-xs font-semibold hover:bg-cyan/30 transition-colors flex items-center gap-1"
              >
                <FiPlus size={14} /> Add Secret
              </button>
              <button
                onClick={() => {
                  setIsUnlocked(false);
                  setPassphrase('');
                  setCryptoKey(null);
                  toast.success('Vault locked');
                }}
                className="px-3 py-1.5 rounded-xl glass text-xs text-white/50 hover:text-white"
              >
                Lock Vault
              </button>
            </div>
          </div>

          {/* Secrets Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.map(item => {
              const dec = decryptedMap[item.id];
              const isVisible = visibleMap[item.id];
              return (
                <div
                  key={item.id}
                  className="glass-card rounded-3xl p-5 border border-white/5 hover:border-emerald-500/30 space-y-3 relative group"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 min-w-0">
                      <FiKey className="text-emerald-400 shrink-0" size={16} />
                      <h4 className="font-bold text-sm text-white truncate">
                        {dec?.name || 'Encrypted Secret'}
                      </h4>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => setVisibleMap(prev => ({ ...prev, [item.id]: !prev[item.id] }))}
                        className="p-1.5 rounded-lg glass text-white/40 hover:text-white"
                        title={isVisible ? 'Hide' : 'Reveal'}
                      >
                        {isVisible ? <FiEyeOff size={14} /> : <FiEye size={14} />}
                      </button>
                      <button
                        onClick={() => {
                          if (dec?.data) {
                            navigator.clipboard.writeText(dec.data);
                            toast.success('Copied secret to clipboard');
                          }
                        }}
                        className="p-1.5 rounded-lg glass text-white/40 hover:text-cyan"
                        title="Copy"
                      >
                        <FiCopy size={14} />
                      </button>
                      <button
                        onClick={() => handleDeleteItem(item.id)}
                        className="p-1.5 rounded-lg text-red-400 hover:text-red-300"
                        title="Delete"
                      >
                        <FiTrash2 size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="p-3 rounded-2xl bg-black/50 border border-white/5 font-mono text-xs text-emerald-300 break-all select-all">
                    {isVisible ? dec?.data || 'Empty' : '••••••••••••••••••••••••'}
                  </div>

                  <div className="text-[10px] text-white/30 font-mono">
                    Added {new Date(item.createdAt).toLocaleDateString()}
                  </div>
                </div>
              );
            })}
          </div>

          {items.length === 0 && (
            <div className="text-center py-12 text-white/30 text-sm glass rounded-3xl">
              No secrets stored in this vault yet. Click "Add Secret" to protect notes or passwords.
            </div>
          )}
        </div>
      )}

      {/* Add Secret Modal */}
      {showAddItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="w-full max-w-md glass-strong rounded-3xl p-6 border border-emerald-500/30 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">Add Encrypted Secret</h3>
              <button onClick={() => setShowAddItem(false)} className="text-white/40 hover:text-white">
                <FiX size={18} />
              </button>
            </div>
            <div className="space-y-3">
              <input
                type="text"
                placeholder="Secret Title (e.g. AWS API Key, Bitcoin Seed)..."
                value={newItemTitle}
                onChange={e => setNewItemTitle(e.target.value)}
                className="w-full p-3 rounded-2xl glass border border-white/10 text-sm text-white focus:outline-none focus:border-emerald-400"
              />
              <textarea
                placeholder="Secret content / note to encrypt..."
                value={newItemContent}
                onChange={e => setNewItemContent(e.target.value)}
                rows={4}
                className="w-full p-3 rounded-2xl glass border border-white/10 text-sm font-mono text-emerald-300 focus:outline-none focus:border-emerald-400"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowAddItem(false)}
                className="px-4 py-2 rounded-xl glass text-xs text-white/60 hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={handleAddItem}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-500 text-black font-semibold text-xs shadow-md"
              >
                Encrypt & Save
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* New Vault Modal */}
      {showNewVault && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="w-full max-w-md glass-strong rounded-3xl p-6 border border-emerald-500/30 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">Create Encrypted Vault</h3>
              <button onClick={() => setShowNewVault(false)} className="text-white/40 hover:text-white">
                <FiX size={18} />
              </button>
            </div>
            <div className="space-y-3">
              <input
                type="text"
                placeholder="Vault Name (e.g. Personal Secrets)..."
                value={newVaultName}
                onChange={e => setNewVaultName(e.target.value)}
                className="w-full p-3 rounded-2xl glass border border-white/10 text-sm text-white focus:outline-none focus:border-emerald-400"
              />
              <input
                type="password"
                placeholder="Create Master Passphrase..."
                value={newVaultPass}
                onChange={e => setNewVaultPass(e.target.value)}
                className="w-full p-3 rounded-2xl glass border border-white/10 text-sm text-white focus:outline-none focus:border-emerald-400 font-mono"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowNewVault(false)}
                className="px-4 py-2 rounded-xl glass text-xs text-white/60 hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateVault}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-500 text-black font-semibold text-xs shadow-md"
              >
                Create Vault
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
