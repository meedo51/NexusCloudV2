import Queue, { Job } from 'bull';
import ffmpeg from 'fluent-ffmpeg';
import fs from 'fs';
import path from 'path';
import * as storage from './storage';
import { prepare } from '../database';
import { transcodeEvents } from './transcode-events';

export interface VideoTranscodeJobData {
  fileId: string;
  userId: string;
  inputPath: string;
  originalName: string;
}

const REDIS_URL = process.env.REDIS_URL || 'redis://redis:6379';
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads');
const THUMB_DIR = process.env.THUMBNAIL_DIR || path.join(UPLOAD_DIR, 'thumbnails');
if (!fs.existsSync(THUMB_DIR)) {
  try {
    fs.mkdirSync(THUMB_DIR, { recursive: true });
  } catch {}
}

export let videoTranscodeQueue: Queue.Queue<VideoTranscodeJobData> | null = null;
let isRedisAvailable = false;

// Concurrency: 2 simultaneous jobs to prevent CPU core exhaustion (preserving PostgreSQL pool stability)
const QUEUE_CONCURRENCY = 2;

try {
  videoTranscodeQueue = new Queue<VideoTranscodeJobData>('videoTranscodeQueue', REDIS_URL, {
    defaultJobOptions: {
      attempts: 2,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
      removeOnComplete: true,
      removeOnFail: false,
    },
    settings: {
      maxStalledCount: 2,
    },
  });

  videoTranscodeQueue.on('ready', () => {
    isRedisAvailable = true;
    console.log('[VideoTranscodeQueue] Bull Redis connection established (Concurrency: 2)');
  });

  videoTranscodeQueue.on('error', (err: any) => {
    isRedisAvailable = false;
  });

  // Attach processor with concurrency limit of 2
  videoTranscodeQueue.process(QUEUE_CONCURRENCY, async (job: Job<VideoTranscodeJobData>) => {
    return processVideoTranscodeJob(job.data, job);
  });
} catch (err) {
  console.warn('[VideoTranscodeQueue] Failed to initialize Bull queue, fallback enabled:', err);
}

/**
 * Helper to probe video duration in seconds using ffprobe
 */
function probeVideoDuration(filePath: string): Promise<number> {
  return new Promise((resolve) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err || !metadata || !metadata.format || !metadata.format.duration) {
        resolve(0);
      } else {
        resolve(Number(metadata.format.duration) || 0);
      }
    });
  });
}

/**
 * Capture video poster frame at the 15% timestamp mark into `outPath`.
 */
async function extract15PercentThumbnail(inputPath: string, fileId: string, outPath: string): Promise<string | null> {
  const duration = await probeVideoDuration(inputPath);
  // Default to 15% of duration, or 1s fallback
  const seekSeconds = duration > 0 ? Math.max(0.1, duration * 0.15) : 1;

  return new Promise((resolve) => {
    ffmpeg(inputPath)
      .seekInput(seekSeconds)
      .frames(1)
      .outputOptions(['-q:v 2'])
      .output(outPath)
      .on('end', () => resolve(fs.existsSync(outPath) ? outPath : null))
      .on('error', (err) => {
        console.warn(`[VideoTranscoder] Thumbnail extraction error for ${fileId}:`, err.message);
        resolve(null);
      })
      .run();
  });
}

/**
 * The FFmpeg Web-Optimization Pipeline:
 * - H.264 video (libx264)
 * - AAC audio
 * - MP4 container with -movflags +faststart
 * - Controlled thread usage
 *
 * `inputPath` is a storage ref: a local path or an `s3://` object. Object
 * Storage inputs are downloaded to a temp file for ffmpeg and the results
 * (video + poster) are uploaded back to the same storage.
 */
export async function processVideoTranscodeJob(
  data: VideoTranscodeJobData,
  job?: Job<VideoTranscodeJobData>
): Promise<{ success: boolean; outputPath?: string; thumbnailPath?: string | null; error?: string }> {
  const { fileId, userId, inputPath, originalName } = data;

  if (!(await storage.exists(inputPath))) {
    console.error(`[VideoTranscoder] Input file not found: ${inputPath}`);
    await prepare('UPDATE files SET transcode_status = $?, updatedAt = NOW() WHERE id = $?').run('ready', fileId);
    return { success: false, error: 'Input file not found' };
  }

  // Set status to 'processing'
  await prepare('UPDATE files SET transcode_status = $?, updatedAt = NOW() WHERE id = $?').run('processing', fileId);
  transcodeEvents.broadcast({ fileId, userId, percent: 0, status: 'processing' });

  fs.mkdirSync(storage.TEMP_DIR, { recursive: true });
  const transcodedTemp = path.join(storage.TEMP_DIR, `${fileId}-transcoded.mp4`);
  const posterTemp = path.join(storage.TEMP_DIR, `${fileId}_poster.jpg`);

  try {
    const { finalRef, posterRef, size } = await storage.withLocalFile(inputPath, async (localInput) => {
      // 1. Extract 15% poster frame thumbnail
      const posterLocal = await extract15PercentThumbnail(localInput, fileId, posterTemp);

      // 2. Transcode to web-safe MP4 with faststart
      await new Promise<void>((resolve, reject) => {
        const command = ffmpeg(localInput)
          .videoCodec('libx264')
          .audioCodec('aac')
          .format('mp4')
          .outputOptions([
            '-movflags +faststart',
            '-pix_fmt yuv420p',
            '-preset medium',
            '-crf 23',
            '-threads 2', // Controlled CPU utilization
          ])
          .output(transcodedTemp);

        command.on('progress', (progress) => {
          const percent = Math.min(99, Math.max(1, Math.round(progress.percent || 0)));
          if (job) job.progress(percent).catch(() => {});
          transcodeEvents.broadcast({ fileId, userId, percent, status: 'processing' });
        });
        command.on('end', () => resolve());
        command.on('error', (err) => reject(err));
        command.run();
      });

      if (!fs.existsSync(transcodedTemp)) throw new Error('Transcoded output file was not created');
      const outSize = fs.statSync(transcodedTemp).size;

      // 3. Store results next to the input (Object Storage or local disk)
      // Results go to the bucket whenever Object Storage is active (also for staged inputs).
      const remote = storage.isS3Ref(inputPath) || storage.STORAGE_DRIVER === 's3';
      const videoRef = remote ? storage.newObjectRef(userId, '.mp4') : path.join(path.dirname(inputPath), `${fileId}.mp4`);
      await storage.put(videoRef, transcodedTemp, 'video/mp4');

      let thumbRef: string | null = null;
      if (posterLocal) {
        thumbRef = remote
          ? storage.newObjectRef(userId, '.jpg', 'thumbnails', `${fileId}_poster.jpg`)
          : path.join(THUMB_DIR, `${fileId}_poster.jpg`);
        await storage.put(thumbRef, posterLocal, 'image/jpeg');
      }
      return { finalRef: videoRef, posterRef: thumbRef, size: outSize };
    });

    const parsedOriginal = path.parse(originalName);
    const webOriginalName = `${parsedOriginal.name}.mp4`;

    await prepare(`
      UPDATE files
      SET path = $?, originalName = $?, mimeType = 'video/mp4', size = $?, transcode_status = 'ready', thumbnail_path = $?, updatedAt = NOW()
      WHERE id = $?
    `).run(finalRef, webOriginalName, size, posterRef, fileId);

    // Replace the original upload with the web-safe MP4
    if (finalRef !== inputPath) await storage.removeQuietly(inputPath);

    if (job) job.progress(100).catch(() => {});
    import('./push').then(async ({ sendPush }) => {
      const f = await prepare('SELECT folderId FROM files WHERE id = $?').get(fileId) as { folderId?: string | null } | undefined;
      await sendPush(userId, 'uploadComplete', {
        title: 'Your video is ready',
        body: `"${webOriginalName}" has been processed and can now be played on any device.`,
        url: f?.folderId ? `/folder/${f.folderId}` : '/',
        tag: `video-ready-${fileId}`,
      });
    }).catch(() => {});
    transcodeEvents.broadcast({
      fileId,
      userId,
      percent: 100,
      status: 'ready',
      thumbnailUrl: posterRef ? `/api/thumbnail/${fileId}` : undefined,
    });

    return { success: true, outputPath: finalRef, thumbnailPath: posterRef };
  } catch (err: any) {
    console.error(`[VideoTranscoder] Transcode failed for ${fileId}:`, err.message);

    // Update status to 'ready' so user can still access the original file
    await prepare('UPDATE files SET transcode_status = $?, updatedAt = NOW() WHERE id = $?').run('ready', fileId);
    transcodeEvents.broadcast({ fileId, userId, percent: 0, status: 'failed', error: err.message });
    return { success: false, error: err.message };
  } finally {
    for (const tmp of [transcodedTemp, posterTemp]) fs.unlink(tmp, () => {});
  }
}

/**
 * Queue a video file for transcoding
 */
export async function queueVideoTranscode(data: VideoTranscodeJobData): Promise<void> {
  // Set initial status to 'pending' in database
  await prepare('UPDATE files SET transcode_status = $?, updatedAt = NOW() WHERE id = $?').run('pending', data.fileId);

  transcodeEvents.broadcast({
    fileId: data.fileId,
    userId: data.userId,
    percent: 0,
    status: 'pending',
  });

  if (videoTranscodeQueue && isRedisAvailable) {
    try {
      await videoTranscodeQueue.add(data);
      return;
    } catch (err) {
      console.warn('[VideoTranscodeQueue] Failed to add job to Bull, running inline:', err);
    }
  }

  // Asynchronous in-process fallback if Bull/Redis is not running
  setImmediate(() => {
    processVideoTranscodeJob(data).catch((e) => {
      console.error('[VideoTranscodeQueue] In-process fallback transcode error:', e);
    });
  });
}

