# File storage: local disk or Object Storage (S3 / Contabo)

NexusCloud can keep uploaded file content either on the local `uploads` volume
(default) or in any S3-compatible Object Storage, such as Contabo Object Storage,
AWS S3, Wasabi or MinIO.

With `STORAGE_DRIVER=s3`, **every new upload goes to the bucket**: browser
uploads, WebDAV, public upload links, shared-folder uploads, text files created
in the editor, saved zips, extracted archives, copies, version snapshots and video
transcodes with their poster frames.

## How it works

* Each file row stores a *storage ref*: `s3://<bucket>/<key>` for Object Storage,
  or an absolute path for local disk. Reads look at the ref, so local and S3 files
  can coexist during a migration.
* Object keys are `<prefix><userId>/<random-uuid>.<ext>`. Version snapshots go
  under `<userId>/versions/` and video posters under `<userId>/thumbnails/`.
  User-supplied names never become part of a key.
* The bucket stays **private**. Files are streamed through the backend, which
  enforces login, ownership, workspace membership, share passwords and expiry,
  and supports HTTP Range requests so video seeking works.
* Tools that need a real file (ffmpeg, adm-zip, PDF/DOCX text extraction)
  download the object to the `uploads/temp` directory and remove it afterwards.
  Keep the `uploads` volume mounted, because it is still used for these temp files.
* Image thumbnails (`uploads/thumbnails/*.webp`) are a local cache and can be regenerated.

## Configure (Contabo example)

1. In the Contabo Customer Control Panel, create a bucket (keep it private) and
   copy your **S3 credentials** (access key and secret key) and the **S3 URL** of your region.
   For the EU region the endpoint is `https://eu2.contabostorage.com`.
2. Add to `.env` (never commit it):

   ```dotenv
   STORAGE_DRIVER=s3
   S3_ENDPOINT=https://eu2.contabostorage.com
   S3_REGION=default
   S3_BUCKET=<your-bucket-name>
   S3_ACCESS_KEY_ID=<access key>
   S3_SECRET_ACCESS_KEY=<secret key>
   S3_FORCE_PATH_STYLE=true
   # optional: keep everything under a folder in the bucket
   S3_KEY_PREFIX=nexuscloud/
   ```

3. Rebuild and restart the backend:

   ```bash
   docker compose build backend frontend && docker compose up -d backend frontend
   docker logs nexuscloud-backend | grep -i storage
   # expected: Storage: Object Storage bucket "<name>" at https://... (reachable)
   ```

   If the log shows `STORAGE ERROR`, the message includes the S3 error code
   (`InvalidAccessKeyId`, `SignatureDoesNotMatch`, `NoSuchBucket`, ...). For region
   errors, try the region name shown in your provider's panel. In production the
   server refuses to start when `STORAGE_DRIVER=s3` is set without all S3 settings.

## Background uploads (write-back)

With `STORAGE_DRIVER=s3`, uploads are acknowledged as soon as they are on local disk
(`uploads/staging/`) and pushed to the bucket in the background (`S3_ASYNC_UPLOADS=true`,
the default). Files are readable the whole time. The offloader verifies each object's size,
re-queues files that changed while uploading (for example edits in the code editor), skips
videos that are still transcoding, switches the database reference, and then removes the
local copy. A sweep at startup and every 5 minutes resumes work after restarts.
Set `S3_ASYNC_UPLOADS=false` to upload synchronously before responding.

## Migrate existing files

The migration copies local files into the bucket and switches the database rows.
It is idempotent and resumable, and it never deletes anything unless asked to.

```bash
# 1. Preview (also detects files orphaned by the old rename bug)
docker exec nexuscloud-backend node dist/scripts/migrate-storage.js --dry-run --relink-missing

# 2. Migrate: upload, verify each object's size, then switch the DB rows
docker exec nexuscloud-backend node dist/scripts/migrate-storage.js --relink-missing

# 3. Check the app (open files, play a video, download a shared link), then
#    free the local disk: deletes local copies only when no row references
#    them AND an identical-size object exists in the bucket
docker exec nexuscloud-backend node dist/scripts/migrate-storage.js --delete-local
```

Options: `--concurrency N` (default 4) and `--limit N` (migrate the first N files only, useful for a trial run).

`--relink-missing` repairs rows whose file was renamed on disk by the old rename
handler while the database update failed. A row is relinked only when exactly
one unreferenced file in the same folder has the same size and extension.

## Rolling back

Rows that point at `s3://` keep working as long as the S3 settings stay in `.env`.
Setting `STORAGE_DRIVER=local` sends **new** uploads to local disk again, and
existing objects are still read from the bucket.

## Verification

* `npm test` runs the storage unit tests (local driver).
* The S3 integration tests run against a disposable S3-compatible server:

  ```bash
  S3_TEST_ENDPOINT=http://127.0.0.1:9199 S3_TEST_ACCESS_KEY_ID=... S3_TEST_SECRET_ACCESS_KEY=... \
    S3_TEST_BUCKET=nexuscloud-test npx vitest run src/test/storage.test.ts
  ```
