/**
 * MCP at /mcp, for Claude's custom connector: the same tools as the local
 * server in mcp/server.mjs, run on the workspace stored here, so Claude on the
 * web, the desktop app and a phone all reach the same tasks and notes.
 *
 * Streamable HTTP, request and response only: POST a JSON-RPC message, get
 * JSON back. There is no event stream, so GET answers 405, which the
 * transport allows.
 *
 * The tools are the site's own code, bundled by scripts/build-tools.mjs. That
 * code keeps the workspace in module memory, so each call loads the stored
 * document into it, runs the tool and reads the result back in one
 * synchronous stretch: two requests in the same isolate never interleave.
 */

import { json, methodNotAllowed } from './http';
import { changed, DATA_TOOLS, dump, hydrate, setZone, trashBin, type SiteTool, type Trashed } from './site-tools.js';
import { countWorkspaces, MAX_DOC, MAX_WORKSPACES_DEFAULT, read, write } from './store';

const NAME = 's2301-workspace';
const VERSION = '0.2.0';
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const FORMAT = 'salman2301-workspace';
/** The label this server's writes carry in the revision list. */
const DEVICE = 'claude';
/** An MCP request is a small JSON message; anything bigger is refused unread. */
const MAX_REQUEST = 1024 * 1024;
/** Tries per tool call when other writes land first: enough for a burst of parallel calls. */
const TRIES = 10;

type Json = Record<string, unknown>;

const byName = new Map<string, SiteTool>(DATA_TOOLS.map((t) => [t.name, t]));

/** Each workspace's undo list, kept while this isolate lives. */
const trashes = new Map<string, Trashed[]>();

function instructions(zone: string): string {
  return `This server holds the user's personal workspace from salman2301.github.io: tasks (numbered #1, #2, ..., with due dates, repeat rules, notes and sub-tasks), markdown notes, and spaces (named groups of both).

Start with get_overview. Tasks are addressed by number, notes by id or title, spaces by name. Dates are YYYY-MM-DD or YYYY-MM-DD HH:MM in the user's time zone (${zone}), or a word such as today, tomorrow, monday.

Changes are saved to the user's workspace on the sync server straight away; the site shows them after its next sync. Delete only what the user asked to delete. undo_delete can put back something deleted a moment ago, but this server may not remember it later.`;
}

export async function serveMcp(request: Request, env: Env, workspace: string, headers: Headers): Promise<Response> {
  if (request.method === 'GET' || request.method === 'DELETE') return methodNotAllowed('POST', headers);
  if (request.method !== 'POST') return methodNotAllowed('POST', headers);

  const declared = Number(request.headers.get('Content-Length') ?? '0');
  if (declared > MAX_REQUEST) return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'request too large' } }, 413, headers);
  const text = await request.text();
  if (text.length > MAX_REQUEST) return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'request too large' } }, 413, headers);

  let msg: unknown;
  try {
    msg = JSON.parse(text);
  } catch {
    return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }, 400, headers);
  }

  const zone = setZone(env.TIME_ZONE ?? 'UTC');
  const batch = Array.isArray(msg);
  const answers: Json[] = [];
  for (const one of batch ? (msg as unknown[]) : [msg]) {
    const answer = await handle(one, env, workspace, zone);
    if (answer) answers.push(answer);
  }
  if (!answers.length) return new Response(null, { status: 202, headers });
  return json(batch ? answers : answers[0], 200, headers);
}

/** Answer one JSON-RPC message. Null for notifications and responses. */
async function handle(raw: unknown, env: Env, workspace: string, zone: string): Promise<Json | null> {
  const msg = raw as { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: Json } | null;
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    // A response from the client (it has an id but no method) needs no answer.
    if (msg && typeof msg === 'object' && 'id' in msg && !('method' in msg)) return null;
    return { jsonrpc: '2.0', id: (msg as Json | null)?.id ?? null, error: { code: -32600, message: 'not a JSON-RPC 2.0 request' } };
  }
  const isNotification = !('id' in msg);
  const reply = (result: unknown): Json => ({ jsonrpc: '2.0', id: msg.id, result });
  const error = (code: number, message: string): Json => ({ jsonrpc: '2.0', id: msg.id, error: { code, message } });

  switch (msg.method) {
    case 'initialize': {
      const asked = msg.params?.protocolVersion;
      return reply({
        protocolVersion: typeof asked === 'string' && PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: NAME, title: 'Workspace (tasks and notes)', version: VERSION },
        instructions: instructions(zone),
      });
    }
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({ tools: DATA_TOOLS.map(describe) });
    case 'tools/call': {
      const name = msg.params?.name;
      const tool = typeof name === 'string' ? byName.get(name) : undefined;
      if (!tool) return error(-32602, `unknown tool: ${String(name)}`);
      const args = msg.params?.arguments;
      try {
        const text = await callTool(env, workspace, tool, args && typeof args === 'object' && !Array.isArray(args) ? (args as Json) : {});
        return reply({ content: [{ type: 'text', text }], isError: false });
      } catch (e) {
        return reply({ content: [{ type: 'text', text: e instanceof Error ? e.message : String(e) }], isError: true });
      }
    }
    case 'resources/list':
      return reply({ resources: [] });
    case 'resources/templates/list':
      return reply({ resourceTemplates: [] });
    case 'prompts/list':
      return reply({ prompts: [] });
    default:
      return isNotification ? null : error(-32601, `method not found: ${msg.method}`);
  }
}

function describe(t: SiteTool): Json {
  return {
    name: t.name,
    title: t.title,
    description: t.description,
    inputSchema: t.inputSchema,
    annotations: {
      title: t.title,
      readOnlyHint: !!t.annotations?.readOnlyHint,
      destructiveHint: !!t.annotations?.consequentialHint,
      openWorldHint: false,
    },
  };
}

/**
 * Run one tool on the stored workspace and save what it changed. If another
 * device (or a parallel call) wrote in between, the call runs again on their
 * copy, so nothing they wrote is lost. Returns the tool's answer as text.
 */
async function callTool(env: Env, workspace: string, tool: SiteTool, args: Json): Promise<string> {
  const saved = trashes.get(workspace) ?? [];
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    // Parallel calls each win one round; a little jitter keeps them from colliding again.
    if (attempt > 1) await new Promise((r) => setTimeout(r, Math.random() * 30 * attempt));
    const row = await read(env.DB, workspace);
    const doc = row ? (JSON.parse(row.doc) as Json) : { format: FORMAT, version: 1, exportedAt: new Date().toISOString(), data: {} };
    const data = doc.data && typeof doc.data === 'object' && !Array.isArray(doc.data) ? (doc.data as Json) : {};

    // From here to the end of the block nothing awaits, so no other request can touch the tools' memory.
    hydrate(data);
    trashBin.put([...saved]);
    let text = '';
    let failure: unknown = null;
    try {
      const out = tool.execute(args);
      if (out && typeof (out as { then?: unknown }).then === 'function') throw new Error(`${tool.name} is asynchronous, which this server cannot run safely`);
      text = typeof out === 'string' ? out : JSON.stringify(out, null, 1) ?? '';
    } catch (e) {
      failure = e;
    }
    const bin = trashBin.take();
    const dirty = changed();
    const next = dirty ? JSON.stringify({ ...doc, exportedAt: new Date().toISOString(), data: dump() }) : '';
    // End of the synchronous stretch.

    if (failure) throw failure;
    if (!dirty) {
      trashes.set(workspace, bin);
      return text;
    }
    if (next.length > MAX_DOC) throw new Error('the workspace would be larger than this server stores (6 MiB)');
    if (!row && workspace.startsWith('k_')) {
      const max = Number(env.MAX_WORKSPACES ?? MAX_WORKSPACES_DEFAULT);
      if ((await countWorkspaces(env.DB, 'k_')) >= max) throw new Error('this server holds as many workspaces as it is allowed to');
    }
    const res = await write(env.DB, workspace, row?.rev ?? 0, next, DEVICE, Date.now());
    if (res.ok) {
      trashes.set(workspace, bin);
      return text;
    }
  }
  throw new Error(`the workspace changed under this call ${TRIES} times: try again`);
}
