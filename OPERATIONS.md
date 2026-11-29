# Operations: backups, AI assistant, sessions

## Backups (Backups page)

**Database backups (admins, 2FA required)**: real `pg_dump` archives (custom format),
stored in the configured storage (the Object Storage bucket when `STORAGE_DRIVER=s3`).

* Automatic every `BACKUP_INTERVAL_HOURS` (default 24, `0` = off), keeping the newest
  `BACKUP_RETENTION` (default 14). "Back up now" runs one on demand.
* File contents are not in these dumps; they live in storage (keep the bucket's own
  protection/versioning in mind).
* Restore (stop the backend first):

  ```bash
  docker compose stop backend
  docker exec -i nexuscloud-postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d nexuscloud --clean --if-exists --no-owner' < nexuscloud-db-YYYY-MM-DD_HH-MM-SS.dump
  docker compose start backend
  ```

**Export my data (every user)**: a zip containing all of the user's files in their folder
structure, their NexusDocs documents (HTML) and `metadata.json`. It is saved into the
user's drive when quota allows; otherwise it can be downloaded from the Backups page for 7 days.

Placeholder "snapshots" created by older versions are shown as *placeholder* and can be deleted.

## AI assistant (drive chat + NexusDocs Copilot)

Uses any OpenAI-compatible chat-completions endpoint. The default is NVIDIA:

```dotenv
AI_BASE_URL=https://integrate.api.nvidia.com/v1
AI_MODEL=nvidia/nemotron-3.5-super-vl-120b-a12b
AI_API_KEY=<your NVIDIA API key>      # build.nvidia.com -> API key
AI_MAX_TOKENS=1024
AI_RATE_LIMIT=40                      # requests per user per 10 minutes
```

* Drive chat retrieves the most relevant indexed files (PostgreSQL full-text search) and
  sends excerpts to the model, which cites them as [1], [2]. Text is indexed automatically
  on upload (PDF, DOCX, text formats); "Re-index" in search covers older files.
* File contents are passed as untrusted data: the system prompt tells the model to ignore
  instructions inside documents.
* Without `AI_API_KEY` the AI features return "AI is not configured on this server".
* Data sent to the provider: the user's question, recent chat history and file excerpts.

## Sessions and admin 2FA

* Profile -> Security -> **Devices & sessions** lists signed-in devices; users can sign out
  one device or all others. Changing the password signs out every other device.
* Admin panel and database backups require 2FA (`ADMIN_REQUIRE_MFA=true`, the default).
