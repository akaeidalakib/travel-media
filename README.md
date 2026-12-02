# travel-media-backend

Standalone media service for the travel platform. Owns all uploaded binary files
(images, documents, video): validation, image processing, storage, serving, and
signed private downloads. The main API (`../backend`) keeps authentication and
business metadata and mints short-lived upload tokens.

## How it fits together

```
browser ── POST /api/v1/media/upload-token ──▶ main backend (auth + permission)
        ◀── HMAC upload token ─────────────────
        ── POST /v1/upload (multipart) ────────▶ media-backend (multer → sharp → disk)
        ◀── { key, url, receipt } ─────────────
        ── POST /api/v1/... { key, receipt } ──▶ main backend (verifies receipt, saves reference)
```

- No database here. Trust comes from a shared `MEDIA_SIGNING_SECRET`.
- Upload tokens and receipts are `base64url(json).hex(hmac)`; private download
  URLs are `?exp=...&sig=...` signed the same way.
- Public images are served as `/media/<uuid>.webp`; the API stores relative
  `/media/...` paths, so only the frontend's media base URL differs.
- Private files are served only through `GET /v1/files/*` with a valid signature.

## Endpoints

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | none | status + disk usage |
| GET | `/media/:filename` | none | public immutable file (Range supported) |
| POST | `/v1/upload` | upload token | multipart `file`; kind/visibility from token |
| GET | `/v1/files/*` | signed `exp` + `sig` | private file |
| DELETE | `/v1/files/*` | upload token | delete an uploaded file |
| GET | `/v1/admin/files` | service secret | list public files |
| DELETE | `/v1/admin/files/*` | service secret | hard delete (cleanup) |
| GET | `/v1/admin/usage` | service secret | bytes used |

## Local development

```bash
cp .env.example .env
# generate a secret
openssl rand -hex 32            # put it in MEDIA_SIGNING_SECRET
npm install
npm run dev                     # http://localhost:4100
npm run typecheck
npm test
```

The main backend must use the **same** `MEDIA_SIGNING_SECRET`.

## Migrating existing images from the main backend

Uploaded files live in `backend/uploads/media/` today. Copy them into
`<media-backend>/uploads/media/` **keeping filenames identical**, so every stored
`/media/<filename>` URL keeps working once the frontend points at this service.

Same VPS (Contabo):

```bash
mkdir -p /var/www/travel/media-backend/uploads/media
rsync -a --info=progress2 \
  /var/www/travel/backend/uploads/media/ \
  /var/www/travel/media-backend/uploads/media/

# verify: counts and a few checksums should match
find /var/www/travel/backend/uploads/media -type f | wc -l
find /var/www/travel/media-backend/uploads/media -type f | wc -l
```

Separate media VPS:

```bash
rsync -a --info=progress2 backend/uploads/media/ user@media-host:/var/www/travel/media-backend/uploads/media/
```

Then:
1. Set `NEXT_PUBLIC_MEDIA_URL=https://media.travelagencybangladesh.com` and redeploy the frontend.
2. Keep the main backend's `/media` static route as a fallback for a week or two.
3. After verification, back up and remove the old `backend/uploads/media/`.

Private documents (agency files, payment proofs, ownership evidence) are stored
here too: the main backend validates them and forwards the bytes server-to-server.
Run the main backend's `npm run migrate:media-docs -- --apply` to move existing
private files into this service.

## Production (Contabo VPS)

```bash
cd /var/www/travel/media-backend
npm ci
npm run build

# One shared secret with the main backend. MEDIA_SERVICE_SECRET may be left
# blank (it then falls back to MEDIA_SIGNING_SECRET on both sides).
sudo cp .env.example /etc/travel-media.env
sudo nano /etc/travel-media.env
sudo chmod 600 /etc/travel-media.env

sudo cp deploy/travel-media.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now travel-media
sudo systemctl status travel-media

sudo cp deploy/nginx.conf /etc/nginx/sites-available/travel-media.conf
sudo ln -s /etc/nginx/sites-available/travel-media.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d media.travelagencybangladesh.com
```

- Run behind nginx at `media.travelagencybangladesh.com` on `127.0.0.1:4100`.
- Uploads live in `<media-backend>/uploads` (created automatically; not env-configurable). Deploy the service where that folder can be backed up, or symlink it to a dedicated volume.
- nginx: `client_max_body_size 250m;`, `proxy_request_buffering off;`, long
  `proxy_read_timeout` for video.
- Keep the port bound to loopback; expose only 80/443.
- Back up `<media-backend>/uploads` nightly (restic/rsync) and test a restore.
- `GET /health` reports `usedBytes`; uploads are refused past `MEDIA_DISK_LIMIT_BYTES`.
