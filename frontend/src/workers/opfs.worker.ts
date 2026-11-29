/**
 * Dedicated OPFS Web Worker
 * High-performance synchronous disk I/O using FileSystemSyncAccessHandle,
 * atomic staging, incremental SHA-256 hashing, and zero-copy Transferable memory.
 */

// -------------------------------------------------------------
// Incremental Streaming SHA-256 implementation
// -------------------------------------------------------------
class StreamingSHA256 {
  private h0 = 0x6a09e667;
  private h1 = 0xbb67ae85;
  private h2 = 0x3c6ef372;
  private h3 = 0xa54ff53a;
  private h4 = 0x510e527f;
  private h5 = 0x9b05688c;
  private h6 = 0x1f83d9ab;
  private h7 = 0x5be0cd19;

  private k = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  private buffer: Uint8Array = new Uint8Array(64);
  private bufferLength = 0;
  private totalBytes = 0;

  private rotr(n: number, x: number) {
    return (x >>> n) | (x << (32 - n));
  }

  private processBlock(block: Uint8Array) {
    const w = new Uint32Array(64);
    for (let i = 0; i < 16; i++) {
      w[i] = (block[i * 4] << 24) | (block[i * 4 + 1] << 16) | (block[i * 4 + 2] << 8) | block[i * 4 + 3];
    }
    for (let i = 16; i < 64; i++) {
      const s0 = this.rotr(7, w[i - 15]) ^ this.rotr(18, w[i - 15]) ^ (w[i - 15] >>> 3);
      const s1 = this.rotr(17, w[i - 2]) ^ this.rotr(19, w[i - 2]) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = this.h0, b = this.h1, c = this.h2, d = this.h3;
    let e = this.h4, f = this.h5, g = this.h6, h = this.h7;

    for (let i = 0; i < 64; i++) {
      const s1 = this.rotr(6, e) ^ this.rotr(11, e) ^ this.rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + ch + this.k[i] + w[i]) >>> 0;
      const s0 = this.rotr(2, a) ^ this.rotr(13, a) ^ this.rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    this.h0 = (this.h0 + a) >>> 0;
    this.h1 = (this.h1 + b) >>> 0;
    this.h2 = (this.h2 + c) >>> 0;
    this.h3 = (this.h3 + d) >>> 0;
    this.h4 = (this.h4 + e) >>> 0;
    this.h5 = (this.h5 + f) >>> 0;
    this.h6 = (this.h6 + g) >>> 0;
    this.h7 = (this.h7 + h) >>> 0;
  }

  public update(data: Uint8Array) {
    this.totalBytes += data.length;
    let offset = 0;
    while (offset < data.length) {
      const toCopy = Math.min(64 - this.bufferLength, data.length - offset);
      this.buffer.set(data.subarray(offset, offset + toCopy), this.bufferLength);
      this.bufferLength += toCopy;
      offset += toCopy;

      if (this.bufferLength === 64) {
        this.processBlock(this.buffer);
        this.bufferLength = 0;
      }
    }
  }

  public digest(): string {
    // Padding
    const totalBits = this.totalBytes * 8;
    this.buffer[this.bufferLength++] = 0x80;

    if (this.bufferLength > 56) {
      for (let i = this.bufferLength; i < 64; i++) this.buffer[i] = 0;
      this.processBlock(this.buffer);
      this.bufferLength = 0;
    }

    for (let i = this.bufferLength; i < 56; i++) this.buffer[i] = 0;

    // Append length (64-bit big endian)
    const highBits = Math.floor(totalBits / 0x100000000);
    const lowBits = totalBits >>> 0;

    this.buffer[56] = (highBits >>> 24) & 0xff;
    this.buffer[57] = (highBits >>> 16) & 0xff;
    this.buffer[58] = (highBits >>> 8) & 0xff;
    this.buffer[59] = highBits & 0xff;
    this.buffer[60] = (lowBits >>> 24) & 0xff;
    this.buffer[61] = (lowBits >>> 16) & 0xff;
    this.buffer[62] = (lowBits >>> 8) & 0xff;
    this.buffer[63] = lowBits & 0xff;

    this.processBlock(this.buffer);

    const hex = [this.h0, this.h1, this.h2, this.h3, this.h4, this.h5, this.h6, this.h7]
      .map(v => v.toString(16).padStart(8, '0'))
      .join('');
    return hex;
  }
}

// -------------------------------------------------------------
// OPFS Directory Helper
// -------------------------------------------------------------
async function getOPFSDir(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  return await root.getDirectoryHandle('nexus_files', { create: true });
}

// -------------------------------------------------------------
// Worker Message Dispatcher
// -------------------------------------------------------------
self.addEventListener('message', async (e: MessageEvent) => {
  const { id, type, payload } = e.data || {};
  if (!id) return;

  try {
    const dir = await getOPFSDir();

    switch (type) {
      case 'WRITE_STREAM': {
        const { fileId, file } = payload as { fileId: string; file: Blob | File };
        const tempName = `temp_${fileId}_${Date.now()}`;
        const tempHandle = await dir.getFileHandle(tempName, { create: true });
        
        let accessHandle: any = null;
        const hasher = new StreamingSHA256();
        const chunkSize = 4 * 1024 * 1024; // 4MB chunks
        const totalSize = file.size;
        let written = 0;

        try {
          accessHandle = await (tempHandle as any).createSyncAccessHandle();
          
          while (written < totalSize) {
            const chunkSlice = file.slice(written, Math.min(written + chunkSize, totalSize));
            const arrayBuffer = await chunkSlice.arrayBuffer();
            const uint8 = new Uint8Array(arrayBuffer);

            hasher.update(uint8);
            accessHandle.write(uint8, { at: written });
            written += uint8.length;

            const progress = totalSize > 0 ? Math.round((written / totalSize) * 100) : 100;
            self.postMessage({ id, type: 'PROGRESS', payload: { progress, written, totalSize } });
          }

          accessHandle.flush();
          accessHandle.close();
          accessHandle = null;

          // Atomic Swap: remove target file if exists, then copy temp file
          try {
            await dir.removeEntry(fileId);
          } catch {}

          // Read temp file and write to final destination handle
          const finalHandle = await dir.getFileHandle(fileId, { create: true });
          const finalWritable = await (finalHandle as any).createWritable();
          const savedFile = await tempHandle.getFile();
          await savedFile.stream().pipeTo(finalWritable);

          // Clean up temp file
          try {
            await dir.removeEntry(tempName);
          } catch {}

          const hash = hasher.digest();
          self.postMessage({ id, type: 'SUCCESS', payload: { hash, size: totalSize } });
        } catch (err: any) {
          if (accessHandle) {
            try { accessHandle.close(); } catch {}
          }
          try { await dir.removeEntry(tempName); } catch {}
          throw err;
        }
        break;
      }

      case 'READ_RANGE': {
        const { fileId, start, length } = payload as { fileId: string; start: number; length: number };
        const fileHandle = await dir.getFileHandle(fileId, { create: false });
        let accessHandle: any = null;

        try {
          accessHandle = await (fileHandle as any).createSyncAccessHandle();
          const buffer = new Uint8Array(length);
          const bytesRead = accessHandle.read(buffer, { at: start });
          accessHandle.close();
          accessHandle = null;

          const sliceBuffer = buffer.buffer.slice(0, bytesRead);
          // Zero-copy transfer of ArrayBuffer
          (self as any).postMessage({ id, type: 'SUCCESS', payload: { buffer: sliceBuffer, bytesRead } }, [sliceBuffer]);
        } catch (err: any) {
          if (accessHandle) {
            try { accessHandle.close(); } catch {}
          }
          throw err;
        }
        break;
      }

      case 'GET_INFO': {
        const { fileId } = payload as { fileId: string };
        const fileHandle = await dir.getFileHandle(fileId, { create: false });
        const file = await fileHandle.getFile();
        self.postMessage({ id, type: 'SUCCESS', payload: { size: file.size, lastModified: file.lastModified, name: file.name } });
        break;
      }

      case 'DELETE': {
        const { fileId } = payload as { fileId: string };
        await dir.removeEntry(fileId);
        self.postMessage({ id, type: 'SUCCESS', payload: { success: true } });
        break;
      }

      case 'DRIVE_DOWNLOAD': {
        const { driveFileId, destFileId, accessToken, expectedSize } = payload as {
          driveFileId: string;
          destFileId: string;
          accessToken: string;
          expectedSize?: number;
        };

        let res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?alt=media`, {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        });

        if (res.status === 403) {
          // Google Docs, Sheets, and Slides require /export endpoint
          res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}/export?mimeType=application/pdf`, {
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          });
        }

        if (!res.ok) {
          const isAuth = res.status === 401;
          throw new Error(`Google Drive download failed (HTTP ${res.status}): ${res.statusText}${isAuth ? ' [AUTH_EXPIRED]' : ''}`);
        }

        if (!res.body) {
          throw new Error('Google Drive response body is empty');
        }

        const totalSize = expectedSize || Number(res.headers.get('Content-Length') || '0');
        const tempName = `temp_${destFileId}_${Date.now()}`;
        const tempHandle = await dir.getFileHandle(tempName, { create: true });

        let accessHandle: any = null;
        const hasher = new StreamingSHA256();
        let written = 0;

        try {
          accessHandle = await (tempHandle as any).createSyncAccessHandle();
          const reader = res.body.getReader();

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            if (value && value.length > 0) {
              hasher.update(value);
              accessHandle.write(value, { at: written });
              written += value.length;

              const progress = totalSize > 0 ? Math.min(100, Math.round((written / totalSize) * 100)) : 50;
              self.postMessage({ id, type: 'PROGRESS', payload: { progress, written, totalSize: totalSize || written } });
            }
          }

          accessHandle.flush();
          accessHandle.close();
          accessHandle = null;

          // Atomic Swap
          try { await dir.removeEntry(destFileId); } catch {}
          const finalHandle = await dir.getFileHandle(destFileId, { create: true });
          const finalWritable = await (finalHandle as any).createWritable();
          const savedFile = await tempHandle.getFile();
          await savedFile.stream().pipeTo(finalWritable);

          try { await dir.removeEntry(tempName); } catch {}

          const hash = hasher.digest();
          self.postMessage({ id, type: 'SUCCESS', payload: { fileId: destFileId, size: written, hash } });
        } catch (err: any) {
          if (accessHandle) {
            try { accessHandle.close(); } catch {}
          }
          try { await dir.removeEntry(tempName); } catch {}
          throw err;
        }
        break;
      }

      case 'DRIVE_UPLOAD': {
        const { localFileId, fileName, mimeType = 'application/octet-stream', accessToken, driveFolderId } = payload as {
          localFileId: string;
          fileName: string;
          mimeType?: string;
          accessToken: string;
          driveFolderId?: string;
        };

        const fileHandle = await dir.getFileHandle(localFileId, { create: false });
        const file = await fileHandle.getFile();
        const totalSize = file.size;

        // 1. Initialize Google Drive Resumable Upload Session
        const initMetadata: any = {
          name: fileName || file.name || localFileId,
          mimeType: mimeType,
        };
        if (driveFolderId) {
          initMetadata.parents = [driveFolderId];
        }

        const initRes = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json; charset=UTF-8',
            'X-Upload-Content-Type': mimeType,
            'X-Upload-Content-Length': String(totalSize),
          },
          body: JSON.stringify(initMetadata),
        });

        if (!initRes.ok) {
          const isAuth = initRes.status === 401;
          throw new Error(`Failed to initialize Google Drive upload (HTTP ${initRes.status})${isAuth ? ' [AUTH_EXPIRED]' : ''}`);
        }

        const uploadUri = initRes.headers.get('Location');
        if (!uploadUri) {
          throw new Error('Google Drive did not return resumable upload session Location');
        }

        // 2. Resumable Chunk Loop (5MB chunks = multiple of 256KB)
        const CHUNK_SIZE = 5 * 1024 * 1024;
        let offset = 0;
        let driveResult: any = null;

        while (offset < totalSize) {
          const chunkEnd = Math.min(offset + CHUNK_SIZE, totalSize);
          const chunkLength = chunkEnd - offset;

          let accessHandle: any = null;
          const chunkBuffer = new Uint8Array(chunkLength);

          try {
            accessHandle = await (fileHandle as any).createSyncAccessHandle();
            accessHandle.read(chunkBuffer, { at: offset });
            accessHandle.close();
            accessHandle = null;
          } catch (readErr) {
            if (accessHandle) {
              try { accessHandle.close(); } catch {}
            }
            throw readErr;
          }

          let uploadRes: Response | null = null;
          let retryCount = 0;

          while (retryCount < 3) {
            try {
              uploadRes = await fetch(uploadUri, {
                method: 'PUT',
                headers: {
                  'Content-Length': String(chunkLength),
                  'Content-Range': `bytes ${offset}-${chunkEnd - 1}/${totalSize}`,
                },
                body: chunkBuffer,
              });

              if (uploadRes.status === 308) {
                const range = uploadRes.headers.get('Range');
                if (range) {
                  const m = range.match(/bytes=0-(\d+)/);
                  if (m) {
                    offset = Number(m[1]) + 1;
                  } else {
                    offset = chunkEnd;
                  }
                } else {
                  offset = chunkEnd;
                }
                break;
              } else if (uploadRes.status === 200 || uploadRes.status === 201) {
                offset = totalSize;
                driveResult = await uploadRes.json();
                break;
              } else if (uploadRes.status === 401) {
                throw new Error('Google Drive upload token expired [AUTH_EXPIRED]');
              } else {
                throw new Error(`Upload chunk error (HTTP ${uploadRes.status})`);
              }
            } catch (netErr: any) {
              retryCount++;
              if (netErr?.message?.includes('[AUTH_EXPIRED]')) throw netErr;
              if (retryCount >= 3) {
                try {
                  const queryRes = await fetch(uploadUri, {
                    method: 'PUT',
                    headers: { 'Content-Range': `bytes */${totalSize}` },
                  });
                  if (queryRes.status === 308) {
                    const qRange = queryRes.headers.get('Range');
                    if (qRange) {
                      const qm = qRange.match(/bytes=0-(\d+)/);
                      if (qm) offset = Number(qm[1]) + 1;
                    }
                  }
                } catch {}
                throw netErr;
              }
              await new Promise((r) => setTimeout(r, 1000 * retryCount));
            }
          }

          const progress = totalSize > 0 ? Math.min(100, Math.round((offset / totalSize) * 100)) : 100;
          self.postMessage({ id, type: 'PROGRESS', payload: { progress, written: offset, totalSize } });
        }

        self.postMessage({
          id,
          type: 'SUCCESS',
          payload: {
            driveFileId: driveResult?.id,
            name: driveResult?.name || fileName,
            webViewLink: driveResult?.webViewLink,
            size: totalSize,
          },
        });
        break;
      }

      default:
        self.postMessage({ id, type: 'ERROR', payload: { error: `Unknown worker operation: ${type}` } });
    }
  } catch (err: any) {
    const isQuota =
      err?.name === 'QuotaExceededError' ||
      err?.code === 22 ||
      (typeof err?.message === 'string' && err.message.toLowerCase().includes('quota'));
    self.postMessage({
      id,
      type: 'ERROR',
      payload: {
        error: err?.message || 'OPFS Worker operation failed',
        name: isQuota ? 'QuotaExceededError' : err?.name,
        isQuota,
      },
    });
  }
});
