/**
 * Files for notes (images, screen recordings, PDFs), kept in R2.
 *
 *   PUT    /v1/files?name=photo.png  raw bytes -> { id, name, type, size, url }
 *   GET    /v1/files                 this workspace's files, newest first, and its quota
 *   DELETE /v1/files/:id             remove one of this workspace's files
 *   GET    /f/:id/:name              the file itself, no token
 *
 * A file's address is its random id (128 bits), so a note can show it in an
 * <img> without a token: whoever has the note has the link, the same as a
 * Notion file link. Only images, video, audio and PDF are shown in the
 * browser; anything else downloads. Every answer is sandboxed so an uploaded
 * page can never run as this server.
 *
 * Only a workspace that exists (has been written to) can upload, within its
 * quota: QUOTA_DEFAULT for the SYNC_TOKEN workspace, QUOTA_MADE for the
 * workspaces of tokens a browser made.
 */

import { json, methodNotAllowed } from './http';
import { read } from './store';

/** The largest single file. Workers take request bodies up to 100 MB. */
export const MAX_FILE = 95 * 1024 * 1024;
export const QUOTA_DEFAULT = 5 * 1024 * 1024 * 1024;
export const QUOTA_MADE = 500 * 1024 * 1024;

const ID = /^[A-Za-z0-9_-]{22}$/;

/** Types the browser may show in place; the rest are sent as downloads. */
const INLINE = /^(image\/(png|jpe?g|gif|webp|avif|bmp|x-icon)|video\/(mp4|webm|quicktime|ogg)|audio\/(mpeg|mp4|ogg|wav|webm|aac)|application\/pdf)$/;

const BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  svg: 'image/svg+xml',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  pdf: 'application/pdf',
  zip: 'application/zip',
  txt: 'text/plain',
  csv: 'text/csv',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

export interface FileRow {
  id: string;
  workspace: string;
  name: string;
  type: string;
  size: number;
  created_at: number;
}

/** The R2 key of a file. */
const keyOf = (id: string) => `f/${id}`;

/** A file name safe for a URL and a header: no paths, no control characters, at most 120 characters. */
export function cleanName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const out = base
    .replace(/[\u0000-\u001f\u007f"<>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!out || out === '.' || out === '..') return 'file';
  if (out.length <= 120) return out;
  const dot = out.lastIndexOf('.');
  const ext = dot > 0 && out.length - dot <= 10 ? out.slice(dot) : '';
  return out.slice(0, 120 - ext.length) + ext;
}

/** The type to store: from the name's extension when the client sent none or a generic one. */
export function typeFor(name: string, sent: string | null): string {
  const given = ((sent ?? '').split(';')[0] ?? '').trim().toLowerCase();
  if (given && given !== 'application/octet-stream' && /^[a-z]+\/[a-z0-9.+-]+$/.test(given)) return given;
  const ext = name.toLowerCase().split('.').pop() ?? '';
  return BY_EXT[ext] ?? 'application/octet-stream';
}

function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function publicUrl(origin: string, row: Pick<FileRow, 'id' | 'name'>): string {
  return `${origin}/f/${row.id}/${encodeURIComponent(row.name)}`;
}

const quotaOf = (ws: string) => (ws === 'default' ? QUOTA_DEFAULT : QUOTA_MADE);

async function used(db: D1Database, ws: string): Promise<number> {
  const row = await db.prepare('SELECT COALESCE(SUM(size), 0) AS total FROM files WHERE workspace = ?').bind(ws).first<{ total: number }>();
  return row?.total ?? 0;
}

/** /v1/files and /v1/files/:id, for a workspace's own token. */
export async function serveFiles(request: Request, env: Env, url: URL, ws: string, headers: Headers): Promise<Response> {
  if (url.pathname === '/v1/files') {
    if (request.method === 'PUT' || request.method === 'POST') return await upload(request, env, url, ws, headers);
    if (request.method === 'GET') {
      const { results } = await env.DB.prepare('SELECT id, name, type, size, created_at FROM files WHERE workspace = ? ORDER BY created_at DESC LIMIT 1000')
        .bind(ws)
        .all<FileRow>();
      return json(
        { files: results.map((r) => ({ ...r, url: publicUrl(url.origin, r) })), used: await used(env.DB, ws), quota: quotaOf(ws) },
        200,
        headers,
      );
    }
    return methodNotAllowed('GET, PUT, POST, OPTIONS', headers);
  }
  const one = /^\/v1\/files\/([A-Za-z0-9_-]+)$/.exec(url.pathname);
  if (one?.[1]) {
    if (request.method !== 'DELETE') return methodNotAllowed('DELETE, OPTIONS', headers);
    const row = await env.DB.prepare('SELECT id FROM files WHERE id = ? AND workspace = ?').bind(one[1], ws).first<{ id: string }>();
    if (!row) return json({ error: 'no such file' }, 404, headers);
    await env.FILES.delete(keyOf(row.id));
    await env.DB.prepare('DELETE FROM files WHERE id = ?').bind(row.id).run();
    return json({ deleted: row.id }, 200, headers);
  }
  return json({ error: 'not found' }, 404, headers);
}

async function upload(request: Request, env: Env, url: URL, ws: string, headers: Headers): Promise<Response> {
  // Only a workspace that exists: a made token that never synced cannot store files.
  if (!(await read(env.DB, ws))) return json({ error: 'sync this workspace once before adding files' }, 403, headers);

  const declared = Number(request.headers.get('Content-Length') ?? 'NaN');
  if (!Number.isFinite(declared)) return json({ error: 'Content-Length is required' }, 411, headers);
  if (declared > MAX_FILE) return json({ error: 'file too large', limit: MAX_FILE }, 413, headers);
  if (declared <= 0 || !request.body) return json({ error: 'the file is empty' }, 400, headers);

  const quota = quotaOf(ws);
  if ((await used(env.DB, ws)) + declared > quota) return json({ error: 'this workspace is out of file space', quota }, 507, headers);

  const name = cleanName(url.searchParams.get('name') ?? 'file');
  const type = typeFor(name, request.headers.get('Content-Type'));
  const id = newId();
  // Streams straight into R2; R2 checks the length matches what was declared.
  const body = request.body.pipeThrough(new FixedLengthStream(declared));
  const obj = await env.FILES.put(keyOf(id), body, { httpMetadata: { contentType: type }, customMetadata: { workspace: ws, name } });
  const size = obj?.size ?? declared;
  const row: FileRow = { id, workspace: ws, name, type, size, created_at: Date.now() };
  await env.DB.prepare('INSERT INTO files (id, workspace, name, type, size, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(row.id, row.workspace, row.name, row.type, row.size, row.created_at)
    .run();
  return json({ id, name, type, size, url: publicUrl(url.origin, row) }, 201, headers);
}

/** GET /f/:id/:name: the file, to anyone with its address. */
export async function serveFile(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return methodNotAllowed('GET, HEAD');
  const id = /^\/f\/([^/]+)(?:\/.*)?$/.exec(url.pathname)?.[1] ?? '';
  if (!ID.test(id)) return new Response('not found', { status: 404 });
  const range = request.headers.get('Range');
  const obj = await env.FILES.get(keyOf(id), range ? { range: request.headers } : {});
  if (!obj) return new Response('not found', { status: 404 });

  const type = obj.httpMetadata?.contentType ?? 'application/octet-stream';
  const name = obj.customMetadata?.name ?? 'file';
  const out = new Headers({
    'Content-Type': type,
    'Cache-Control': 'public, max-age=31536000, immutable',
    ETag: obj.httpEtag,
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Referrer-Policy': 'no-referrer',
    'Content-Disposition': `${INLINE.test(type) ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`,
  });
  const body = 'body' in obj ? (obj as R2ObjectBody).body : null;
  if (range && obj.range && 'offset' in obj.range) {
    const offset = obj.range.offset ?? 0;
    const length = obj.range.length ?? obj.size - offset;
    out.set('Content-Range', `bytes ${offset}-${offset + length - 1}/${obj.size}`);
    out.set('Content-Length', String(length));
    return new Response(request.method === 'HEAD' ? null : body, { status: 206, headers: out });
  }
  out.set('Content-Length', String(obj.size));
  return new Response(request.method === 'HEAD' ? null : body, { status: 200, headers: out });
}
