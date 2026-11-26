/**
 * Tests for Claude's connector: /mcp and the OAuth sign-in in front of it,
 * against `wrangler dev` with a throwaway local D1, like api.test.mjs.
 *
 *   npm test          (from worker/)
 */

import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 8860 + Math.floor(Math.random() * 50);
const BASE = `http://127.0.0.1:${PORT}`;
const TOKEN = 'test-token';
const ZONE = 'Asia/Kolkata';
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback';
const MADE = 's2301_' + randomBytes(32).toString('base64url');
const WRANGLER = 'node_modules/.bin/wrangler';

let fail = 0;
const check = (name, ok, info = '') => {
  if (!ok) fail++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : String(typeof info === 'string' ? info : JSON.stringify(info)).slice(0, 400));
};

const dir = mkdtempSync(join(tmpdir(), 's2301-mcp-'));
execFileSync(WRANGLER, ['d1', 'migrations', 'apply', 's2301', '--local', '--persist-to', dir], { stdio: 'pipe' });
const dev = spawn(WRANGLER, ['dev', '--port', String(PORT), '--local', '--persist-to', dir, '--var', `SYNC_TOKEN:${TOKEN}`, '--var', `TIME_ZONE:${ZONE}`], {
  stdio: ['ignore', 'pipe', 'pipe'],
});
let log = '';
dev.stdout.on('data', (c) => (log += c));
dev.stderr.on('data', (c) => (log += c));
const stop = () => {
  dev.kill('SIGTERM');
  rmSync(dir, { recursive: true, force: true });
};

await ready();
try {
  await run();
} catch (e) {
  fail++;
  console.log('FAIL the test itself threw:', e?.stack ?? e);
  console.log(log.slice(-2000));
} finally {
  stop();
}
console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
process.exit(fail ? 1 : 0);

/* ---------------------------------------------------------------- helpers */

async function ready() {
  const until = Date.now() + 60_000;
  while (Date.now() < until) {
    try {
      if ((await fetch(`${BASE}/health`)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  console.log(log.slice(-2000));
  console.log('wrangler dev did not start');
  stop();
  process.exit(1);
}

function b64url(buf) {
  return Buffer.from(buf).toString('base64url');
}
function pkce() {
  const verifier = b64url(randomBytes(48));
  return { verifier, challenge: b64url(createHash('sha256').update(verifier).digest()) };
}
function dayThere(ms) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
}

async function register(redirects = [CALLBACK]) {
  const res = await fetch(`${BASE}/oauth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_name: 'Claude', redirect_uris: redirects, token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'] }),
  });
  return { res, body: await res.json() };
}

function params(clientId, challenge, extra = {}) {
  return new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: CALLBACK,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: 'st4te',
    scope: 'workspace offline_access',
    resource: `${BASE}/mcp`,
    ...extra,
  });
}

function authorize(clientId, challenge, secret, decision = 'allow') {
  const form = params(clientId, challenge);
  form.set('secret', secret);
  form.set('decision', decision);
  return fetch(`${BASE}/oauth/authorize`, { method: 'POST', body: form, redirect: 'manual' });
}

async function tokenCall(fields) {
  const res = await fetch(`${BASE}/oauth/token`, { method: 'POST', body: new URLSearchParams(fields) });
  return { res, body: await res.json() };
}

/** Sign in with a sync token or a one-time code, the way Claude does. */
async function signIn(clientId, secret) {
  const { verifier, challenge } = pkce();
  const res = await authorize(clientId, challenge, secret);
  const to = res.headers.get('Location');
  if (res.status !== 302 || !to) return { res };
  const code = new URL(to).searchParams.get('code');
  const tok = await tokenCall({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: CALLBACK, client_id: clientId });
  return { res, to, tokenRes: tok.res, body: tok.body };
}

var nextId = 0;
async function rpc(token, method, params, notify = false) {
  const msg = notify ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id: ++nextId, method, params };
  return post(token, JSON.stringify(msg));
}
async function post(token, body) {
  const res = await fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body,
  });
  const text = await res.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  return { res, body: parsed };
}
async function tool(token, name, args = {}) {
  const { body } = await rpc(token, 'tools/call', { name, arguments: args });
  const r = body?.result;
  if (!r) return { error: body?.error, raw: body };
  const text = r.content?.[0]?.text ?? '';
  if (r.isError) return { isError: true, text };
  return { data: JSON.parse(text) };
}
function workspace(token) {
  return fetch(`${BASE}/v1/workspace`, { headers: { Authorization: `Bearer ${token}` } });
}

/* ------------------------------------------------------------------ tests */

async function run() {
  /* discovery */
  let res = await fetch(`${BASE}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}' });
  let auth = res.headers.get('WWW-Authenticate') ?? '';
  check('/mcp without a token is 401', res.status === 401, res.status);
  check('the 401 points at the resource metadata', auth.includes(`resource_metadata="${BASE}/.well-known/oauth-protected-resource/mcp"`) && !auth.includes('invalid_token'), auth);

  res = await fetch(`${BASE}/mcp`, { method: 'POST', headers: { Authorization: 'Bearer s2301.at.nope' }, body: '{}' });
  check('an unknown access token is 401 invalid_token', res.status === 401 && (res.headers.get('WWW-Authenticate') ?? '').includes('error="invalid_token"'));

  res = await fetch(`${BASE}/.well-known/oauth-protected-resource/mcp`);
  let body = await res.json();
  check('the resource metadata names /mcp and this server', res.ok && body.resource === `${BASE}/mcp` && body.authorization_servers?.[0] === BASE, body);
  res = await fetch(`${BASE}/.well-known/oauth-protected-resource`);
  check('it is also at the root path', res.ok && (await res.json()).resource === `${BASE}/mcp`);

  res = await fetch(`${BASE}/.well-known/oauth-authorization-server`);
  const meta = await res.json();
  check(
    'the server metadata lists the endpoints, S256 and public clients',
    res.ok &&
      meta.issuer === BASE &&
      meta.authorization_endpoint === `${BASE}/oauth/authorize` &&
      meta.token_endpoint === `${BASE}/oauth/token` &&
      meta.registration_endpoint === `${BASE}/oauth/register` &&
      meta.code_challenge_methods_supported?.includes('S256') &&
      meta.token_endpoint_auth_methods_supported?.includes('none'),
    meta,
  );
  res = await fetch(`${BASE}/.well-known/nothing-here`);
  check('other well-known paths are 404', res.status === 404);

  /* registration */
  const reg = await register();
  const clientId = reg.body.client_id;
  check('Claude can register', reg.res.status === 201 && /^c1\./.test(clientId) && reg.body.token_endpoint_auth_method === 'none', reg.body);
  let other = await register(['https://evil.example/callback']);
  check('another site cannot register', other.res.status === 400 && other.body.error === 'invalid_redirect_uri', other.body);
  other = await register(['http://localhost:33418/callback']);
  check('a loopback callback (Claude Code) can register', other.res.status === 201, other.body);
  const loopbackClient = other.body.client_id;
  res = await fetch(`${BASE}/oauth/register`, { method: 'POST', body: 'nope' });
  check('a register body that is not JSON is 400', res.status === 400);

  /* the authorize page */
  const { challenge } = pkce();
  res = await fetch(`${BASE}/oauth/authorize?${params(clientId, challenge)}`, { redirect: 'manual' });
  let page = await res.text();
  check('the sign-in page shows', res.status === 200 && page.includes('Allow access to your workspace?') && page.includes('claude.ai') && page.includes('name="secret"'), page.slice(0, 300));
  check('the page cannot be framed', (res.headers.get('Content-Security-Policy') ?? '').includes("frame-ancestors 'none'"));

  const forged = clientId.slice(0, -2) + (clientId.endsWith('AA') ? 'BB' : 'AA');
  res = await fetch(`${BASE}/oauth/authorize?${params(forged, challenge)}`, { redirect: 'manual' });
  check('a forged client id gets an error page, not a redirect', res.status === 400 && !res.headers.get('Location'));

  res = await fetch(`${BASE}/oauth/authorize?${params(loopbackClient, challenge)}`, { redirect: 'manual' });
  check('a callback the client did not register gets an error page', res.status === 400 && !res.headers.get('Location'));

  res = await fetch(`${BASE}/oauth/authorize?${params(clientId, '', { code_challenge_method: '' })}`, { redirect: 'manual' });
  let to = new URL(res.headers.get('Location') ?? 'http://x/');
  check('no PKCE goes back with invalid_request', res.status === 302 && to.origin + to.pathname === CALLBACK && to.searchParams.get('error') === 'invalid_request' && to.searchParams.get('state') === 'st4te', to.href);

  res = await fetch(`${BASE}/oauth/authorize?${params(clientId, challenge, { resource: 'https://elsewhere.example/mcp' })}`, { redirect: 'manual' });
  to = new URL(res.headers.get('Location') ?? 'http://x/');
  check('another resource goes back with invalid_target', to.searchParams.get('error') === 'invalid_target', to.href);

  res = await authorize(clientId, challenge, TOKEN, 'deny');
  to = new URL(res.headers.get('Location') ?? 'http://x/');
  check('Cancel goes back with access_denied', res.status === 302 && to.searchParams.get('error') === 'access_denied' && to.searchParams.get('state') === 'st4te', to.href);

  res = await authorize(clientId, challenge, 'wrong-token');
  page = await res.text();
  check('a wrong token shows the page again with an error', res.status === 401 && !res.headers.get('Location') && page.includes('did not work'), res.status);

  /* code and token */
  const first = await signIn(clientId, TOKEN);
  to = new URL(first.to ?? 'http://x/');
  check('the right token goes back to Claude with a code', first.res.status === 302 && to.origin + to.pathname === CALLBACK && !!to.searchParams.get('code') && to.searchParams.get('state') === 'st4te', first.to);
  check(
    'the code gives an access and a refresh token',
    first.tokenRes?.ok && first.body.access_token?.startsWith('s2301.at.') && first.body.refresh_token?.startsWith('s2301.rt.') && first.body.token_type === 'Bearer' && first.body.expires_in === 3600,
    first.body,
  );
  const usedCode = to.searchParams.get('code');
  let tok = await tokenCall({ grant_type: 'authorization_code', code: usedCode, code_verifier: 'x'.repeat(43), redirect_uri: CALLBACK, client_id: clientId });
  check('a code works once', tok.res.status === 400 && tok.body.error === 'invalid_grant', tok.body);

  {
    const p = pkce();
    const r = await authorize(clientId, p.challenge, TOKEN);
    const code = new URL(r.headers.get('Location')).searchParams.get('code');
    tok = await tokenCall({ grant_type: 'authorization_code', code, code_verifier: pkce().verifier, redirect_uri: CALLBACK, client_id: clientId });
    check('a wrong code_verifier is invalid_grant', tok.res.status === 400 && tok.body.error === 'invalid_grant', tok.body);
  }
  tok = await tokenCall({ grant_type: 'password', username: 'a', password: 'b' });
  check('other grant types are refused', tok.res.status === 400 && tok.body.error === 'unsupported_grant_type');

  const access = first.body.access_token;

  /* MCP */
  let r = await rpc(access, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  check(
    'initialize answers with the server and its time zone',
    r.res.ok && r.body.result?.protocolVersion === '2025-06-18' && r.body.result?.serverInfo?.name === 's2301-workspace' && r.body.result?.instructions?.includes(ZONE),
    r.body,
  );
  r = await rpc(access, 'notifications/initialized', {}, true);
  check('a notification gets 202 and no body', r.res.status === 202 && r.body === null, r.res.status);
  r = await rpc(access, 'tools/list', {});
  const names = (r.body.result?.tools ?? []).map((t) => t.name);
  check('tools/list has the data tools, once each', names.length >= 25 && new Set(names).size === names.length && names.includes('add_task') && names.includes('undo_delete'), names);
  check('delete tools are marked destructive', r.body.result.tools.find((t) => t.name === 'delete_task')?.annotations?.destructiveHint === true);

  let t = await tool(access, 'get_overview');
  check(`get_overview's date is today in ${ZONE}`, t.data?.now?.date === dayThere(Date.now()), t);
  t = await tool(access, 'add_task', { text: 'buy milk', due: 'tomorrow' });
  check(`"tomorrow" is tomorrow in ${ZONE}`, t.data?.added?.number === 1 && t.data?.added?.due === dayThere(Date.now() + 864e5), t);

  res = await workspace(TOKEN);
  body = await res.json();
  check('the change is in the stored workspace, written by "claude"', res.ok && body.rev === 1 && body.device === 'claude' && body.doc?.data?.['tasks:list']?.[0]?.text === 'buy milk', body);

  t = await tool(access, 'list_tasks');
  check('list_tasks sees it', t.data?.count === 1, t);
  t = await tool(access, 'delete_task', { task: 1 });
  check('delete_task deletes it', t.data?.deleted?.number === 1, t);
  t = await tool(access, 'list_tasks');
  check('it is gone', t.data?.count === 0, t);
  t = await tool(access, 'undo_delete');
  check('undo_delete puts it back', !!t.data?.restored, t);
  t = await tool(access, 'list_tasks');
  check('it is back', t.data?.count === 1, t);

  t = await tool(access, 'complete_task', { task: 99 });
  check('a tool error comes back as isError', t.isError === true && t.text.length > 0, t);
  r = await rpc(access, 'tools/call', { name: 'no_such_tool', arguments: {} });
  check('an unknown tool is a JSON-RPC error', r.body.error?.code === -32602, r.body);
  r = await rpc(access, 'no/such/method', {});
  check('an unknown method is -32601', r.body.error?.code === -32601, r.body);
  r = await post(access, '{not json');
  check('bad JSON is a parse error', r.res.status === 400 && r.body.error?.code === -32700, r.body);
  r = await post(access, JSON.stringify([{ jsonrpc: '2.0', id: 'a', method: 'ping' }, { jsonrpc: '2.0', id: 'b', method: 'ping' }]));
  check('a batch gets a batch', Array.isArray(r.body) && r.body.length === 2 && r.body[1].id === 'b', r.body);
  res = await fetch(`${BASE}/mcp`, { headers: { Authorization: `Bearer ${access}` } });
  check('GET /mcp is 405 (no event stream)', res.status === 405);

  /* parallel calls all land */
  const many = await Promise.all(Array.from({ length: 8 }, (_, i) => tool(access, 'add_task', { text: `parallel ${i}` })));
  check('8 parallel add_task calls all succeed', many.every((m) => m.data?.added?.number), many.filter((m) => !m.data).slice(0, 2));
  t = await tool(access, 'list_tasks');
  const numbers = (t.data?.tasks ?? []).map((x) => x.number);
  check('and all 8 are stored, with their own numbers', t.data?.count === 9 && new Set(numbers).size === 9, numbers);

  /* refresh */
  tok = await tokenCall({ grant_type: 'refresh_token', refresh_token: first.body.refresh_token, client_id: clientId });
  check('a refresh gives new tokens', tok.res.ok && tok.body.access_token && tok.body.access_token !== access && tok.body.refresh_token !== first.body.refresh_token, tok.body);
  r = await rpc(tok.body.access_token, 'tools/list', {});
  check('the new access token works', r.body.result?.tools?.length === names.length);
  const again = await tokenCall({ grant_type: 'refresh_token', refresh_token: first.body.refresh_token, client_id: clientId });
  check('the old refresh token still works for a minute (a lost answer)', again.res.ok, again.body);
  tok = await tokenCall({ grant_type: 'refresh_token', refresh_token: 's2301.rt.nope', client_id: clientId });
  check('an unknown refresh token is invalid_grant', tok.res.status === 400 && tok.body.error === 'invalid_grant');
  tok = await tokenCall({ grant_type: 'refresh_token', refresh_token: again.body.refresh_token, client_id: loopbackClient });
  check('a refresh token is tied to its client', tok.res.status === 400 && tok.body.error === 'invalid_grant');

  res = await workspace(access);
  check('an access token does not open the sync API', res.status === 401);

  /* one-time codes */
  res = await fetch(`${BASE}/v1/signin-code`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` } });
  body = await res.json();
  check('a sync token can make a one-time code', res.ok && /^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(body.code) && body.expiresIn === 600, body);
  const code = body.code;
  const viaCode = await signIn(clientId, code.toLowerCase().replace('-', ' '));
  check('the code signs in, typed loosely', viaCode.res.status === 302 && viaCode.body?.access_token, viaCode.res.status);
  t = await tool(viaCode.body.access_token, 'list_tasks');
  check('into the same workspace', t.data?.count === 9, t);
  res = await authorize(clientId, pkce().challenge, code);
  check('a code works only once', res.status === 401);
  res = await fetch(`${BASE}/v1/signin-code`, { method: 'POST' });
  check('making a code needs a token', res.status === 401);

  /* workspaces stay apart */
  const made = await signIn(clientId, MADE);
  check("a browser-made token signs in to its own workspace", made.res.status === 302 && made.body?.access_token, made.res.status);
  const mine = made.body.access_token;
  t = await tool(mine, 'list_tasks');
  check('which starts empty', t.data?.count === 0, t);
  t = await tool(mine, 'add_task', { text: 'other workspace' });
  check('a task added there', t.data?.added?.number === 1, t);
  t = await tool(access, 'list_tasks', { query: 'other workspace' });
  check('does not show up in the first workspace', t.data?.count === 0, t);
  res = await workspace(MADE);
  body = await res.json();
  check('it is stored under the made token', res.ok && body.doc?.data?.['tasks:list']?.length === 1 && body.device === 'claude', body);

  t = await tool(access, 'delete_task', { task: 2 });
  check('a delete in the first workspace', !!t.data?.deleted, t);
  t = await tool(mine, 'undo_delete');
  check('cannot be undone from another workspace', t.isError === true && /nothing to put back/.test(t.text), t);
  t = await tool(access, 'undo_delete');
  check('only from its own', !!t.data?.restored, t);

  /* a sync token works on /mcp directly too (Claude Code with a header) */
  r = await rpc(TOKEN, 'tools/list', {});
  check('a sync token works on /mcp', r.body.result?.tools?.length === names.length);
}
