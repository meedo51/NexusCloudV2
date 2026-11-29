import { useEffect, useState } from 'react';
import { FiX, FiInfo } from 'react-icons/fi';
import { filesApi } from '../services/api';
import { FileItem } from '../types';
import FileIcon from './Icons/FileIcon';
import FolderIcon from './Icons/FolderIcon';
import { formatBytes } from './QuotaMeter';
import { IconButton } from './ui';

function fullDate(s?: string) {
  if (!s) return '—';
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function kindOf(file: FileItem): string {
  if (file.isFolder) return 'Folder';
  const ext = (file.originalName || file.name).split('.').pop();
  const m = file.mimeType || '';
  const family = m.startsWith('image/') ? 'Image' : m.startsWith('video/') ? 'Video' : m.startsWith('audio/') ? 'Audio'
    : m === 'application/pdf' ? 'PDF document' : m.startsWith('text/') ? 'Text' : 'File';
  return ext && ext !== (file.originalName || file.name) ? `${family} (.${ext.toLowerCase()})` : family;
}

/** Side panel with information about the item last clicked in the file browser. */
export default function DetailsPanel({ file, folderName, onClose }: { file: FileItem | null; folderName: string; onClose: () => void }) {
  const [itemCount, setItemCount] = useState<number | null>(null);

  useEffect(() => {
    setItemCount(null);
    if (!file?.isFolder || !navigator.onLine) return;
    let alive = true;
    filesApi.details(file.id).then((d: any) => { if (alive) setItemCount(Number(d?.itemCount) || 0); }).catch(() => {});
    return () => { alive = false; };
  }, [file?.id, file?.isFolder]);

  const isImage = file?.mimeType?.startsWith('image/') && file.path;

  return (
    <aside aria-label="Details" className="glass rounded-2xl p-4 sticky top-20 max-h-[calc(100vh-7rem)] overflow-y-auto">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-fg">Details</h2>
        <IconButton size="sm" label="Close details" icon={<FiX size={16} />} onClick={onClose} />
      </div>

      {!file ? (
        <div className="text-center py-10 px-2">
          <FiInfo className="mx-auto text-fg-subtle mb-3" size={28} aria-hidden />
          <p className="text-sm text-fg-muted">Click a file to see its details here.</p>
          <p className="text-xs text-fg-subtle mt-1">You are in <span className="text-fg-muted">{folderName}</span>.</p>
        </div>
      ) : (
        <>
          <div className="aspect-[4/3] rounded-xl bg-white/[0.03] flex items-center justify-center overflow-hidden mb-4">
            {isImage ? (
              <img src={`/api/thumbnail/${file.id}?size=small`} alt="" className="w-full h-full object-contain" />
            ) : file.isFolder ? (
              <FolderIcon size="xl" color="code" />
            ) : (
              <FileIcon filename={file.originalName || file.name} mime={file.mimeType} size="xl" />
            )}
          </div>
          <p className="font-medium text-fg break-words">{file.originalName || file.name}</p>
          <dl className="mt-4 space-y-3 text-sm">
            {[
              ['Type', kindOf(file)],
              file.isFolder ? ['Items', itemCount === null ? '…' : String(itemCount)] : ['Size', formatBytes(file.size)],
              ['Modified', fullDate(file.updatedAt || file.createdAt)],
              ['Created', fullDate(file.createdAt)],
              ['Location', folderName],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-fg-subtle">{k}</dt>
                <dd className="text-fg-muted break-words">{v}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </aside>
  );
}
