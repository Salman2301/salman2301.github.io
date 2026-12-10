import { get } from 'svelte/store';
import { persisted } from '../../core/storage';
import { INBOX_ID } from '../../core/tasks';

export interface Note {
  id: string;
  body: string;
  createdAt: number;
  updatedAt: number;
  pinned?: boolean;
  /** The space the note belongs to; missing means the Inbox. */
  spaceId?: string;
  /** Position in the note list (lower first), set by dragging. */
  order?: number;
  /** When it was archived: archived notes leave the list (the "archived" view shows them) and the calendar. */
  archived?: number;
  /** The note this one sits under in the sidebar tree (a sub-page); missing means top level. */
  parentId?: string;
  /** Comments on passages of the note (Google Docs style), newest last. */
  comments?: NoteComment[];
  /** Its icon in the sidebar: an emoji, or a line icon name like "folder:blue" (see icons.ts). */
  icon?: string;
}

/**
 * A comment on a passage. It is anchored by the passage's text (`quote`):
 * the first place the note still has that text. When the text is edited
 * away the comment stays, shown as detached.
 */
export interface NoteComment {
  id: string;
  quote: string;
  text: string;
  at: number;
  /** Who wrote it: missing for the user, "agent" for an AI agent. */
  by?: string;
  /** When it was resolved; resolved comments leave the note's marks. */
  resolved?: number;
}

const WELCOME = `# Welcome to notes

Notes are written in **markdown** and saved in this browser as you type.

## Cheat sheet

- **bold**, _italic_, \`inline code\`, [a link](https://salman2301.com)
- Lists like this one, and numbered lists:
  1. first
  2. second

- [x] task lists
- [ ] click the mode buttons above: edit, split, preview

> Quotes look like this.

\`\`\`js
const hello = (name) => \`hello \${name}\`;
\`\`\`

| shortcut | does |
| --- | --- |
| Tab | indent |
| Ctrl+B / Ctrl+I | bold / italic |
| Ctrl+Shift+H | ==highlight== |
| Ctrl+Alt+M | comment on the selection |

From any terminal: \`notes new <title>\`, \`notes ls\`, \`notes cat 1\`.
`;

function makeId() {
  return `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

const now = Date.now();
export const notes = persisted<Note[]>('notes:list', [{ id: 'welcome', body: WELCOME, createdAt: now, updatedAt: now }], 300);

export function titleOf(note: Note | undefined): string {
  if (!note) return 'Untitled';
  const line = note.body.split('\n').find((l) => l.trim()) ?? '';
  const clean = line.replace(/^#+\s*/, '').replace(/[*_`>]/g, '').trim();
  return clean.slice(0, 60) || 'Untitled';
}

/**
 * The whole title, for showing (titleOf is cut at 60 characters, and links
 * written as [@note: <title>] match that cut form, so it stays as it is).
 * Long titles are cut by CSS, with an ellipsis.
 */
export function fullTitleOf(note: Note | undefined): string {
  if (!note) return 'Untitled';
  const line = note.body.split('\n').find((l) => l.trim()) ?? '';
  return line.replace(/^#+\s*/, '').replace(/[*_`>]/g, '').trim() || 'Untitled';
}

/**
 * `body` with its title set to `title`: the first line, when that is a
 * heading, gets the new text (keeping its level); otherwise a heading goes
 * on top.
 */
export function withTitle(body: string, title: string): string {
  const t = title.replace(/\s+/g, ' ').trim();
  const lines = body.split('\n');
  const i = lines.findIndex((l) => l.trim());
  const m = i >= 0 ? lines[i].trim().match(/^(#{1,6})(\s|$)/) : null;
  if (m) {
    lines[i] = `${m[1]} ${t}`;
    return lines.join('\n');
  }
  return i < 0 ? `# ${t}\n` : `# ${t}\n\n${body}`;
}

/** Give a note a new title (its first heading line). */
export function renameNote(id: string, title: string) {
  const n = get(notes).find((x) => x.id === id);
  if (n) updateNote(id, withTitle(n.body, title));
}

/**
 * A copy of a note (its text, with " (copy)" after the title, and its icon)
 * in the same space, under the same parent. `body` is the text to copy when
 * the store's is behind (the note open in an editor). The caller puts it in
 * place among its siblings.
 */
export function duplicateNote(id: string, body?: string): Note | undefined {
  const src = get(notes).find((n) => n.id === id);
  if (!src) return undefined;
  const text = body ?? src.body;
  const t = Date.now();
  const note: Note = { id: makeId(), body: withTitle(text, `${fullTitleOf({ ...src, body: text })} (copy)`), createdAt: t, updatedAt: t, order: src.order ?? 0 };
  if (src.spaceId) note.spaceId = src.spaceId;
  if (src.parentId) note.parentId = src.parentId;
  if (src.icon) note.icon = src.icon;
  if (src.archived) note.archived = t;
  notes.update((l) => [note, ...l]);
  return note;
}

export const noteSpace = (n: Note): string => n.spaceId ?? INBOX_ID;

/** Pinned first, then the order set by dragging (new notes start at the top). */
export function sortNotes(list: Note[]): Note[] {
  return [...list].sort(
    (a, b) => Number(!!b.pinned) - Number(!!a.pinned) || (a.order ?? 0) - (b.order ?? 0) || b.updatedAt - a.updatedAt,
  );
}

// Notes saved before ordering existed keep the order they had (newest first).
{
  const list = get(notes);
  if (list.some((n) => typeof n.order !== 'number')) {
    const byRecent = [...list].sort((a, b) => b.updatedAt - a.updatedAt);
    notes.set(list.map((n) => ({ ...n, order: typeof n.order === 'number' ? n.order : byRecent.indexOf(n) })));
  }
}

/**
 * A new note at the top of the list, or, with `parentId`, as the last
 * sub-page of that note (in the parent's space).
 */
export function createNote(body = '', spaceId?: string, parentId?: string): Note {
  const t = Date.now();
  const list = get(notes);
  const parent = parentId ? list.find((n) => n.id === parentId) : undefined;
  const kids = parent ? list.filter((n) => n.parentId === parent.id) : [];
  const order = parent ? Math.max(0, ...kids.map((n) => n.order ?? 0)) + 1 : Math.min(0, ...list.map((n) => n.order ?? 0)) - 1;
  const note: Note = { id: makeId(), body, createdAt: t, updatedAt: t, order };
  const space = parent ? parent.spaceId : spaceId && spaceId !== INBOX_ID ? spaceId : undefined;
  if (space) note.spaceId = space;
  if (parent) note.parentId = parent.id;
  notes.update((l) => [note, ...l]);
  return note;
}

/* ------------------------------------------------------------ the tree */

/** The ids of every note under `id`, at any depth. */
export function descendantIds(id: string, list: Note[] = get(notes)): Set<string> {
  const out = new Set<string>();
  const walk = (pid: string) => {
    for (const n of list) if (n.parentId === pid && !out.has(n.id)) (out.add(n.id), walk(n.id));
  };
  walk(id);
  return out;
}

/** The notes above `id`, top level first. Stops at a loop or a missing parent. */
export function ancestors(id: string, list: Note[] = get(notes)): Note[] {
  const byId = new Map(list.map((n) => [n.id, n] as const));
  const out: Note[] = [];
  const seen = new Set([id]);
  let p = byId.get(id)?.parentId;
  while (p && !seen.has(p) && byId.has(p)) {
    seen.add(p);
    out.unshift(byId.get(p)!);
    p = byId.get(p)!.parentId;
  }
  return out;
}

/**
 * Put a note under another one (or at the top level with no parent). It
 * joins the parent's space, and its sub-pages go with it. Refused when the
 * parent is the note itself or one of its own sub-pages.
 */
export function setParent(id: string, parentId?: string): boolean {
  const list = get(notes);
  if (parentId && (parentId === id || descendantIds(id, list).has(parentId))) return false;
  const parent = parentId ? list.find((n) => n.id === parentId) : undefined;
  if (parentId && !parent) return false;
  const moving = new Set([id, ...descendantIds(id, list)]);
  notes.set(
    list.map((n) => {
      if (n.id === id) return { ...n, parentId: parent?.id, spaceId: parent ? parent.spaceId : n.spaceId };
      if (parent && moving.has(n.id)) return { ...n, spaceId: parent.spaceId };
      return n;
    }),
  );
  return true;
}

/** Move a note, with its sub-pages, to another space. It leaves its parent if that stays behind. */
export function moveNote(id: string, spaceId: string) {
  const space = spaceId === INBOX_ID ? undefined : spaceId;
  const list = get(notes);
  const moving = new Set([id, ...descendantIds(id, list)]);
  const parent = list.find((n) => n.id === list.find((x) => x.id === id)?.parentId);
  const keepParent = !!parent && parent.spaceId === space;
  notes.set(
    list.map((n) => {
      if (!moving.has(n.id)) return n;
      const next = { ...n, spaceId: space };
      if (n.id === id && !keepParent) delete next.parentId;
      return next;
    }),
  );
}

/**
 * Put the notes `ids` in this order (a dragged list). Their slots are the
 * order values they held between them, so notes outside the list (other
 * spaces, filtered out) keep their places.
 */
export function reorderNotes(ids: string[]) {
  const list = get(notes);
  const slots = ids
    .map((id) => list.find((n) => n.id === id)?.order ?? 0)
    .sort((a, b) => a - b);
  // strictly increasing, even if two notes shared a value
  for (let i = 1; i < slots.length; i++) if (slots[i] <= slots[i - 1]) slots[i] = slots[i - 1] + 0.001;
  const next = new Map(ids.map((id, i) => [id, slots[i]] as const));
  notes.set(list.map((n) => (next.has(n.id) ? { ...n, order: next.get(n.id)! } : n)));
}

/**
 * Put notes (in this order, each with its sub-pages) under `parentId`
 * (missing = top level), from `index` on among `siblings`: the parent's
 * children as the list shows them. Reads the store fresh, so it can run
 * right after another change. A note that would land inside itself stays
 * where it is. Returns the ids that moved.
 */
export function placeNotes(
  ids: string[],
  parentId: string | undefined,
  siblings: string[],
  index: number,
  /** Whether a note already sits under `parentId` as the list shows it. A note whose real
   *  parent is hidden (archived, another space) shows at the top level, and moving it
   *  there must not cut it loose from that parent. Default: its saved parent. */
  inPlace: (n: Note) => boolean = (n) => (n.parentId || undefined) === parentId,
): string[] {
  const moved = ids.filter((id) => {
    const n = get(notes).find((x) => x.id === id);
    if (!n || id === parentId) return false;
    return inPlace(n) || setParent(id, parentId);
  });
  if (!moved.length) return moved;
  const sib = siblings.filter((x) => !moved.includes(x));
  sib.splice(Math.max(0, Math.min(index, sib.length)), 0, ...moved);
  reorderNotes(sib);
  return moved;
}

export function updateNote(id: string, body: string) {
  notes.update((list) => list.map((n) => (n.id === id && n.body !== body ? { ...n, body, updatedAt: Date.now() } : n)));
}

/* ------------------------------------------------------------ comments */

function patchComments(id: string, fn: (list: NoteComment[]) => NoteComment[]) {
  notes.update((list) =>
    list.map((n) => {
      if (n.id !== id) return n;
      const next = fn(n.comments ?? []);
      const out: Note = { ...n, comments: next, updatedAt: Date.now() };
      if (!next.length) delete out.comments;
      return out;
    }),
  );
}

/** Comment on a passage of a note. */
export function addComment(noteId: string, quote: string, text: string, by?: string): NoteComment {
  const c: NoteComment = { id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, quote, text, at: Date.now() };
  if (by) c.by = by;
  patchComments(noteId, (list) => [...list, c]);
  return c;
}

export function editComment(noteId: string, commentId: string, text: string) {
  patchComments(noteId, (list) => list.map((c) => (c.id === commentId ? { ...c, text } : c)));
}

/** Resolve a comment, or reopen it. */
export function resolveComment(noteId: string, commentId: string, on = true) {
  patchComments(noteId, (list) =>
    list.map((c) => {
      if (c.id !== commentId) return c;
      const next = { ...c, resolved: on ? Date.now() : undefined };
      if (!on) delete next.resolved;
      return next;
    }),
  );
}

export function deleteComment(noteId: string, commentId: string) {
  patchComments(noteId, (list) => list.filter((c) => c.id !== commentId));
}

/** Delete a note. Its sub-pages move up to take its place. */
export function deleteNote(id: string) {
  notes.update((list) => {
    const gone = list.find((n) => n.id === id);
    return list.filter((n) => n.id !== id).map((n) => (n.parentId === id ? { ...n, parentId: gone?.parentId } : n));
  });
}

/** Archive a note, or bring it back. */
export function setArchived(id: string, on: boolean) {
  notes.update((list) => list.map((n) => (n.id !== id || !!n.archived === on ? n : on ? { ...n, archived: Date.now(), pinned: undefined } : { ...n, archived: undefined })));
}

/* ------------------------------------------------------------ many at once */

/** Of `ids`, the ones none of whose parents are also in `ids` (moving those moves the rest). */
export function topmost(ids: Iterable<string>, list: Note[] = get(notes)): string[] {
  const set = new Set(ids);
  return [...set].filter((id) => !ancestors(id, list).some((a) => set.has(a.id)));
}

/** Give notes an icon; an empty icon takes it away. */
export function setIcon(ids: Iterable<string>, icon: string) {
  const set = new Set(ids);
  notes.update((list) =>
    list.map((n) => {
      if (!set.has(n.id) || (n.icon ?? '') === icon) return n;
      const next = { ...n, icon };
      if (!icon) delete next.icon;
      return next;
    }),
  );
}

/** Pin or unpin notes. */
export function setPinned(ids: Iterable<string>, on: boolean) {
  const set = new Set(ids);
  notes.update((list) => list.map((n) => (set.has(n.id) && !!n.pinned !== on ? { ...n, pinned: on || undefined } : n)));
}

/** Archive notes, or bring them back. */
export function setArchivedMany(ids: Iterable<string>, on: boolean) {
  for (const id of ids) setArchived(id, on);
}

/** Delete notes. The sub-pages of a deleted note that stay move up. */
export function deleteNotes(ids: Iterable<string>) {
  for (const id of ids) deleteNote(id);
}

/** Move notes (with their sub-pages) to a space. */
export function moveNotes(ids: Iterable<string>, spaceId: string) {
  for (const id of topmost(ids)) moveNote(id, spaceId);
}

/**
 * Put notes under a new page titled `title`, which takes the place of the
 * first of them. Returns the new page.
 */
export function groupNotes(ids: string[], title: string, icon?: string): Note | undefined {
  const list = get(notes);
  const top = topmost(ids, list);
  const first = list.find((n) => n.id === top[0]);
  if (!first) return undefined;
  const page = createNote(`# ${title}\n`, first.spaceId, first.parentId);
  notes.update((l) => l.map((n) => (n.id === page.id ? { ...n, order: (first.order ?? 0) - 0.0005, ...(icon ? { icon } : {}) } : n)));
  for (const id of top) setParent(id, page.id);
  return get(notes).find((n) => n.id === page.id);
}

export function togglePin(id: string) {
  notes.update((list) => list.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n)));
}

/** Find a note by 1-based position in the sorted list, or by title prefix. */
export function findNote(query: string): Note | undefined {
  const list = sortNotes(get(notes));
  const n = Number(query);
  if (Number.isInteger(n) && n >= 1) return list[n - 1];
  const q = query.toLowerCase();
  return list.find((x) => titleOf(x).toLowerCase().startsWith(q)) ?? list.find((x) => titleOf(x).toLowerCase().includes(q));
}

export function timeAgo(ts: number): string {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return d < 30 ? `${d}d ago` : new Date(ts).toLocaleDateString();
}
