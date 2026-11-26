/**
 * Sign-in for Claude's custom connector: just enough OAuth 2.1 for Claude to
 * get a token for /mcp.
 *
 *   GET  /.well-known/oauth-protected-resource[/mcp]  where to sign in (RFC 9728)
 *   GET  /.well-known/oauth-authorization-server      the endpoints below (RFC 8414)
 *   POST /oauth/register    Claude registers itself (RFC 7591). The client id is
 *                           signed, so nothing is stored.
 *   GET  /oauth/authorize   a page asking for the sync token or a one-time code
 *   POST /oauth/authorize   checks it and sends the browser back to Claude
 *   POST /oauth/token       code (with PKCE) or refresh token -> access token
 *   POST /v1/signin-code    (with a sync token) a one-time code for that page,
 *                           so the token itself never has to be typed
 *
 * Only Claude's own callbacks (claude.ai, claude.com) and loopback addresses
 * (Claude Code) can receive a code. Codes and tokens are stored only as their
 * SHA-256, in the `auth` table, and a token opens one workspace: the one the
 * sync token or one-time code belonged to.
 */

import { esc, html, json } from './http';
import { sha256, workspaceForToken } from './tokens';

const CLAUDE_CALLBACKS = new Set(['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback']);
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

const ACCESS_TTL = 60 * 60 * 1000;
const REFRESH_TTL = 180 * 24 * 60 * 60 * 1000;
const CODE_TTL = 10 * 60 * 1000;
/** A refresh token still works this long after it was used, in case the answer got lost. */
const REFRESH_GRACE = 60 * 1000;

const ACCESS_PREFIX = 's2301.at.';
const REFRESH_PREFIX = 's2301.rt.';
const SCOPES = ['workspace', 'offline_access'];

/** One-time codes: 8 letters and digits that cannot be mixed up, shown as ABCD-EFGH. */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';

type Kind = 'signin' | 'code' | 'access' | 'refresh';

interface AuthRow {
  hash: string;
  kind: Kind;
  workspace: string;
  client_id: string;
  redirect_uri: string;
  challenge: string;
  scope: string;
  grant_id: string;
  expires_at: number;
}

/* ------------------------------------------------------------ discovery */

export function resourceOf(url: URL): string {
  return `${url.origin}/mcp`;
}

/** The 401 for /mcp, pointing Claude at the sign-in. */
export function unauthorized(url: URL, hadToken: boolean, headers?: HeadersInit): Response {
  const out = new Headers(headers);
  const meta = `${url.origin}/.well-known/oauth-protected-resource/mcp`;
  out.set('WWW-Authenticate', `Bearer ${hadToken ? 'error="invalid_token", ' : ''}resource_metadata="${meta}"`);
  return json({ error: 'unauthorized' }, 401, out);
}

/** The documents under /.well-known, or null for any other path there. */
export function wellKnown(url: URL): Response | null {
  const path = url.pathname;
  const origin = url.origin;
  const cache = { 'Cache-Control': 'public, max-age=300', 'Access-Control-Allow-Origin': '*' };
  if (path === '/.well-known/oauth-protected-resource' || path.startsWith('/.well-known/oauth-protected-resource/')) {
    return json(
      {
        resource: resourceOf(url),
        authorization_servers: [origin],
        bearer_methods_supported: ['header'],
        scopes_supported: SCOPES,
        resource_name: 'Workspace (tasks and notes)',
      },
      200,
      cache,
    );
  }
  if (path === '/.well-known/oauth-authorization-server' || path.startsWith('/.well-known/oauth-authorization-server/')) {
    return json(
      {
        issuer: origin,
        authorization_endpoint: `${origin}/oauth/authorize`,
        token_endpoint: `${origin}/oauth/token`,
        registration_endpoint: `${origin}/oauth/register`,
        response_types_supported: ['code'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        code_challenge_methods_supported: ['S256'],
        token_endpoint_auth_methods_supported: ['none'],
        scopes_supported: SCOPES,
      },
      200,
      cache,
    );
  }
  return null;
}

/* ------------------------------------------------------------- /oauth/* */

export async function oauth(request: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname;
  if (path === '/oauth/register') {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: openCors() });
    if (request.method !== 'POST') return json({ error: 'invalid_request', error_description: 'POST a client to register' }, 405, { Allow: 'POST' });
    return await register(request, env);
  }
  if (path === '/oauth/authorize') {
    if (request.method === 'GET') return await authorizePage(url.searchParams, env, url);
    if (request.method === 'POST') return await authorizeSubmit(request, env, url);
    return json({ error: 'invalid_request' }, 405, { Allow: 'GET, POST' });
  }
  if (path === '/oauth/token') {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: openCors() });
    if (request.method !== 'POST') return json({ error: 'invalid_request', error_description: 'POST to get a token' }, 405, { Allow: 'POST' });
    return await token(request, env);
  }
  return json({ error: 'not found' }, 404);
}

function openCors(): Headers {
  return new Headers({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  });
}

/* ------------------------------------------------------------- register */

interface Client {
  redirectUris: string[];
  name: string;
}

function allowedRedirect(uri: string): boolean {
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return false;
  }
  if (u.hash || u.username || u.password) return false;
  if (u.protocol === 'https:') return !u.search && CLAUDE_CALLBACKS.has(`${u.origin}${u.pathname}`);
  if (u.protocol === 'http:') return LOOPBACK.has(u.hostname);
  return false;
}

async function register(request: Request, env: Env): Promise<Response> {
  const cors = openCors();
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ error: 'invalid_client_metadata', error_description: 'send the client as a JSON object' }, 400, cors);
  }
  const uris = body.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || uris.length > 10 || !uris.every((u) => typeof u === 'string')) {
    return json({ error: 'invalid_redirect_uri', error_description: 'redirect_uris must list one to ten addresses' }, 400, cors);
  }
  const bad = (uris as string[]).find((u) => !allowedRedirect(u));
  if (bad) {
    return json({ error: 'invalid_redirect_uri', error_description: `this server only signs in Claude, so ${bad} cannot receive a code` }, 400, cors);
  }
  const name = typeof body.client_name === 'string' ? body.client_name.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 60) : '';
  const client: Client = { redirectUris: uris as string[], name };
  const id = await signClient(client, env);
  if (!id) return json({ error: 'server_error', error_description: 'this server has no SYNC_TOKEN to sign clients with' }, 500, cors);
  return json(
    {
      client_id: id,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: name || undefined,
      redirect_uris: client.redirectUris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    },
    201,
    cors,
  );
}

/** "c1." + the client as base64url JSON + "." + its HMAC, keyed by a hash of SYNC_TOKEN. */
async function signClient(client: Client, env: Env): Promise<string | null> {
  const key = await clientKey(env);
  if (!key) return null;
  const payload = b64url(new TextEncoder().encode(JSON.stringify({ r: client.redirectUris, n: client.name })));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload)));
  return `c1.${payload}.${b64url(sig)}`;
}

async function readClient(id: string, env: Env): Promise<Client | null> {
  const m = /^c1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(id);
  if (!m) return null;
  const key = await clientKey(env);
  if (!key) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', key, fromB64url(m[2]!), new TextEncoder().encode(m[1]!));
    if (!ok) return null;
    const raw = JSON.parse(new TextDecoder().decode(fromB64url(m[1]!))) as { r?: unknown; n?: unknown };
    if (!Array.isArray(raw.r) || !raw.r.every((u) => typeof u === 'string' && allowedRedirect(u))) return null;
    return { redirectUris: raw.r as string[], name: typeof raw.n === 'string' ? raw.n : '' };
  } catch {
    return null;
  }
}

async function clientKey(env: Env): Promise<CryptoKey | null> {
  const secret = env.SYNC_TOKEN ?? '';
  if (!secret) return null;
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`s2301 oauth clients\n${secret}`));
  return await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

/* ------------------------------------------------------------ authorize */

interface AuthRequest {
  clientId: string;
  client: Client;
  redirectUri: string;
  state: string;
  challenge: string;
  scope: string;
  resource: string;
}

type Checked = { ok: true; req: AuthRequest } | { ok: false; res: Response };

/** Check what Claude sent. A bad client or callback gets a page; anything else goes back to the callback. */
async function checkRequest(p: URLSearchParams, env: Env, url: URL): Promise<Checked> {
  const clientId = p.get('client_id') ?? '';
  const client = clientId ? await readClient(clientId, env) : null;
  if (!client) return { ok: false, res: errorPage('This sign-in link is not valid: the app that sent it is not registered here.') };
  let redirectUri = p.get('redirect_uri') ?? '';
  if (!redirectUri && client.redirectUris.length === 1) redirectUri = client.redirectUris[0]!;
  if (!client.redirectUris.includes(redirectUri) || !allowedRedirect(redirectUri)) {
    return { ok: false, res: errorPage('This sign-in link is not valid: it would send you somewhere other than Claude.') };
  }
  const state = p.get('state') ?? '';
  const fail = (error: string, description: string): Checked => ({ ok: false, res: back(redirectUri, { error, error_description: description, state }) });
  if (p.get('response_type') !== 'code') return fail('unsupported_response_type', 'only response_type=code is supported');
  const challenge = p.get('code_challenge') ?? '';
  if (!/^[A-Za-z0-9_-]{43}$/.test(challenge) || p.get('code_challenge_method') !== 'S256') {
    return fail('invalid_request', 'PKCE with code_challenge_method=S256 is required');
  }
  const resource = p.get('resource') ?? '';
  if (resource && resource.replace(/\/+$/, '') !== resourceOf(url)) return fail('invalid_target', `this server only gives tokens for ${resourceOf(url)}`);
  const asked = (p.get('scope') ?? '').split(/\s+/).filter((s) => SCOPES.includes(s));
  const scope = [...new Set(['workspace', ...asked])].join(' ');
  return { ok: true, req: { clientId, client, redirectUri, state, challenge, scope, resource } };
}

async function authorizePage(p: URLSearchParams, env: Env, url: URL): Promise<Response> {
  const checked = await checkRequest(p, env, url);
  if (!checked.ok) return checked.res;
  return consentPage(checked.req);
}

async function authorizeSubmit(request: Request, env: Env, url: URL): Promise<Response> {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return errorPage('The form did not arrive. Go back to Claude and try again.');
  }
  const p = new URLSearchParams();
  for (const [k, v] of form.entries()) if (typeof v === 'string') p.set(k, v);
  const checked = await checkRequest(p, env, url);
  if (!checked.ok) return checked.res;
  const req = checked.req;

  if (p.get('decision') !== 'allow') return back(req.redirectUri, { error: 'access_denied', error_description: 'the user said no', state: req.state });

  const workspace = await signinWorkspace(p.get('secret') ?? '', env);
  if (!workspace) return consentPage(req, 'That token or code did not work. A one-time code works once, for 10 minutes.');

  const code = randomToken();
  const now = Date.now();
  await insert(env, { hash: await sha256(code), kind: 'code', workspace, client_id: req.clientId, redirect_uri: req.redirectUri, challenge: req.challenge, scope: req.scope, grant_id: '', expires_at: now + CODE_TTL }, now);
  return back(req.redirectUri, { code, state: req.state });
}

/** The workspace for what was typed on the page: a one-time code (used up here) or a sync token. */
async function signinWorkspace(secret: string, env: Env): Promise<string | null> {
  const typed = secret.trim();
  if (!typed) return null;
  const code = typed.toUpperCase().replace(/[\s-]+/g, '');
  if (code.length === 8 && [...code].every((c) => CODE_ALPHABET.includes(c))) {
    const row = await take(env, await sha256(`signin:${code}`), 'signin');
    if (row) return row.workspace;
  }
  return await workspaceForToken(typed, env);
}

/** A redirect back to Claude's callback with these query parameters. */
function back(redirectUri: string, params: Record<string, string>): Response {
  const to = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) if (v) to.searchParams.set(k, v);
  return new Response(null, { status: 302, headers: { Location: to.toString(), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}

const STYLE = `
  :root { color-scheme: light dark; --bg: #f6f5f2; --card: #fff; --text: #1d1c1a; --muted: #6b6860; --line: #d9d6cf; --accent: #2b5fd9; --bad: #b3261e; }
  @media (prefers-color-scheme: dark) { :root { --bg: #151514; --card: #1f1e1c; --text: #ecebe7; --muted: #a29f97; --line: #3a3935; --accent: #7aa2ff; --bad: #ff8a80; } }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 16px; background: var(--bg); color: var(--text); font: 16px/1.5 system-ui, -apple-system, Segoe UI, Roboto, sans-serif; }
  main { width: 100%; max-width: 420px; background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 24px; }
  h1 { font-size: 20px; margin: 0 0 8px; }
  p { margin: 0 0 16px; color: var(--muted); }
  p strong { color: var(--text); font-weight: 600; }
  label { display: block; font-weight: 600; margin-bottom: 6px; }
  input[type=password] { width: 100%; font: inherit; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--line); background: transparent; color: var(--text); }
  .error { color: var(--bad); margin: 12px 0 0; }
  .row { display: flex; gap: 8px; margin-top: 16px; }
  button { flex: 1; font: inherit; font-weight: 600; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--line); background: transparent; color: var(--text); cursor: pointer; }
  button.allow { background: var(--accent); border-color: var(--accent); color: #fff; }
  .note { font-size: 14px; margin: 16px 0 0; }
`;

function consentPage(req: AuthRequest, error = ''): Response {
  const to = new URL(req.redirectUri);
  const where = LOOPBACK.has(to.hostname) ? 'an app on this computer' : to.hostname;
  const who = req.client.name ? `${req.client.name} (${where})` : where;
  const hidden = {
    response_type: 'code',
    client_id: req.clientId,
    redirect_uri: req.redirectUri,
    state: req.state,
    code_challenge: req.challenge,
    code_challenge_method: 'S256',
    scope: req.scope,
    resource: req.resource,
  };
  const fields = Object.entries(hidden)
    .filter(([, v]) => v)
    .map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(v)}">`)
    .join('');
  const body = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Allow access to your workspace</title><style>${STYLE}</style></head>
<body><main>
<h1>Allow access to your workspace?</h1>
<p><strong>${esc(who)}</strong> will be able to read and change your tasks, notes and spaces.</p>
<form method="post" action="/oauth/authorize">${fields}
<label for="secret">Sync token or one-time code</label>
<input id="secret" name="secret" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" required autofocus>
${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
<div class="row"><button type="submit" name="decision" value="deny" formnovalidate>Cancel</button><button class="allow" type="submit" name="decision" value="allow">Allow</button></div>
</form>
<p class="note">Use the token your devices sync with, or a one-time code. A code works once, for 10 minutes.</p>
</main></body></html>`;
  return html(body, error ? 401 : 200);
}

function errorPage(message: string): Response {
  return html(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sign-in failed</title><style>${STYLE}</style></head><body><main><h1>Sign-in failed</h1><p>${esc(message)}</p></main></body></html>`,
    400,
  );
}

/* ---------------------------------------------------------------- token */

async function token(request: Request, env: Env): Promise<Response> {
  const p = await formOrJson(request);
  if (!p) return tokenError('invalid_request', 'send the request as a form');
  const grant = p.get('grant_type');
  const now = Date.now();

  if (grant === 'authorization_code') {
    const code = p.get('code') ?? '';
    const verifier = p.get('code_verifier') ?? '';
    const row = code ? await take(env, await sha256(code), 'code') : null;
    if (!row || row.expires_at < now) return tokenError('invalid_grant', 'the code is unknown, used or expired');
    if ((p.get('client_id') ?? row.client_id) !== row.client_id) return tokenError('invalid_grant', 'the code was given to another client');
    if ((p.get('redirect_uri') ?? row.redirect_uri) !== row.redirect_uri) return tokenError('invalid_grant', 'redirect_uri does not match');
    if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) || (await s256(verifier)) !== row.challenge) {
      return tokenError('invalid_grant', 'code_verifier does not match the code_challenge');
    }
    return await issue(env, row.workspace, row.client_id, row.scope, randomToken(16), now);
  }

  if (grant === 'refresh_token') {
    const refresh = p.get('refresh_token') ?? '';
    if (!refresh.startsWith(REFRESH_PREFIX)) return tokenError('invalid_grant', 'unknown refresh token');
    const hash = await sha256(refresh);
    const row = await env.DB.prepare("SELECT * FROM auth WHERE hash = ? AND kind = 'refresh'").bind(hash).first<AuthRow>();
    if (!row || row.expires_at < now) return tokenError('invalid_grant', 'the refresh token is unknown or expired');
    const clientId = p.get('client_id');
    if (clientId && clientId !== row.client_id) return tokenError('invalid_grant', 'the refresh token belongs to another client');
    // Used up, after a short grace in case this answer never reaches the client.
    await env.DB.prepare('UPDATE auth SET expires_at = min(expires_at, ?) WHERE hash = ?').bind(now + REFRESH_GRACE, hash).run();
    return await issue(env, row.workspace, row.client_id, row.scope, row.grant_id, now);
  }

  return tokenError('unsupported_grant_type', 'use authorization_code or refresh_token');
}

async function issue(env: Env, workspace: string, clientId: string, scope: string, grantId: string, now: number): Promise<Response> {
  const access = ACCESS_PREFIX + randomToken();
  const refresh = REFRESH_PREFIX + randomToken();
  const base = { workspace, client_id: clientId, redirect_uri: '', challenge: '', scope, grant_id: grantId };
  await env.DB.batch([
    insertStatement(env, { ...base, hash: await sha256(access), kind: 'access', expires_at: now + ACCESS_TTL }, now),
    insertStatement(env, { ...base, hash: await sha256(refresh), kind: 'refresh', expires_at: now + REFRESH_TTL }, now),
    env.DB.prepare('DELETE FROM auth WHERE expires_at < ?').bind(now),
  ]);
  return json(
    { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL / 1000, refresh_token: refresh, scope },
    200,
    { ...Object.fromEntries(openCors()), Pragma: 'no-cache' },
  );
}

function tokenError(error: string, description: string): Response {
  return json({ error, error_description: description }, 400, openCors());
}

async function formOrJson(request: Request): Promise<URLSearchParams | null> {
  const type = request.headers.get('Content-Type') ?? '';
  try {
    if (type.includes('application/json')) {
      const body = (await request.json()) as Record<string, unknown>;
      const p = new URLSearchParams();
      for (const [k, v] of Object.entries(body ?? {})) if (typeof v === 'string') p.set(k, v);
      return p;
    }
    return new URLSearchParams(await request.text());
  } catch {
    return null;
  }
}

/* ------------------------------------------------- tokens for /mcp, codes */

export const isAccessToken = (token: string) => token.startsWith(ACCESS_PREFIX);

/** The workspace an access token opens, or null when it is unknown or expired. */
export async function accessWorkspace(env: Env, token: string): Promise<string | null> {
  const row = await env.DB.prepare("SELECT workspace, expires_at FROM auth WHERE hash = ? AND kind = 'access'")
    .bind(await sha256(token))
    .first<{ workspace: string; expires_at: number }>();
  return row && row.expires_at >= Date.now() ? row.workspace : null;
}

/** POST /v1/signin-code: a one-time code for the sign-in page, for the caller's workspace. */
export async function signinCode(env: Env, workspace: string): Promise<Response> {
  let code = '';
  while (code.length < 8) {
    for (const b of crypto.getRandomValues(new Uint8Array(16))) {
      // 240 is the largest multiple of 30 under 256: no letter comes up more often than another
      if (b < 240 && code.length < 8) code += CODE_ALPHABET[b % CODE_ALPHABET.length];
    }
  }
  const now = Date.now();
  await insert(env, { hash: await sha256(`signin:${code}`), kind: 'signin', workspace, client_id: '', redirect_uri: '', challenge: '', scope: '', grant_id: '', expires_at: now + CODE_TTL }, now);
  return json({ code: `${code.slice(0, 4)}-${code.slice(4)}`, expiresIn: CODE_TTL / 1000 }, 200);
}

/* -------------------------------------------------------------- storage */

function insertStatement(env: Env, row: AuthRow, now: number): D1PreparedStatement {
  return env.DB.prepare(
    'INSERT INTO auth (hash, kind, workspace, client_id, redirect_uri, challenge, scope, grant_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(row.hash, row.kind, row.workspace, row.client_id, row.redirect_uri, row.challenge, row.scope, row.grant_id, row.expires_at, now);
}

async function insert(env: Env, row: AuthRow, now: number): Promise<void> {
  await insertStatement(env, row, now).run();
}

/** Remove a single-use row and hand it back, or null when it is not there (or someone else took it). */
async function take(env: Env, hash: string, kind: Kind): Promise<AuthRow | null> {
  const row = await env.DB.prepare('DELETE FROM auth WHERE hash = ? AND kind = ? RETURNING *').bind(hash, kind).first<AuthRow>();
  if (!row || row.expires_at < Date.now()) return null;
  return row;
}

/* -------------------------------------------------------------- helpers */

function randomToken(bytes = 32): string {
  return b64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

async function s256(verifier: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
}

function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(text: string): Uint8Array {
  const s = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
