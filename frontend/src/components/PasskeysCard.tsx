import { useEffect, useState } from 'react';
import { FiKey, FiPlus, FiTrash2, FiEdit2, FiCheck, FiX, FiCloud } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { Button, IconButton, useConfirm } from './ui';
import {
  listPasskeys, registerPasskey, removePasskey, renamePasskey, getWebAuthnConfig,
  passkeysSupported, isPasskeyCancel, passkeyErrorMessage, Passkey,
} from '../services/webauthn';

const fmt = (d?: string | null) => (d ? new Date(d).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '');

/** Settings card: add, rename and remove passkeys (Face ID, Touch ID, Windows Hello, PIN). */
export default function PasskeysCard() {
  const confirm = useConfirm();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [items, setItems] = useState<Passkey[]>([]);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const supported = passkeysSupported();

  const reload = () => listPasskeys().then(setItems).catch(() => {});
  useEffect(() => {
    getWebAuthnConfig().then(c => setEnabled(c.enabled)).catch(() => setEnabled(false));
    void reload();
  }, []);

  const add = async () => {
    setAdding(true);
    try {
      const r = await registerPasskey();
      toast.success(`Passkey added (${r.deviceName})`);
      await reload();
    } catch (err) {
      if (!isPasskeyCancel(err)) toast.error(passkeyErrorMessage(err, 'Could not add the passkey'));
    }
    setAdding(false);
  };

  const remove = async (pk: Passkey) => {
    const ok = await confirm({
      title: 'Remove this passkey?',
      message: `You will no longer be able to sign in with "${pk.name}". The passkey may still appear on the device until you delete it there too.`,
      confirmLabel: 'Remove',
      danger: true,
    });
    if (!ok) return;
    try { await removePasskey(pk.id); toast.success('Passkey removed'); await reload(); }
    catch (err) { toast.error(passkeyErrorMessage(err, 'Could not remove the passkey')); }
  };

  const saveName = async () => {
    if (!editing) return;
    try { await renamePasskey(editing.id, editing.name); setEditing(null); await reload(); }
    catch (err) { toast.error(passkeyErrorMessage(err, 'Could not rename the passkey')); }
  };

  return (
    <section className="glass rounded-2xl p-6" aria-labelledby="passkeys-title">
      <h3 id="passkeys-title" className="text-lg font-semibold mb-1 flex items-center gap-2"><FiKey size={16} aria-hidden /> Passkeys</h3>
      <p className="text-sm text-fg-subtle mb-5">
        Sign in with Face ID, Touch ID, Windows Hello or your device PIN instead of a password. Passkeys can't be phished or reused on other sites.
      </p>

      {!supported ? (
        <p className="text-sm text-fg-subtle">This browser does not support passkeys.</p>
      ) : enabled === false ? (
        <p className="text-sm text-fg-subtle">Passkeys are not set up on the server.</p>
      ) : (
        <>
          <Button variant="primary" size="sm" icon={<FiPlus size={14} />} loading={adding} disabled={enabled === null} onClick={add}>
            Add a passkey
          </Button>

          {items.length > 0 ? (
            <ul className="mt-5 space-y-2" aria-label="Your passkeys">
              {items.map(pk => (
                <li key={pk.id} className="flex items-center gap-3 p-3 rounded-xl bg-white/5 border border-line">
                  <span className="w-9 h-9 rounded-lg bg-cyan/10 text-cyan flex items-center justify-center shrink-0"><FiKey size={16} aria-hidden /></span>
                  <div className="flex-1 min-w-0">
                    {editing?.id === pk.id ? (
                      <form className="flex items-center gap-1" onSubmit={e => { e.preventDefault(); void saveName(); }}>
                        <label htmlFor={`pk-name-${pk.id}`} className="sr-only">Passkey name</label>
                        <input
                          id={`pk-name-${pk.id}`}
                          autoFocus
                          maxLength={60}
                          value={editing.name}
                          onChange={e => setEditing({ ...editing, name: e.target.value })}
                          onKeyDown={e => { if (e.key === 'Escape') setEditing(null); }}
                          className="flex-1 min-w-0 h-8 px-2 rounded-lg bg-white/5 border border-line-strong text-sm text-fg outline-none focus:border-cyan/50"
                        />
                        <IconButton type="submit" size="sm" label="Save name" icon={<FiCheck size={14} />} />
                        <IconButton size="sm" label="Cancel" icon={<FiX size={14} />} onClick={() => setEditing(null)} />
                      </form>
                    ) : (
                      <p className="text-sm font-medium text-fg truncate flex items-center gap-2">
                        {pk.name}
                        {pk.synced && <span className="inline-flex items-center gap-1 text-[11px] font-normal text-fg-subtle" title="Synced across your devices (e.g. iCloud Keychain, Google Password Manager)"><FiCloud size={11} aria-hidden /> synced</span>}
                      </p>
                    )}
                    <p className="text-xs text-fg-subtle">
                      Added {fmt(pk.createdAt)} · {pk.lastUsedAt ? `last used ${fmt(pk.lastUsedAt)}` : 'not used yet'}
                    </p>
                  </div>
                  {editing?.id !== pk.id && (
                    <div className="flex items-center">
                      <IconButton size="sm" label={`Rename ${pk.name}`} icon={<FiEdit2 size={14} />} onClick={() => setEditing({ id: pk.id, name: pk.name })} />
                      <IconButton size="sm" label={`Remove ${pk.name}`} icon={<FiTrash2 size={14} />} className="hover:!text-coral" onClick={() => remove(pk)} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-xs text-fg-subtle">You have no passkeys yet. Add one on each device you use, or use a synced passkey from your phone.</p>
          )}
        </>
      )}
    </section>
  );
}
