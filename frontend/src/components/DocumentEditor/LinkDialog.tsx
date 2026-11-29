import { FormEvent, useEffect, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { FiLink, FiTrash2 } from 'react-icons/fi';
import { Modal, Button } from '../ui';

const ALLOWED = ['http:', 'https:', 'mailto:'];

/** Turns what the user typed into a safe link, or returns an error message. */
export function normalizeLink(raw: string): { href?: string; error?: string } {
  const value = raw.trim();
  if (!value) return { error: 'Enter a web address.' };
  let candidate = value;
  if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(value)) candidate = `mailto:${value}`;
  else if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) candidate = `https://${value}`;
  try {
    const url = new URL(candidate);
    if (!ALLOWED.includes(url.protocol)) return { error: 'Only web (http/https) and email links are allowed.' };
    if (url.protocol !== 'mailto:' && !url.hostname.includes('.') && url.hostname !== 'localhost') {
      return { error: 'That does not look like a web address.' };
    }
    return { href: url.href };
  } catch {
    return { error: 'That does not look like a web address.' };
  }
}

interface LinkDialogProps {
  editor: Editor;
  open: boolean;
  onClose: () => void;
}

/** Add, edit or remove a link on the selected text (replaces window.prompt). */
export default function LinkDialog({ editor, open, onClose }: LinkDialogProps) {
  const existing: string = editor.getAttributes('link').href || '';
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) { setValue(existing); setError(''); }
  }, [open, existing]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { href, error: err } = normalizeLink(value);
    if (!href) { setError(err || 'Invalid link.'); return; }
    const chain = editor.chain().focus().extendMarkRange('link');
    if (editor.state.selection.empty && !existing) {
      // Nothing selected: insert the address itself as the link text.
      chain.insertContent({ type: 'text', text: value.trim(), marks: [{ type: 'link', attrs: { href } }] }).run();
    } else {
      chain.setLink({ href }).run();
    }
    onClose();
  };

  const remove = () => {
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={existing ? 'Edit link' : 'Add link'}
      description="Paste a web address or an email address."
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="link-dialog-url" className="sr-only">Link address</label>
          <div className="flex items-center gap-2 rounded-xl border border-line-strong bg-white/5 px-3 focus-within:border-cyan/60">
            <FiLink className="text-fg-subtle shrink-0" aria-hidden />
            <input
              id="link-dialog-url"
              data-autofocus
              type="text"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="example.com or name@example.com"
              value={value}
              onChange={e => { setValue(e.target.value); setError(''); }}
              aria-invalid={!!error}
              aria-describedby={error ? 'link-dialog-error' : undefined}
              className="h-11 w-full bg-transparent text-sm text-fg placeholder:text-fg-subtle outline-none"
            />
          </div>
          {error && <p id="link-dialog-error" role="alert" className="mt-2 text-xs text-coral">{error}</p>}
        </div>
        <div className="flex items-center gap-2">
          {existing && (
            <Button variant="ghost" icon={<FiTrash2 />} onClick={remove} className="text-coral">Remove link</Button>
          )}
          <div className="flex-1" />
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit">{existing ? 'Update' : 'Add link'}</Button>
        </div>
      </form>
    </Modal>
  );
}
