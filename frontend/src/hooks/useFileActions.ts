import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { FileItem } from '../types';
import * as offline from '../services/offlineOps';

export type FileTargetApp =
  | 'folder'
  | 'code-studio'
  | 'nexus-docs'
  | 'nexus-pdf'
  | 'media-studio'
  | 'unsupported-binary';

export interface UseFileActionsOptions {
  onFolderOpen?: (folder: FileItem) => void;
  onPreview?: (file: FileItem) => void;
  onRefresh?: () => void;
}

/**
 * Categorize a file by its extension or MIME type to determine the appropriate Nexus Studio app.
 */
export function getFileTargetApp(file: Pick<FileItem, 'name' | 'originalName' | 'mimeType' | 'isFolder'>): FileTargetApp {
  if (file.isFolder) return 'folder';

  const fileName = (file.originalName || file.name || '').toLowerCase();
  const mime = (file.mimeType || '').toLowerCase();

  // 1. PDF -> NexusPDF
  if (fileName.endsWith('.pdf') || mime === 'application/pdf') {
    return 'nexus-pdf';
  }

  // 2. Word & Rich Text -> NexusDocs (TipTap) (.docx, .rtf)
  if (
    fileName.endsWith('.docx') ||
    fileName.endsWith('.rtf') ||
    fileName.endsWith('.doc') ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mime === 'application/rtf' ||
    mime === 'application/msword'
  ) {
    return 'nexus-docs';
  }

  // 3. Code & Plain Text -> Code Studio (Monaco) (.txt, .md, .json, .ts, .py, .js, etc.)
  const codeExtensions = [
    '.txt', '.md', '.json', '.ts', '.py', '.js',
    '.jsx', '.tsx', '.mjs', '.cjs', '.mts', '.cts',
    '.html', '.htm', '.css', '.scss', '.less',
    '.rb', '.go', '.rs', '.java', '.cpp', '.c', '.cs', '.php',
    '.xml', '.yaml', '.yml', '.sql', '.sh', '.bash', '.zsh',
    '.env', '.gitignore', '.svg', '.toml', '.ini', '.cfg',
    '.vue', '.svelte', '.tf', '.graphql', '.gql'
  ];
  if (
    codeExtensions.some(ext => fileName.endsWith(ext)) ||
    mime.startsWith('text/') ||
    [
      'application/json',
      'application/xml',
      'application/javascript',
      'application/typescript',
      'application/x-yaml',
      'application/x-sh',
      'application/x-python',
    ].includes(mime)
  ) {
    return 'code-studio';
  }

  // 4. Audio, Video, Images -> Media Studio (.png, .jpg, .webp, .mp4, .mp3, etc.)
  const mediaExtensions = [
    '.png', '.jpg', '.jpeg', '.webp', '.mp4', '.mp3',
    '.gif', '.bmp', '.ico', '.tiff', '.avif',
    '.wav', '.ogg', '.m4a', '.flac', '.aac',
    '.webm', '.mkv', '.mov', '.avi', '.wmv', '.m4v'
  ];
  if (
    mediaExtensions.some(ext => fileName.endsWith(ext)) ||
    mime.startsWith('image/') ||
    mime.startsWith('video/') ||
    mime.startsWith('audio/')
  ) {
    return 'media-studio';
  }

  // 5. Unsupported binary formats (e.g., .zip, .apk, .tar.gz, unknown binaries)
  return 'unsupported-binary';
}

export function useFileActions(options: UseFileActionsOptions = {}) {
  const navigate = useNavigate();

  const handleDownload = useCallback(async (file: FileItem) => {
    try {
      const ok = await offline.downloadLocalFile(file.id, file.originalName || file.name, file.mimeType);
      if (!ok) {
        toast.error('File not cached locally for offline download');
      }
    } catch {
      toast.error('Download failed');
    }
  }, []);

  const handleDoubleClick = useCallback(
    async (file: FileItem, event?: React.MouseEvent | MouseEvent) => {
      if (event) {
        event.stopPropagation();
        event.preventDefault();
      }

      if (file.isFolder) {
        if (options.onFolderOpen) {
          options.onFolderOpen(file);
        } else {
          navigate(`/folder/${file.id}`);
        }
        return;
      }

      const target = getFileTargetApp(file);

      switch (target) {
        case 'code-studio':
          navigate(`/editor/${file.id}`);
          break;

        case 'nexus-docs':
          navigate(`/document-editor/${file.id}`);
          break;

        case 'nexus-pdf':
          navigate(`/pdf/${file.id}`);
          break;

        case 'media-studio': {
          const fileName = (file.originalName || file.name || '').toLowerCase();
          const mime = (file.mimeType || '').toLowerCase();
          let tab: 'audio' | 'video' | 'image' = 'image';
          if (
            mime.startsWith('audio/') ||
            ['.mp3', '.wav', '.ogg', '.m4a', '.flac', '.aac'].some(ext => fileName.endsWith(ext))
          ) {
            tab = 'audio';
          } else if (
            mime.startsWith('video/') ||
            ['.mp4', '.webm', '.mkv', '.mov', '.avi', '.wmv', '.m4v'].some(ext => fileName.endsWith(ext))
          ) {
            tab = 'video';
          }
          navigate(`/media?tab=${tab}&fileId=${file.id}`);
          break;
        }

        case 'unsupported-binary':
        default:
          // Fallback: prevent default routing, toast notification, and trigger native download
          toast('Preview not supported for this file type', { icon: 'ℹ️' });
          await handleDownload(file);
          break;
      }
    },
    [navigate, options, handleDownload]
  );

  const openFile = handleDoubleClick;

  const previewFile = useCallback(
    (file: FileItem) => {
      if (options.onPreview) {
        options.onPreview(file);
      }
    },
    [options]
  );

  return {
    handleDoubleClick,
    openFile,
    previewFile,
    handleDownload,
    getFileTargetApp,
  };
}

export default useFileActions;

