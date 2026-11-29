# Bloom sync worker

An optional sync and backup server for Bloom. It is a small Cloudflare Worker that stores your beans, brews, photos and settings in a Cloudflare D1 database. Bloom keeps working fully offline on the phone. The server only copies changes between your devices and keeps a backup.

## Cost and privacy

- Free. It runs on the Cloudflare free plan, and no credit card is needed. Everything is in D1 (no R2, no KV). A personal notebook will sit far below the free limits.
- Single user. The first device to connect claims the server and receives a random 32-byte sync key, shown once. Only a SHA-256 hash of the key is stored on the server.
- Your data lives in your own Cloudflare account. Nobody else has access, and nothing is sent to third parties. Cloudflare can technically read what is stored in any D1 database, as with any hosted service.
- Anyone who has the Worker URL and the sync key can read and write your data. Treat the key like a password.
- Only `https://robertwalterj.github.io` and local development origins (`localhost`, `127.0.0.1`) are allowed by CORS.

## How deploys work

Pushing to `main` with any change under `worker/` runs `.github/workflows/sync-worker.yml`. You can also run it by hand from the Actions tab (Deploy sync worker, Run workflow). It:

1. Checks that both secrets exist and fails with a clear message if not.
2. Installs dependencies with `npm ci`.
3. Finds the D1 database `bloom-sync`, or creates it, and writes its id into `wrangler.toml` on the runner only. The committed file keeps a placeholder id.
4. Applies the SQL migrations in `worker/migrations/` to the remote database.
5. Deploys the Worker and writes its URL and next steps to the run summary.

## One-time setup

1. Create a free Cloudflare account at cloudflare.com (no card needed).
2. In the Cloudflare dashboard, open Workers & Pages once. This creates your `workers.dev` subdomain, which the deploy needs.
3. Create an API token: My Profile, API Tokens, Create Token, use the "Edit Cloudflare Workers" template, then add one more permission: Account, D1, Edit. Copy the token.
4. Find your Account ID (the Workers & Pages overview page shows it on the right).
5. In the GitHub repository, go to Settings, Secrets and variables, Actions, and add two repository secrets: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
6. Run the workflow (Actions, Deploy sync worker, Run workflow).

## Finding the URL

Open the finished workflow run and read the summary at the bottom. It shows the address, which looks like `https://bloom-sync.<your-subdomain>.workers.dev`. It is also listed under Workers & Pages in Cloudflare. Visit `<url>/health`. You should see `{"ok":true,"claimed":false,...}`.

Then, in Bloom, enter the URL and connect from your first device. That device claims the server and is shown the sync key once. Save it somewhere safe, and use it to link other devices.

## Resetting the claim

If you lose the key, you can claim the server again:

1. Cloudflare dashboard, Storage & Databases, D1, `bloom-sync`, Console.
2. Run: `DELETE FROM meta WHERE k = 'key_hash';`
3. Connect again from a device. Your data stays; only the key changes. Other devices must be given the new key.

To wipe all data, also run `DELETE FROM records; DELETE FROM photos; DELETE FROM meta;`.

## API summary

All routes return JSON errors as `{"error": "..."}`. Everything except `/health` and `/claim` needs `Authorization: Bearer <key>`.

- `GET /health`: `{ok, claimed, version}`
- `POST /claim`: `{key}` once, then 409
- `POST /sync`: `{since, changes}` returns `{seq, changes, more, nextSince}`. Last write wins by `updatedAt`. Deletes are tombstones.
- `PUT /photos/:id` (raw JPEG or PNG, up to 1.9 MB, optional `X-Bean-Id`), `GET /photos/:id`, `DELETE /photos/:id`
- `GET /export`: full JSON dump for your own backup

## Local development and tests

```
cd worker
npm ci
export WRANGLER_SEND_METRICS=false
npm test        # resets local state, starts wrangler dev on 8787, runs test/api.test.mjs
npm run dev     # run the worker locally (after: npm run migrate:local)
```
