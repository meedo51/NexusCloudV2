# NexusCloud Security Hardening (November 2026)

This document records the security fixes applied on 2026-11-29, the behaviour
changes they introduce, and the operator actions that code cannot do for you.

## 1. Upgrade checklist for operators

| Priority | Action |
|---|---|
| High | Make sure no administrator account uses a default or weak password, and enable 2FA for admins. The backend prints `SECURITY WARNING` at boot if an admin still uses the old seeded default. |
| High | Deploy the fixes (section 4). |
| High | If `WEBHOOK_SECRET` was ever committed, rotate it (`openssl rand -hex 32`), keep it in the untracked `.env.webhook`, and update the GitHub webhook settings. |
| High | If a reverse proxy in front of NexusCloud adds `Cache-Control: public` / `expires` to `/uploads/`, remove that. Uploads are private, and the backend sends `Cache-Control: private`. |
| Medium | Use a strong random database password (procedure in section 3). |

---

## 2. What changed

### Authentication
* **2FA bypass fixed.** After a correct password on a 2FA account, `/api/auth/login`
  returns `{ require2FA, tempToken }`. `tempToken` is now a 5-minute `type: "2fa_pending"`
  token that every protected route rejects. A full token is issued only after a valid TOTP or backup code.
* **Token types are enforced.** Access tokens carry `type: "access"`. Refresh, media and
  2FA-pending tokens are rejected as bearer tokens. Tokens issued before this change
  (no `type` claim) keep working until they expire, which takes at most 15 minutes.
* **Token transports.** `Authorization: Bearer` works on all methods. `?token=` is accepted
  **only on GET/HEAD** (needed for `<img>`, EventSource and WebSockets). A new httpOnly, SameSite=Lax
  `nexuscloud_media` cookie also authenticates GET/HEAD only, so `<img src>` and
  `<a href download>` work without a token in the URL.
* **No more silent cookie planting.** A bearer request no longer mints a 30-day refresh cookie.
* `/2fa/setup` refuses to replace an active authenticator (disable first).
* CSRF comparison is constant-time.
* In production the server **refuses to start** if `JWT_SECRET` is missing, a placeholder, or shorter than 32 characters.

### Authorization
* **Collaborative editing WebSocket** (`/api/documents-ws`): requires a valid access token
  (or media cookie) **and** document ownership. Both are checked before the upgrade completes.
* **Transcode WebSocket**: unauthenticated upgrades are rejected, and the user id comes from the token.
* **`/uploads/*`** is no longer a public static directory. Only the owner, or a member of a
  workspace containing the file or one of its parent folders, can read it. Path traversal is blocked,
  internal directories (`temp`, `thumbnails`) are never served, and responses are
  `Cache-Control: private` with a sandboxing CSP.
* **`GET /api/activities?admin=true`** used to return every user's activity log (including
  share tokens) to any user. It now requires a real admin (checked in the database).
* **Ownership checks added:** annotations (read/create/reply/delete), kanban columns/cards/boards,
  AI conversation delete, document versions/restore, playlist delete and items, vault delete,
  automation rule delete, workspace invite roles.
* The admin router re-checks `isAdmin` in the database on every request, so demotion takes effect immediately.
* **`POST /api/admin/seed-admin`** is disabled unless `ADMIN_SEED_TOKEN` (32+ chars) is set.
  It needs that token in `X-Admin-Seed-Token`, only works while no admin exists, and requires a
  12+ character password. There is no default password any more.

### Brute force / abuse
* Rate limits on login (10 failures per 15 min per IP+username), registration, refresh, passkey login,
  password change, and 2FA verify/disable/regenerate.
* WebDAV Basic auth: lockout after 10 failures per IP+username (50 per IP) for 15 min, async
  bcrypt, and a 60 s success cache that is invalidated on password, app-password, 2FA and admin changes.
* Share links: wrong-password limit per IP+share. Share passwords are read **only** from the
  `X-Share-Password` header (URI-encoded), never from the URL.
* `trust proxy` now trusts only loopback and private hops, so clients cannot spoof their IP for rate limits.
* Access logs redact `token`, `password` and similar query parameters.
* Minimum password length is 8 (was 6). Share tokens are no longer written to activity logs.

### Zip extraction (`POST /api/files/:id/extract`)
* Destination folder must belong to the caller.
* The whole archive is validated before anything is written: entry count, safe paths, compression
  ratio, disabled file types, and declared size against quota.
* Each entry is decompressed with a hard output cap, so forged size headers cannot exhaust memory.
* Folder hierarchy is preserved, and everything is rolled back on failure.
* Public share uploads now enforce the owner's storage quota.

### Deployment / repository hygiene
* `docker-compose.yml`: `JWT_SECRET` / `DB_PASSWORD` are required (`:?`, no `changeme` fallback),
  backend and frontend ports are bound to `127.0.0.1`, and the healthcheck uses the configured DB user.
* `.github/workflows/deploy.yml` was a compose file, not a workflow. It moved to
  `deploy/docker-compose.autodeploy.yml` with the Postgres port removed and the webhook bound to loopback.
* Webhook handlers refuse to start without a 32+ character `WEBHOOK_SECRET`, and signature comparison is length-safe.
* `.env.webhook` is untracked (template: `.env.webhook.example`). `.gitignore` now covers env files,
  SQL dumps and backups. Dumps and env files are `chmod 600`.
* `frontend/nginx.conf` had stray lines that made it invalid (the next frontend build would have
  failed). Fixed, and both nginx configs now pass `nginx -t`.
* Logout clears the service-worker caches that hold private files and API responses.

---

## 3. Rotating the database password

```bash
NEW=$(openssl rand -base64 24 | tr -d '/+=')
docker exec -it nexuscloud-postgres psql -U nexuscloud -d nexuscloud -c "ALTER USER nexuscloud PASSWORD '$NEW';"
sed -i "s|^DB_PASSWORD=.*|DB_PASSWORD=$NEW|" .env
# DATABASE_URL in .env also embeds the password: update it too.
docker compose up -d backend   # recreate the backend with the new password
```

## 4. Deploying

```bash
cd /path/to/NexusCloudV2
docker compose build backend frontend
docker compose up -d backend frontend
docker logs nexuscloud-backend | grep -i "security warning"
```

Users stay signed in: the SPA refreshes its session on load, which also sets the new media cookie.
Old service-worker bundles may need one reload (the PWA update prompt handles this).

## 5. Verification

* `cd backend && npm test`: 110 tests, including `src/test/security-hardening.test.ts`.
* The fixes were also exercised end to end (55 checks) against a real PostgreSQL database in an
  isolated container.

## 6. Follow-up hardening (2026-11-29, second pass)

* **Revocable sessions.** Every login creates a server-side session (`auth_sessions`). Refresh tokens
  rotate on every use, and replaying an already-used refresh token revokes the whole session
  (with a 30 s grace window for concurrent tabs). Logout, password changes, enabling/disabling 2FA
  and admin password resets/deletions revoke sessions, which immediately kills the refresh and
  media cookies; access tokens bound to a revoked session stop working within 30 s.
  Users can see and sign out devices under Profile -> Security -> Devices & sessions.
* **Admin 2FA is mandatory** (`ADMIN_REQUIRE_MFA`, default `true`; the check fails closed).
* **User content is sandboxed everywhere.** Every file response (downloads, previews, shares,
  WebDAV, `/raw`, `/uploads`) carries a sandboxing `Content-Security-Policy` (PDFs excepted),
  so uploaded HTML/SVG cannot run scripts as the app origin.
* **No more webhook with the Docker socket.** Deploys are pull-based (systemd timer on the host,
  gated on green CI, with backup and automatic rollback). See `deploy/README.md`.
* AI chat now checks conversation ownership before posting.

## 7. Remaining recommendations

* Host level: keep non-NexusCloud services (e.g. a host PostgreSQL) firewalled, and keep the
  firewalld allow-list to the ports you actually need.
* The access token is kept in `localStorage` for the offline-first PWA; a strict Content
  Security Policy for the SPA itself would further limit the impact of any future XSS bug.
