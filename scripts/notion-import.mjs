#!/usr/bin/env node
/**
 * Notion export -> notes in the workspace, as a tree of pages in one space.
 *
 *   node scripts/notion-import.mjs <export folder> --out <dir>             dry run: plan.json + report.md
 *   SYNC_TOKEN=... node scripts/notion-import.mjs <folder> --out <dir> --upload   also put the files in R2
 *   SYNC_TOKEN=... node scripts/notion-import.mjs <folder> --out <dir> --upload --write
 *
 * The export is Notion's "Markdown & CSV" export, unzipped. What it does:
 *
 *   - every page becomes a note; sub-pages keep their place in the tree (parentId)
 *   - a database becomes a note with a table of its rows; each row page with
 *     content of its own becomes a sub-page of it
 *   - links between pages become note links, files go to the sync server's R2
 *     store (--upload) and are linked from the note, callouts become quotes
 *   - page properties ("Status: Done") are kept, with the name in bold
 *   - empty pages and the databases in SKIP_DATABASES (task lists) are left out
 *
 * Note ids are "nt_" + the Notion page id, so running it again replaces the
 * notes it made before instead of adding copies. Uploads are cached in
 * <out>/uploads.json, so a rerun does not upload a file twice.
 *
 * --write reads the workspace from the server, puts the notes in the space
 * --space (default "Notion", made if missing), and writes it back with
 * compare-and-set. The server keeps the last 30 revisions, and a copy of the
 * workspace before the write is saved in <out>.
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, openSync, readSync, closeSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';

/* ------------------------------------------------------------------ options */

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const VALUED = new Set(['--out', '--server', '--space']);
const ROOT = resolve(args.find((a, i) => !a.startsWith('--') && !VALUED.has(args[i - 1])) ?? '');
const OUT = resolve(opt('--out', 'notion-import-out'));
const SERVER = opt('--server', process.env.SYNC_URL ?? 'https://s2301-sync.lucky-unit-af42.workers.dev').replace(/\/+$/, '');
const SPACE = opt('--space', 'Notion');
const UPLOAD = flag('--upload');
const WRITE = flag('--write');
const TOKEN = process.env.SYNC_TOKEN ?? '';

if (!ROOT || !existsSync(ROOT) || !statSync(ROOT).isDirectory()) {
  console.error('usage: node scripts/notion-import.mjs <unzipped Notion export> --out <dir> [--upload] [--write] [--space Notion]');
  process.exit(2);
}
if ((UPLOAD || WRITE) && !TOKEN) {
  console.error('--upload and --write need SYNC_TOKEN (the sync server token) in the environment');
  process.exit(2);
}
if (WRITE && !UPLOAD) {
  console.error('--write needs --upload too, so the notes link to stored files rather than to this disk');
  process.exit(2);
}
mkdirSync(OUT, { recursive: true });

/** Databases that are plain task lists: left out with their rows. */
const SKIP_DATABASES = new Set(['Daily Task Info', 'All task', 'Task', 'Daily task', 'Open Task']);
/** Pages left out with everything under them (task lists kept as pages). */
const SKIP_PAGES = new Set(['Paid task']);
/** Largest file the server takes. */
const MAX_FILE = 95 * 1024 * 1024;
/** Columns shown in a database's table. */
const MAX_COLUMNS = 6;

/* ------------------------------------------------------------------- scan */

const ID_RE = /^(.*?) ([0-9a-f]{32})(_all)?\.(md|csv)$/;

/** @type {Map<string, {id:string,title:string,file?:string,csv?:string,dir:string,parent?:string,children:string[],kind:'page'|'db'}>} */
const nodes = new Map();
const attachDir = join(ROOT, 'attachments');

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (full === attachDir) continue;
    const st = statSync(full);
    if (st.isDirectory()) walk(full);
    else {
      const m = ID_RE.exec(name);
      if (!m) continue;
      const [, title, id, all, ext] = m;
      if (ext === 'csv' && !all) continue; // a view's CSV; the _all one has every row
      const node = nodes.get(id) ?? { id, title, dir, children: [], kind: 'page' };
      if (ext === 'md') node.file = full;
      else {
        node.csv = full;
        node.kind = 'db';
      }
      nodes.set(id, node);
    }
  }
}
walk(ROOT);

/* ------------------------------------------------------------------- tree */

// A page "D/Name <id>.md" keeps its sub-pages in "D/Name" or, when two pages
// in D share a name, in "D/Name <first 4>-<last 4>".
const dirOwner = new Map();
const shortDir = (n) => join(n.dir, `${n.title} ${n.id.slice(0, 4)}-${n.id.slice(-4)}`);
for (const n of nodes.values()) if (existsSync(shortDir(n))) dirOwner.set(shortDir(n), n.id);
for (const n of nodes.values()) {
  const long = join(n.dir, n.title);
  if (!existsSync(shortDir(n)) && existsSync(long) && !dirOwner.has(long)) dirOwner.set(long, n.id);
}

// A page's parent is the page owning its folder, or the nearest folder above
// it with an owner. Pages in a folder no page owns (a teamspace) go under a
// page made for that top folder; the private section's pages are top level.
const tops = new Map();
function topPage(name) {
  if (!tops.has(name)) {
    const id = createHash('sha1').update(`folder:${name}`).digest('hex').slice(0, 32);
    tops.set(name, id);
    nodes.set(id, { id, title: name, dir: ROOT, children: [], kind: 'page' });
  }
  return tops.get(name);
}
for (const n of [...nodes.values()]) {
  let parent;
  for (let d = n.dir; d !== ROOT && d.startsWith(ROOT); d = dirname(d)) {
    if (dirOwner.has(d) && dirOwner.get(d) !== n.id) {
      parent = dirOwner.get(d);
      break;
    }
  }
  const top = relative(ROOT, n.dir).split(sep)[0];
  if (!parent && top && !/^private/i.test(top)) parent = topPage(top);
  if (parent) n.parent = parent;
}
for (const n of nodes.values()) if (n.parent) nodes.get(n.parent)?.children.push(n.id);

/* ------------------------------------------------------------- left out */

const skipped = new Map(); // id -> reason
function skipTree(id, reason) {
  if (skipped.has(id)) return;
  skipped.set(id, reason);
  for (const c of nodes.get(id)?.children ?? []) skipTree(c, reason);
}
for (const n of nodes.values()) {
  if (n.kind === 'db' && SKIP_DATABASES.has(n.title)) skipTree(n.id, `task list "${n.title}"`);
  if (n.kind === 'page' && SKIP_PAGES.has(n.title)) skipTree(n.id, `task list "${n.title}"`);
}

/* ------------------------------------------------------------- reading */

const text = (f) => readFileSync(f, 'utf8').replace(/^﻿/, '').replace(/\r\n?/g, '\n');

function parseCsv(src) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') (cell += '"'), i++;
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') row.push(cell), (cell = '');
    else if (c === '\n') row.push(cell), rows.push(row), (row = []), (cell = '');
    else cell += c;
  }
  if (cell || row.length) row.push(cell), rows.push(row);
  return rows;
}

/** Split a page into title, properties ("Key: value" lines right under it) and body. */
function splitPage(src) {
  const lines = src.split('\n');
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i++;
  const title = /^#\s+(.*)$/.exec(lines[i] ?? '')?.[1]?.trim() ?? '';
  if (title) i++;
  while (i < lines.length && !lines[i].trim()) i++;
  const props = [];
  while (i < lines.length && /^[^\s:#>|*`\-[!<][^:\n]{0,40}: /.test(lines[i]) && !/^https?:/.test(lines[i])) props.push(lines[i++]);
  if (props.length && i < lines.length && lines[i].trim()) {
    // not a property block after all: an ordinary paragraph that starts with "Word: "
    i -= props.length;
    props.length = 0;
  }
  return { title, props, body: lines.slice(i).join('\n').replace(/^\n+/, '').replace(/\s+$/, '') };
}

/* ------------------------------------------------------------------ files */

const uploadsFile = join(OUT, 'uploads.json');
const uploads = existsSync(uploadsFile) ? JSON.parse(readFileSync(uploadsFile, 'utf8')) : {};
const files = new Map(); // absolute path -> { name, type, size, from: [pageIds] }

function sniff(path) {
  const fd = openSync(path, 'r');
  const b = Buffer.alloc(16);
  readSync(fd, b, 0, 16, 0);
  closeSync(fd);
  const hex = b.toString('hex');
  if (hex.startsWith('89504e47')) return ['png', 'image/png'];
  if (hex.startsWith('ffd8ff')) return ['jpg', 'image/jpeg'];
  if (hex.startsWith('47494638')) return ['gif', 'image/gif'];
  if (hex.startsWith('52494646') && b.toString('ascii', 8, 12) === 'WEBP') return ['webp', 'image/webp'];
  if (hex.startsWith('25504446')) return ['pdf', 'application/pdf'];
  if (b.toString('ascii', 4, 8) === 'ftyp') return b.toString('ascii', 8, 10) === 'qt' ? ['mov', 'video/quicktime'] : ['mp4', 'video/mp4'];
  if (hex.startsWith('504b0304')) return ['zip', 'application/zip'];
  if (b.toString('utf8', 0, 5).toLowerCase().startsWith('<svg') || b.toString('utf8', 0, 5) === '<?xml') return ['svg', 'image/svg+xml'];
  return ['bin', 'application/octet-stream'];
}

const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', pdf: 'application/pdf', zip: 'application/zip' };

function fileInfo(path) {
  let name = basename(path);
  let ext = extname(name).slice(1).toLowerCase();
  let type = TYPES[ext];
  if (!type) {
    const [e, t] = sniff(path);
    if (!ext) name = `${name.slice(0, 8)}.${e}`;
    ext = ext || e;
    type = t;
  }
  return { name, type, size: statSync(path).size };
}

/* -------------------------------------------------------------- convert */

const noteId = (id) => `nt_${id}`;
const kept = (id) => nodes.has(id) && !skipped.has(id);
const report = { secrets: [], missingLinks: 0, empty: [], tooBig: [], rowsFolded: 0 };

/** Where a link in `fromFile` points: a node id, a local file, or nothing. */
function target(href, fromFile) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('#')) return null;
  let path;
  try {
    path = resolve(dirname(fromFile), decodeURIComponent(href.split('#')[0]));
  } catch {
    return null;
  }
  const m = ID_RE.exec(basename(path));
  if (m) return { node: m[2] };
  if (existsSync(path) && statSync(path).isFile()) return { file: path };
  return { missing: true };
}

const linkTo = (id, label) => `@[${(label || nodes.get(id).title || 'page').replace(/[[\]\n]/g, ' ').trim()}](note:${noteId(id)})`;

function fileLink(path, label, image, pageId) {
  if (!files.has(path)) files.set(path, { ...fileInfo(path), from: new Set() });
  const f = files.get(path);
  f.from.add(pageId);
  if (f.size > MAX_FILE) {
    report.tooBig.push(`${f.name} (${(f.size / 1048576).toFixed(0)} MB)`);
    return `📎 ${label || f.name} (too large to store)`;
  }
  const url = uploads[path]?.url ?? `file://${path}`;
  const name = (label && !/^untitled$/i.test(label) ? label : f.name).replace(/[[\]]/g, '');
  if (f.type.startsWith('image/') || f.type.startsWith('video/')) return `![${name}](${url})`;
  return `[📎 ${name}](${url})`;
}

/** The markdown of one page, links rewritten. */
function convertBody(body, file, pageId) {
  // callouts: <aside> ... </aside> becomes a quote
  body = body.replace(/<aside>\n?([\s\S]*?)\n?<\/aside>/g, (_, inner) =>
    inner
      .trim()
      .split('\n')
      .map((l) => (l.trim() ? `> ${l}` : '>'))
      .join('\n'),
  );

  // a database view's settings under its link ("filters:", "sort:") are Notion's, not text
  body = body.replace(/^(filters|sort): ?\n(?:(?!\n)[^\n]*\n?)*/gm, '');

  // images and links
  body = body.replace(/(!?)\[([^\]\n]*)\]\(([^)\s]+)\)/g, (whole, bang, label, href) => {
    const t = target(href, file);
    if (!t) return whole;
    if (t.node) {
      if (kept(t.node)) return linkTo(t.node, label);
      return label || nodes.get(t.node)?.title || '';
    }
    if (t.file) return fileLink(t.file, label, !!bang, pageId);
    report.missingLinks++;
    return label;
  });
  // a link to a file Notion wrote twice (image, then a link to the same file) shows once
  return body.replace(/(!\[[^\]]*\]\(([^)]+)\))\n+\[📎[^\]]*\]\(\2\)/g, '$1').replace(/\n{3,}/g, '\n\n');
}

const cell = (s) =>
  String(s ?? '')
    .replace(/\s*\n\s*/g, ' ')
    .replace(/\|/g, '\\|')
    .trim()
    .slice(0, 80);

/** A database's rows as a markdown table; the title column links to row pages. */
function dbTable(n, rowIds) {
  const rows = parseCsv(text(n.csv)).filter((r) => r.some((c) => c.trim()));
  if (!rows.length) return '';
  const [allHead, ...allData] = rows;
  // columns empty in every row say nothing: leave them out (the title column stays)
  const keep = allHead.map((_, i) => i === 0 || allData.some((r) => (r[i] ?? '').trim()));
  const head = allHead.filter((_, i) => keep[i]);
  const data = allData.map((r) => r.filter((_, i) => keep[i]));
  const cols = head.slice(0, MAX_COLUMNS);
  const byTitle = new Map(rowIds.map((id) => [nodes.get(id).title.trim(), id]));
  const out = [`| ${cols.map(cell).join(' | ')} |`, `| ${cols.map(() => '---').join(' | ')} |`];
  for (const r of data) {
    const first = r[0]?.trim() ?? '';
    const id = byTitle.get(first) ?? byTitle.get(first.replace(/[\\/:*?"<>|]/g, ' ').trim());
    const title = id && kept(id) && built.has(id) ? linkTo(id, first || 'Untitled') : cell(first);
    out.push(`| ${[title, ...cols.slice(1).map((_, i) => cell(r[i + 1]))].join(' | ')} |`);
  }
  const more = head.length > MAX_COLUMNS ? `\n\n_${head.length - MAX_COLUMNS} more columns in each row's page: ${head.slice(MAX_COLUMNS).join(', ')}_` : '';
  return out.join('\n') + more;
}

const SECRET =
  /\b(password|passwd|pwd|passbolt|api[ _-]?key|secret[ _-]?key|client[ _-]?secret|access[ _-]?token|auth[ _-]?token)\b[ \t]*[:=-]?[ \t]*\n{0,2}[ \t]*[^\s|]{6,}|\bsk-[A-Za-z0-9_-]{16,}|\bAKIA[0-9A-Z]{16}\b|\bghp_[A-Za-z0-9]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/i;

/** id -> { title, props, body } for pages that have something to say. */
const built = new Map();
for (const n of nodes.values()) {
  if (skipped.has(n.id)) continue;
  const page = n.file ? splitPage(text(n.file)) : { title: n.title, props: [], body: '' };
  const body = n.file ? convertBody(page.body, n.file, n.id) : '';
  built.set(n.id, { title: page.title || n.title, props: page.props, body });
}

// Leave out what is empty: no text, no sub-pages with text. A database row
// with only properties is shown by its database's table instead.
const hasKids = (id) => nodes.get(id).children.some((c) => built.has(c));
let changed = true;
while (changed) {
  changed = false;
  for (const [id, b] of built) {
    const n = nodes.get(id);
    const parentIsDb = n.parent && nodes.get(n.parent)?.kind === 'db';
    const empty = !b.body.trim() && n.kind !== 'db' && !hasKids(id) && (parentIsDb || !b.props.length);
    if (empty) {
      built.delete(id);
      if (parentIsDb && b.props.length) report.rowsFolded++;
      else report.empty.push(relative(ROOT, n.file ?? n.dir));
      changed = true;
    }
  }
}

/* ------------------------------------------------------------- the notes */

function noteFor(id) {
  const n = nodes.get(id);
  const b = built.get(id);
  const parts = [`# ${b.title.replace(/\n/g, ' ')}`];
  if (b.props.length) parts.push(b.props.map((l) => l.replace(/^([^:]+): /, '**$1:** ')).join('\n'));
  if (b.body) parts.push(b.body);
  if (n.kind === 'db') {
    const table = dbTable(n, n.children);
    if (table) parts.push(table);
  }
  const body = parts.join('\n\n') + '\n';
  if (SECRET.test(body)) report.secrets.push(b.title);
  return body;
}

// Order among siblings: as the parent links them, then the database's row
// order, then by title.
function orderOf(parentId, kids) {
  const parentBody = parentId ? built.get(parentId)?.body ?? '' : '';
  const csvTitles = parentId && nodes.get(parentId).csv ? parseCsv(text(nodes.get(parentId).csv)).slice(1).map((r) => (r[0] ?? '').trim()) : [];
  const rank = (id) => {
    const at = parentBody.indexOf(`(note:${noteId(id)})`);
    if (at >= 0) return at;
    const row = csvTitles.indexOf(nodes.get(id).title.trim());
    return row >= 0 ? 1e9 + row : 2e9;
  };
  return [...kids].sort((a, b) => rank(a) - rank(b) || nodes.get(a).title.localeCompare(nodes.get(b).title));
}

const now = Date.now();
const notes = [];
function emit(id, parentId, order) {
  notes.push({ id: noteId(id), body: noteFor(id), createdAt: now, updatedAt: now, order, ...(parentId ? { parentId: noteId(parentId) } : {}) });
  const kids = orderOf(id, nodes.get(id).children.filter((c) => built.has(c)));
  kids.forEach((c, i) => emit(c, id, i));
}
const roots = orderOf(
  null,
  [...built.keys()].filter((id) => !nodes.get(id).parent || !built.has(nodes.get(id).parent)),
);
roots.forEach((id, i) => emit(id, null, i));

/* ----------------------------------------------------------------- upload */

const usedFiles = [...files.entries()].filter(([, f]) => [...f.from].some((p) => built.has(p)) && f.size <= MAX_FILE);

async function uploadAll() {
  let done = 0;
  for (const [path, f] of usedFiles) {
    done++;
    if (uploads[path]?.url) continue;
    process.stdout.write(`  ${done}/${usedFiles.length} ${f.name} (${(f.size / 1048576).toFixed(1)} MB)... `);
    const res = await fetch(`${SERVER}/v1/files?name=${encodeURIComponent(f.name)}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': f.type, 'Content-Length': String(f.size) },
      body: readFileSync(path),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`upload of ${f.name} failed: ${res.status} ${JSON.stringify(body)}`);
    uploads[path] = { url: body.url, id: body.id };
    writeFileSync(uploadsFile, JSON.stringify(uploads, null, 2));
    console.log('ok');
  }
}

/* ------------------------------------------------------------------ write */

async function writeWorkspace(list) {
  const auth = { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' };
  const res = await fetch(`${SERVER}/v1/workspace`, { headers: auth });
  if (!res.ok) throw new Error(`could not read the workspace: ${res.status}`);
  const { rev, doc } = await res.json();
  writeFileSync(join(OUT, `workspace-before-rev${rev}.json`), JSON.stringify(doc));

  const data = doc.data;
  const projects = Array.isArray(data['tasks:projects']) ? data['tasks:projects'] : [{ id: 'inbox', name: 'Inbox', notes: '', createdAt: 0 }];
  let space = projects.find((p) => p.name.toLowerCase() === SPACE.toLowerCase());
  if (!space) {
    space = { id: `p${Date.now().toString(36)}nt`, name: SPACE, notes: '', createdAt: Date.now() };
    projects.push(space);
  }
  data['tasks:projects'] = projects;

  const before = Array.isArray(data['notes:list']) ? data['notes:list'] : [];
  // keep what the user changed in an imported note since the last import
  const old = new Map(before.filter((n) => n.id.startsWith('nt_')).map((n) => [n.id, n]));
  const fresh = list.map((n) => {
    const prev = old.get(n.id);
    if (prev && prev.updatedAt > prev.createdAt) return prev;
    return { ...n, spaceId: space.id, ...(prev ? { createdAt: prev.createdAt } : {}) };
  });
  const ids = new Set(fresh.map((n) => n.id));
  data['notes:list'] = [...before.filter((n) => !n.id.startsWith('nt_') || (!ids.has(n.id) && n.updatedAt > n.createdAt)), ...fresh];
  doc.exportedAt = new Date().toISOString();

  const size = JSON.stringify(doc).length;
  if (size > 6 * 1024 * 1024) throw new Error(`the workspace would be ${(size / 1048576).toFixed(2)} MB, over the server's 6 MB`);
  const put = await fetch(`${SERVER}/v1/workspace`, { method: 'PUT', headers: auth, body: JSON.stringify({ baseRev: rev, doc, device: 'notion import' }) });
  const out = await put.json().catch(() => ({}));
  if (!put.ok) throw new Error(`write failed: ${put.status} ${out.conflict ? '(the workspace changed meanwhile: run again)' : JSON.stringify(out).slice(0, 200)}`);
  return { rev: out.rev, size, space: space.name, notes: fresh.length };
}

/* ------------------------------------------------------------------- main */

if (UPLOAD) {
  console.log(`uploading ${usedFiles.length} files to ${SERVER}`);
  await uploadAll();
  // links now point at the stored files
  for (const n of notes) n.body = n.body.replace(/file:\/\/([^)\n]+)/g, (w, p) => uploads[p]?.url ?? w);
}

const local = notes.filter((n) => n.body.includes('file://')).length;
const bytes = JSON.stringify(notes).length;
writeFileSync(join(OUT, 'plan.json'), JSON.stringify(notes, null, 1));

const skipCount = new Map();
for (const reason of skipped.values()) skipCount.set(reason, (skipCount.get(reason) ?? 0) + 1);
const lines = [
  `# Notion import`,
  '',
  `- pages in the export: ${[...nodes.values()].filter((n) => n.file).length}, databases: ${[...nodes.values()].filter((n) => n.csv).length}`,
  `- notes to import: **${notes.length}** (${(bytes / 1048576).toFixed(2)} MB of text), top-level pages: ${roots.length}`,
  `- files linked: ${usedFiles.length} (${(usedFiles.reduce((s, [, f]) => s + f.size, 0) / 1048576).toFixed(0)} MB)${UPLOAD ? ', uploaded' : ', not uploaded yet (dry run)'}`,
  `- database rows shown only in their table (no text of their own): ${report.rowsFolded}`,
  `- empty pages left out: ${report.empty.length}`,
  `- links to pages that are not in the export: ${report.missingLinks}`,
  ...[...skipCount].map(([r, c]) => `- left out, ${r}: ${c} pages`),
  local ? `- notes still linking to files on this disk: ${local}` : '',
  report.tooBig.length ? `- files too large to store: ${report.tooBig.join(', ')}` : '',
  '',
  `## Pages that may hold passwords or keys (${report.secrets.length})`,
  '',
  ...report.secrets.map((t) => `- ${t}`),
  '',
  '## Tree (two levels)',
  '',
  ...notes
    .filter((n) => !n.parentId || roots.includes(n.parentId.slice(3)))
    .map((n) => `${n.parentId ? '  ' : ''}- ${n.body.split('\n')[0].replace(/^# /, '')} (${notes.filter((x) => x.parentId === n.id).length})`),
];
writeFileSync(join(OUT, 'report.md'), lines.filter((l) => l !== null).join('\n') + '\n');
console.log(lines.slice(0, 12).filter(Boolean).join('\n'));
console.log(`\nplan: ${join(OUT, 'plan.json')}\nreport: ${join(OUT, 'report.md')}`);

if (WRITE) {
  const res = await writeWorkspace(notes);
  console.log(`\nwritten: ${res.notes} notes in the space "${res.space}", workspace revision ${res.rev} (${(res.size / 1048576).toFixed(2)} MB)`);
}
