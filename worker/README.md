# s2301-sync

The server behind `sync cloud`: one workspace document per user, in D1, so a
phone and a laptop share the same tasks, notes and spaces without either
owning the file.

Live at **https://s2301-sync.lucky-unit-af42.workers.dev**
(`worker/` in [salman2301.github.io](https://salman2301.github.io)).

## What it stores

One row in `workspace`: the JSON document the site already writes for
`backup` and `sync folder` (`salman2301-workspace.json`, format
`salman2301-workspace` v1). Nothing is rewritten: the server keeps the exact
document, so the site, the folder and a backup file stay interchangeable.

Every write is a **revision**. The last 30 are kept in `revisions`, so a bad
write can be read back.

## The API

All calls except `/health` need `Authorization: Bearer <token>`. Two kinds of token work:

- `SYNC_TOKEN`, the secret below: the workspace `default`.
- A token a browser made itself (`sync cloud` with no token): `s2301_` plus 43 base64url characters, 32 random bytes. Each one opens a workspace of its own, made on its first write and stored under the token's SHA-256, so the token itself is never stored. `MAX_WORKSPACES` (20 in `wrangler.jsonc`) caps how many of these the server holds; past it, a new one's first write gets `403`, and existing ones keep working.

| Method | Path | What it does |
| --- | --- | --- |
| `GET` | `/health` | `{ ok: true }`, no token |
| `GET` | `/v1/workspace` | `{ rev, updatedAt, device, doc }`; `404` when nothing is stored yet |
| `PUT` | `/v1/workspace` | `{ baseRev, doc, device }` → `{ rev, updatedAt }`; `409` with the current copy when `baseRev` is stale |
| `GET` | `/v1/revisions?limit=20` | revision list, newest first |
| `GET` | `/v1/revisions/:rev` | one older revision |

### Files in notes (R2)

Images, recordings and other files in notes live in the R2 bucket
`s2301-files` (binding `FILES`, see `src/files.ts`); the `files` table in D1
says which workspace owns each one.

| Method | Path | What it does |
| --- | --- | --- |
| `PUT` | `/v1/files?name=photo.png` | raw bytes (max 95 MB) → `{ id, name, type, size, url }` |
| `GET` | `/v1/files` | this workspace's files, bytes used and its quota |
| `DELETE` | `/v1/files/:id` | remove one of this workspace's files |
| `GET` | `/f/:id/:name` | the file, **no token**: the random 128-bit id is the key |

- Only a workspace that exists can upload: 5 GB for the `SYNC_TOKEN` workspace, 500 MB for a made token's.
- Images, video, audio and PDF open in the browser; everything else downloads. Every file is served sandboxed with `nosniff`.
- In the site, pasting or dropping a file into a note uploads it (needs `sync cloud`). `scripts/notion-import.mjs` uses the same route.

A write is compare-and-set: two devices cannot both land on the same
`baseRev`. The loser gets `409` **with the winner's document**, so the client
can show both copies and let the user pick — the same choice `sync folder`
already gives with `sync pull` / `sync push`. Nothing is merged.

Devices send a label (`Mac · Chrome`, `iPhone · Safari`, `mcp`) that shows up
in the revision list.

## Setup from scratch

```bash
cd worker
npm install
npx wrangler login                      # already done on this machine
npx wrangler d1 create s2301            # copy database_id into wrangler.jsonc
npx wrangler d1 migrations apply s2301 --remote
openssl rand -base64 32 > ~/.s2301-cloud-token
npx wrangler secret put SYNC_TOKEN < ~/.s2301-cloud-token
npx wrangler deploy
```

`ALLOWED_ORIGINS` in `wrangler.jsonc` lists the pages allowed to call it from
a browser: the live site, `vite dev` on 5173, and the port the browser tests
preview on (4317). Add another origin there if you run the site elsewhere.

## Development

```bash
cd worker
npm run db:local                        # apply migrations to the local D1
SYNC_TOKEN=dev npm run dev              # http://127.0.0.1:8787
npm test                                # API tests against wrangler dev
npm run check                           # wrangler types + tsc
```

`.dev.vars` holds the local token (gitignored). `npm test` starts its own
`wrangler dev` on a random port with a throwaway D1 in a temp folder, so it
never touches the deployed database.

## Connecting a device

In the site's terminal:

```text
sync cloud            makes a token if this browser has none, and syncs
sync share            a QR code: scan it with a phone to join
```

`sync share` encodes a link to the site with the token (and the server, when
it is not the default) in the `#` fragment. Opening it joins that workspace;
the site removes the fragment from the address bar right away.
`sync cloud <address> <token>` connects with a token you already have.

The first device to connect writes its own copy as revision 1. Every later
device is offered the server's copy: `sync pull` to use it, `sync push` to
replace it with that device's data.

The token is kept in `localStorage` under a `sync:` key, which backups and
`backup import` skip, so it never ends up inside a workspace file or a folder
someone else syncs.

## The MCP server

The same data, for an agent, without a local folder:

```bash
node mcp/server.mjs --cloud https://s2301-sync.lucky-unit-af42.workers.dev --token <token>
```

Each tool call reads the current revision, runs the site's own code on it,
and writes on top of that revision. If another device wrote in the meantime,
the call is retried on the fresh copy (up to three times) instead of
overwriting it.

## Claude connector

The Worker serves the same tools over MCP itself, at
**https://s2301-sync.lucky-unit-af42.workers.dev/mcp**, so Claude on the web,
the desktop app and a phone can use the workspace as a custom connector. No
computer has to be on.

To add it: in claude.ai, open **Plugins → Add → Add custom connector**, or use
**Add custom connector** in the phone app. Enter the URL above and any name,
keep the sign-in settings Claude detects (sign in now, register
automatically), and click **Add**. Claude then opens this server's sign-in
page. Enter the workspace's sync token there, or a one-time code:

```bash
curl -X POST https://s2301-sync.lucky-unit-af42.workers.dev/v1/signin-code \
  -H "Authorization: Bearer <token>"          # {"code":"ABCD-EFGH","expiresIn":600}
```

A code works once, for 10 minutes, and opens the same workspace as the token
that made it, so the token itself never has to be typed into a browser.

How it works:

- `src/mcp.ts` runs the site's own tool code, bundled by
  `scripts/build-tools.mjs` with the same stand-ins as `mcp/server.mjs`.
  Wrangler runs that build before `dev` and `deploy`; the output,
  `src/site-tools.js`, is gitignored.
- A Worker's clock is UTC, so the bundle gets a `Date` that reads local time in
  `TIME_ZONE` (`src/zoned-date.ts`, set in `wrangler.jsonc`). "Today" and
  "09:00" mean the user's day, not UTC's.
- `src/oauth.ts` is the sign-in: discovery documents under `/.well-known/`,
  client registration, a sign-in page and the token endpoint, with PKCE.
  Only Claude's callbacks (claude.ai, claude.com) and loopback addresses for
  Claude Code can receive a code. Access tokens last an hour and refresh
  tokens 180 days, and each token opens only its own workspace.
- Codes and tokens are stored only as SHA-256 hashes, in the `auth` table
  (`migrations/0002_auth.sql`). To sign Claude out everywhere:
  `npx wrangler d1 execute s2301 --remote --command "DELETE FROM auth"`.
- Claude Code can use it too, without the local server:
  `claude mcp add --transport http s2301 https://s2301-sync.lucky-unit-af42.workers.dev/mcp`.
  It signs in through the same page. A sync token sent as
  `Authorization: Bearer <token>` also works on `/mcp`.
- `undo_delete` is kept in the Worker's memory, so it works right after a
  delete but may find nothing later. The revision history still has the last
  30 versions.

`npm test` covers it: `test/mcp.test.mjs` runs the whole sign-in and the
tools against `wrangler dev`, and `test/zoned-date.test.mjs` checks the
time-zone `Date` on a UTC clock.

## Cost and limits

Workers free tier plus D1 free tier is plenty for one user: a few writes per
day, a document measured in kilobytes. The Worker refuses bodies over 8 MiB
and documents over 6 MiB before storing anything.

## Notes

- Anyone with the token can read and change the workspace. Keep it to your
  own devices; `sync off` removes it from a device.
- Revision history is pruned to the last 30 writes, so this is not a backup
  system: `backup` in the site is.
- The site is on GitHub Pages; this Worker is deployed separately. A push to
  `master` does not deploy the Worker, and `wrangler deploy` does not touch
  the site.
