import path from 'path';
import * as storage from './storage';

const MAX_EXTRACT_SOURCE_BYTES = 50 * 1024 * 1024;

/**
 * Extract searchable text. `ref` is a storage ref (local path or s3:// object);
 * the type is checked first so non-text files are never downloaded.
 */
export async function extractText(ref: string, mimeType: string, fileName: string): Promise<string | null> {
  if (!shouldExtract(mimeType, fileName)) return null;
  const st = await storage.stat(ref).catch(() => null);
  if (!st || st.size > MAX_EXTRACT_SOURCE_BYTES) return null;
  const buffer = await storage.readBuffer(ref, MAX_EXTRACT_SOURCE_BYTES);
  return extractTextFromBuffer(buffer, mimeType, fileName);
}

async function extractTextFromBuffer(buffer: Buffer, mimeType: string, fileName: string): Promise<string | null> {
  try {
    // TXT files
    if (mimeType.startsWith('text/') || fileName.endsWith('.txt') || fileName.endsWith('.md') || fileName.endsWith('.csv') || fileName.endsWith('.json') || fileName.endsWith('.xml') || fileName.endsWith('.yaml') || fileName.endsWith('.yml') || fileName.endsWith('.log')) {
      const content = buffer.toString('utf-8');
      return content.substring(0, 100000); // Limit to 100KB
    }

    // PDF files
    if (mimeType === 'application/pdf' || fileName.endsWith('.pdf')) {
      try {
        const pdfParse = require('pdf-parse');
        const data = await pdfParse(buffer);
        return data.text ? data.text.substring(0, 100000) : null;
      } catch {
        return null;
      }
    }

    // DOCX files
    if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || fileName.endsWith('.docx')) {
      try {
        const mammoth = require('mammoth');
        const result = await mammoth.extractRawText({ buffer });
        return result.value ? result.value.substring(0, 100000) : null;
      } catch {
        return null;
      }
    }

    // HTML files
    if (mimeType === 'text/html' || fileName.endsWith('.html') || fileName.endsWith('.htm')) {
      const content = buffer.toString('utf-8');
      // Strip HTML tags
      const text = content.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      return text.substring(0, 100000);
    }

    return null;
  } catch {
    return null;
  }
}

export function shouldExtract(mimeType: string, fileName: string): boolean {
  const extractableMimes = ['text/', 'application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
  const extractableExts = ['.txt', '.md', '.csv', '.json', '.xml', '.yaml', '.yml', '.log', '.pdf', '.docx', '.html', '.htm'];
  if (extractableMimes.some(m => mimeType.startsWith(m))) return true;
  const ext = path.extname(fileName).toLowerCase();
  return extractableExts.includes(ext);
}
