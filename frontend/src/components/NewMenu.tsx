import { useEffect, useRef, useState } from 'react';
import { FiPlus, FiFolderPlus, FiFilePlus, FiUpload, FiCloud, FiChevronDown } from 'react-icons/fi';
import { Button } from './ui';

interface NewMenuProps {
  onNewFolder: () => void;
  onNewFile: () => void;
  onUpload: () => void;
  onImportDrive: () => void;
}

/** "New" button with a small menu: one place to create or bring in content. */
export default function NewMenu({ onNewFolder, onNewFile, onUpload, onImportDrive }: NewMenuProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const pick = (fn: () => void) => { setOpen(false); fn(); };
  const items = [
    { label: 'New folder', hint: 'Ctrl+Shift+N', icon: FiFolderPlus, run: onNewFolder },
    { label: 'New file', hint: 'Ctrl+N', icon: FiFilePlus, run: onNewFile },
    { label: 'Upload files', hint: 'Ctrl+U', icon: FiUpload, run: onUpload },
    { label: 'Import from Google Drive', icon: FiCloud, run: onImportDrive },
  ];

  return (
    <div className="relative" ref={ref}>
      <Button variant="secondary" icon={<FiPlus size={16} />} onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open}>
        New <FiChevronDown size={14} aria-hidden />
      </Button>
      {open && (
        <div role="menu" className="absolute right-0 top-full mt-2 w-64 glass-strong rounded-xl border border-line-strong shadow-xl py-1.5 z-40">
          {items.map(it => (
            <button key={it.label} role="menuitem" onClick={() => pick(it.run)}
              className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-fg-muted hover:text-white hover:bg-white/5">
              <it.icon size={16} aria-hidden />
              <span className="flex-1 text-left">{it.label}</span>
              {it.hint && <kbd className="text-[11px] text-fg-subtle font-sans">{it.hint}</kbd>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
