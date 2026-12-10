<script module lang="ts">
  /** Selection, its anchor and the search per pane, so they survive the list
   *  moving between docked and overlay (which mounts it anew). */
  const kept = new Map<string, { selected: Set<string>; search: string; anchor: { key: string; base: Set<string> } | null }>();
</script>

<script lang="ts">
  // The notes sidebar, built from UI SDK parts: a Tree per section (in a
  // Collapsible), a row Menu, an icon Popover, a bulk Toolbar and an
  // AlertDialog to confirm deletes. Selection is kept here, over every
  // section, so Shift+click ranges follow what the list shows.
  import { onDestroy, tick, untrack } from 'svelte';
  import { bindDrag, bindDragPreview, bindHold, createAutoScroll, dragThreshold, type DragPreview } from '@ui-sdk/core';
  import { AlertDialog, AlertDialogBackdrop, AlertDialogClose, AlertDialogContent, AlertDialogDescription, AlertDialogTitle, createConfirm } from '@ui-sdk/svelte/alert-dialog';
  import type { DialogContentState } from '@ui-sdk/svelte/dialog';
  import { Button } from '@ui-sdk/svelte/button';
  import { Checkbox, CheckboxIndicator } from '@ui-sdk/svelte/checkbox';
  import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/svelte/collapsible';
  import { Input, InputClear, InputGroup } from '@ui-sdk/svelte/input';
  import { Menu, MenuContent, MenuItem, MenuSeparator, MenuSub, MenuSubContent, MenuSubTrigger, createMenuController, type MenuContentState } from '@ui-sdk/svelte/menu';
  import { Popover, PopoverContent, PopoverTitle, createPopoverController, type PopoverContentState } from '@ui-sdk/svelte/popover';
  import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ui-sdk/svelte/select';
  import { Toolbar, ToolbarButton } from '@ui-sdk/svelte/toolbar';
  import { Tooltip, TooltipContent, createTooltipController, type TooltipContentState } from '@ui-sdk/svelte/tooltip';
  import { Tree, TreeGroup, TreeItem, TreeItemIndicator, TreeItemLabel } from '@ui-sdk/svelte/tree';
  import { isTouch } from '../../core/device';
  import { projects, tasks } from '../../core/tasks';
  import IconPicker from './IconPicker.svelte';
  import NoteIcon from './NoteIcon.svelte';
  import TipButton from './TipButton.svelte';
  import { deleteNotes, descendantIds, groupNotes, moveNotes, placeNotes, reorderNotes, setArchivedMany, setIcon, setPinned, timeAgo, titleOf, topmost, type Note } from './store';

  interface Props {
    /** The notes of this view (the space's notes, or its archived ones), sorted. */
    list?: Note[];
    /** Every note, to name a search result's parent. */
    all?: Note[];
    currentId?: string;
    expanded?: Set<string>;
    closed?: string[];
    showArchived?: boolean;
    archivedCount?: number;
    overlay?: boolean;
    /** Keeps the selection and search when the list is mounted anew (the pane's id). */
    stateKey?: string;
    /** Open a note; `focusEditor` false keeps focus in the list. */
    onOpen?: (id: string, focusEditor?: boolean) => void;
    onNew?: (parentId?: string) => void;
    onExpand?: (ids: Iterable<string>, on: boolean) => void;
    onSections?: (closed: string[]) => void;
    onImport?: () => void;
    onArchivedView?: (on: boolean) => void;
    /** Close the list shown over the editor (overlay only). */
    onClose?: () => void;
  }
  let {
    list = [],
    all = [],
    currentId = undefined,
    expanded = new Set(),
    closed = ['tasks'],
    showArchived = false,
    archivedCount = 0,
    overlay = false,
    stateKey = undefined,
    onOpen = () => {},
    onNew = () => {},
    onExpand = () => {},
    onSections = () => {},
    onImport = () => {},
    onArchivedView = () => {},
    onClose = () => {},
  }: Props = $props();

  const touch = isTouch();
  // read once and dropped: it is only for this remount, and a closed pane leaves nothing behind
  const saved = untrack(() => {
    const s = stateKey ? kept.get(stateKey) : undefined;
    if (stateKey) kept.delete(stateKey);
    return s;
  });
  let search = $state(saved?.search ?? '');
  let sideEl = $state<HTMLElement>();
  // Popups render into the notes root, outside the Resizable: in place, a press
  // on a popup near the list's edge would start a resize (the edge's hit test
  // takes presses on anything inside the group).
  const popupRoot = $derived(sideEl?.closest('.notes') ?? undefined);

  /* ------------------------------------------------------------ what shows */

  interface Row {
    /** `<section>:<note id>`: a note can show in two sections. */
    key: string;
    note: Note;
    meta?: string;
  }
  interface Section {
    id: string;
    label: string;
    /** Top-level notes, in order. */
    roots: { note: Note; meta?: string }[];
    /** The rows that show (open branches only), in order. */
    rows: Row[];
    /** Every note in it, collapsed ones too. */
    ids: Set<string>;
    count: number;
    tree: boolean;
  }

  const byId = $derived(new Map(all.map((n) => [n.id, n] as const)));
  const taskNoteIds = $derived(new Set($tasks.map((t) => t.noteId).filter(Boolean) as string[]));
  const searching = $derived(!!search.trim());
  const parentKey = $derived(treeParents(list));
  const kidsOf = $derived(childrenOf(list, parentKey));
  const sections = $derived(searching ? searchSections(list, search) : buildSections(list, kidsOf, expanded, taskNoteIds, showArchived));
  const visible = $derived(sections.flatMap((s) => (closed.includes(s.id) ? [] : s.rows)));
  const expandedList = $derived([...expanded]);
  const visibleIds = $derived(new Set(visible.map((r) => r.note.id)));
  /** Every listed note in Pages-tree order (depth first, collapsed branches too). */
  const treeOrder = $derived.by(() => {
    const out: string[] = [];
    const walk = (p: string) => {
      for (const n of kidsOf.get(p) ?? []) {
        out.push(n.id);
        walk(n.id);
      }
    };
    walk('');
    return out;
  });

  /** Each note's parent in the tree: its parentId when that note is listed too, else '' (top level). */
  function treeParents(notes: Note[]): Map<string, string> {
    const ids = new Map(notes.map((n) => [n.id, n] as const));
    const out = new Map<string, string>();
    for (const n of notes) {
      let p = n.parentId && ids.has(n.parentId) ? n.parentId : '';
      // a loop of parents (never made here, but data can come from anywhere) breaks at the notes in it
      const seen = new Set<string>();
      for (let up = p; up && ids.has(up) && !seen.has(up); up = ids.get(up)?.parentId ?? '') {
        if (up === n.id) {
          p = '';
          break;
        }
        seen.add(up);
      }
      out.set(n.id, p);
    }
    return out;
  }

  function childrenOf(notes: Note[], parents: Map<string, string>): Map<string, Note[]> {
    const kids = new Map<string, Note[]>();
    for (const n of notes) {
      const p = parents.get(n.id) ?? '';
      if (!kids.has(p)) kids.set(p, []);
      kids.get(p)!.push(n);
    }
    return kids;
  }

  function treeSection(id: string, label: string, roots: Note[], kids: Map<string, Note[]>, open: Set<string>, count: number): Section {
    const rows: Row[] = [];
    const ids = new Set<string>();
    const walk = (n: Note, shown: boolean) => {
      ids.add(n.id);
      if (shown) rows.push({ key: `${id}:${n.id}`, note: n });
      for (const c of kids.get(n.id) ?? []) walk(c, shown && open.has(n.id));
    };
    for (const n of roots) walk(n, true);
    return { id, label, roots: roots.map((note) => ({ note })), rows, ids, count, tree: true };
  }

  function flatSection(id: string, label: string, items: { note: Note; meta?: string }[], count: number): Section {
    return {
      id,
      label,
      roots: items,
      rows: items.map(({ note, meta }) => ({ key: `${id}:${note.id}`, note, meta })),
      ids: new Set(items.map((i) => i.note.id)),
      count,
      tree: false,
    };
  }

  function buildSections(notes: Note[], kids: Map<string, Note[]>, open: Set<string>, taskIds: Set<string>, archived: boolean): Section[] {
    const top = kids.get('') ?? [];
    if (archived) return [treeSection('archived', 'Archived', top, kids, open, notes.length)];
    // task notes at the top level fold into a group of their own; nested ones stay where they were put
    const loose = top.filter((n) => taskIds.has(n.id));
    const looseIds = new Set(loose.map((n) => n.id));
    const out: Section[] = [];
    const pinned = notes.filter((n) => n.pinned);
    if (pinned.length) out.push(flatSection('pinned', 'Pinned', pinned.map((note) => ({ note })), pinned.length));
    if (notes.length > 8) {
      const recent = notes
        .filter((n) => !n.pinned && !looseIds.has(n.id))
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 4);
      out.push(flatSection('recent', 'Recent', recent.map((note) => ({ note, meta: timeAgo(note.updatedAt) })), 0));
    }
    out.push(treeSection('pages', 'Pages', top.filter((n) => !looseIds.has(n.id)), kids, open, notes.length - loose.length));
    if (loose.length) {
      const sorted = [...loose].sort((a, b) => b.updatedAt - a.updatedAt);
      out.push(flatSection('tasks', 'Task notes', sorted.map((note) => ({ note })), loose.length));
    }
    return out;
  }

  function searchSections(notes: Note[], q: string): Section[] {
    const s = q.trim().toLowerCase();
    const hits = notes.filter((n) => n.body.toLowerCase().includes(s));
    // title matches first
    hits.sort((a, b) => Number(titleOf(b).toLowerCase().includes(s)) - Number(titleOf(a).toLowerCase().includes(s)));
    const items = hits.map((note) => {
      const p = note.parentId ? byId.get(note.parentId) : undefined;
      return { note, meta: `${p ? `in ${titleOf(p)} · ` : ''}${timeAgo(note.updatedAt)}` };
    });
    return [flatSection('search', `${hits.length} found`, items, 0)];
  }

  function setSection(id: string, open: boolean) {
    const isClosed = closed.includes(id);
    if (open === !isClosed) return;
    onSections(open ? closed.filter((x) => x !== id) : [...closed, id]);
  }

  /** The Tree reports the branches it wants open; the pane config keeps them. */
  function onTreeExpanded(sec: Section, next: string[]) {
    const before = new Set(expandedList.filter((id) => sec.ids.has(id)));
    const after = new Set(next);
    const add = [...after].filter((id) => !before.has(id));
    const remove = [...before].filter((id) => !after.has(id));
    if (add.length) onExpand(add, true);
    if (remove.length) onExpand(remove, false);
  }

  /* ------------------------------------------------------------ selection */

  // Click opens a note and starts a range there. Mod+click (or the box)
  // toggles one, Shift+click selects from the range's start to here in the
  // order the list shows, across sections. With notes selected, the bar at
  // the bottom acts on all of them.
  let selected = $state.raw(saved?.selected ?? new Set<string>());
  /** Where a Shift range starts, and what was selected besides it then. */
  let anchor: { key: string; base: Set<string> } | null = saved?.anchor ?? null;
  onDestroy(() => {
    if (stateKey) kept.set(stateKey, { selected, search, anchor });
  });

  // Only what shows stays selected: a search, a collapsed branch or section
  // drops the notes it hides, so a bulk action never reaches unseen notes.
  $effect(() => {
    if ([...selected].some((id) => !visibleIds.has(id))) selected = new Set([...selected].filter((id) => visibleIds.has(id)));
  });
  const selectedNotes = $derived(list.filter((n) => selected.has(n.id)));
  const allPinned = $derived(selectedNotes.length > 0 && selectedNotes.every((n) => n.pinned));

  function toggleSelect(id: string, key: string) {
    const next = new Set(selected);
    next.has(id) ? next.delete(id) : next.add(id);
    selected = next;
    const base = new Set(next);
    base.delete(id);
    anchor = { key, base };
  }

  /** Finder: click a note, then Cmd-click another, and both are selected. With
   *  nothing selected yet, a Mod+click first takes in the open note's row the
   *  last plain click (or arrow key) left the range anchor on. */
  function seedFromAnchor(key: string) {
    if (selected.size || !anchor || anchor.key === key) return;
    const at = visible.find((r) => r.key === anchor!.key);
    if (at && at.note.id === currentId) selected = new Set([at.note.id]);
  }

  function selectRange(toKey: string) {
    const keys = visible.map((r) => r.key);
    const to = keys.indexOf(toKey);
    if (to < 0) return;
    if (!anchor || keys.indexOf(anchor.key) < 0) {
      // from the open note's row nearest to this one, else just this one
      const at = keys.map((k, i) => (currentId && visible[i].note.id === currentId ? i : -1)).filter((i) => i >= 0);
      const from = at.sort((a, b) => Math.abs(a - to) - Math.abs(b - to))[0];
      if (from === undefined) return toggleSelect(visible[to].note.id, toKey);
      anchor = { key: keys[from], base: new Set(selected) };
    }
    const from = keys.indexOf(anchor.key);
    const [a, b] = from < to ? [from, to] : [to, from];
    selected = new Set([...anchor.base, ...visible.slice(a, b + 1).map((r) => r.note.id)]);
  }

  function clearSelection() {
    selected = new Set();
    anchor = null;
  }

  const rowEl = (key: string) => sideEl?.querySelector<HTMLElement>(`[data-row="${CSS.escape(key)}"]`) ?? null;
  const focusRow = (key: string) => tick().then(() => rowEl(key)?.focus());
  /** A click or key on a nested row reaches its parents' items too. */
  const own = (e: Event) => (e.target as Element | null)?.closest('[role="treeitem"]') === e.currentTarget;

  function rowClick(e: MouseEvent, key: string, n: Note) {
    if (e.defaultPrevented || !own(e)) return;
    // the Tree's own press would toggle the row; this list opens it instead
    e.preventDefault();
    if ((e.target as Element).closest('button')) return; // a button in the row did its own thing
    if (held?.key === key && performance.now() - held.at < 1000) {
      held = null; // the click that ends a long press, which already selected
      return;
    }
    activate(e, key, n, e.currentTarget as HTMLElement);
  }

  /** A click on a row (or a drag that ended back on the row it started from). */
  function activate(e: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }, key: string, n: Note, item: HTMLElement | null) {
    item?.focus({ preventScroll: true });
    if (e.shiftKey) selectRange(key);
    else if (e.metaKey || e.ctrlKey) {
      seedFromAnchor(key);
      toggleSelect(n.id, key);
    } else if (touch && selected.size) toggleSelect(n.id, key);
    else {
      clearSelection();
      anchor = { key, base: new Set() };
      onOpen(n.id, false);
    }
  }

  function boxClick(e: MouseEvent, key: string, n: Note) {
    // block the checkbox's own toggle and the Tree's press on purpose: the selection set is the state
    e.preventDefault();
    if (e.shiftKey) selectRange(key);
    else toggleSelect(n.id, key);
  }

  function rowKey(e: KeyboardEvent, sec: Section, row: Row) {
    if (!own(e)) return;
    const id = row.note.id;
    const mod = e.metaKey || e.ctrlKey;
    const claim = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (mod && e.shiftKey && e.key.startsWith('Arrow')) {
      claim();
      if (sec.tree && !searching) moveByKey(e.key, row);
      return;
    }
    const at = visible.findIndex((r) => r.key === row.key);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      // across sections too, which one Tree each can't do
      const next = visible[at + (e.key === 'ArrowDown' ? 1 : -1)];
      claim();
      if (!next) return;
      if (e.shiftKey) {
        if (!anchor || !visible.some((r) => r.key === anchor!.key)) anchor = { key: row.key, base: new Set(selected) };
        selectRange(next.key);
      } else {
        // a plain arrow moves where the next Shift range starts, as in Finder
        anchor = { key: next.key, base: new Set(selected) };
      }
      focusRow(next.key);
    } else if (e.key === ' ') {
      claim();
      if (e.shiftKey) selectRange(row.key);
      else toggleSelect(id, row.key);
    } else if (e.key === 'Enter' && !mod) {
      claim();
      anchor = { key: row.key, base: new Set() };
      onOpen(id);
    } else if (mod && e.key.toLowerCase() === 'a') {
      claim();
      selected = new Set(visible.map((r) => r.note.id));
    } else if (e.key === 'Escape' && selected.size) {
      claim();
      clearSelection();
    } else if (e.key === 'Delete' || (e.key === 'Backspace' && (mod || selected.size))) {
      claim();
      askDelete(selected.size ? [...selected] : [id]);
    } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      claim();
      const r = (e.currentTarget as HTMLElement).querySelector('[data-slot="tree-label"]')?.getBoundingClientRect();
      openRowMenu(id, row.key, r ? { x: r.left + 24, y: r.bottom } : undefined);
    }
  }

  /** Touch: a long press selects (and a tap toggles while something is selected). */
  let held: { key: string; at: number } | null = null;
  const holdToSelect = (id: string, key: string) => (el: HTMLElement) =>
    touch
      ? bindHold(el, {
          delay: 450,
          keys: [],
          onPress: ({ input }) => input === 'touch',
          onHold: () => {
            held = { key, at: performance.now() };
            toggleSelect(id, key);
          },
        })
      : undefined;

  /* ------------------------------------------------------------ moving */

  /** The notes sharing a tree parent ('' = top level), in order. */
  const siblingsOf = (parent: string) => list.filter((n) => (parentKey.get(n.id) ?? '') === parent).map((n) => n.id);

  type Zone = 'before' | 'after' | 'inside';

  /** What screen readers hear after a move. */
  let announce = $state('');

  function place(ids: string[], targetId: string, zone: Zone) {
    const what = ids.length > 1 ? `${ids.length} notes` : titleOf(byId.get(ids[0]));
    const where = `${zone === 'inside' ? 'into' : zone} ${titleOf(byId.get(targetId))}`;
    // a note is in place when the list shows it under that parent: one whose real
    // parent is hidden (archived, another space) shows at the top level, and must
    // keep that parent when it moves among the top-level rows
    const inPlace = (parent: string) => (n: Note) => (parentKey.get(n.id) ?? '') === parent;
    if (zone === 'inside') {
      const moved = placeNotes(ids, targetId, siblingsOf(targetId), Infinity, inPlace(targetId));
      if (moved.length && !expanded.has(targetId)) onExpand([targetId], true);
      announce = moved.length ? `Moved ${what} ${where}` : '';
      return;
    }
    const parent = parentKey.get(targetId) ?? '';
    const sib = siblingsOf(parent).filter((x) => !ids.includes(x));
    placeNotes(ids, parent || undefined, sib, sib.indexOf(targetId) + (zone === 'after' ? 1 : 0), inPlace(parent));
    announce = `Moved ${what} ${where}`;
  }

  /** Mod+Shift+arrows: up and down among its siblings, right under the one above, left out of its parent. */
  function moveByKey(key: string, row: Row) {
    const id = row.note.id;
    const parent = parentKey.get(id) ?? '';
    const sib = siblingsOf(parent);
    const i = sib.indexOf(id);
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      const j = i + (key === 'ArrowUp' ? -1 : 1);
      if (i < 0 || j < 0 || j >= sib.length) return;
      [sib[i], sib[j]] = [sib[j], sib[i]];
      reorderNotes(sib);
      announce = `Moved ${titleOf(row.note)} ${key === 'ArrowUp' ? 'up' : 'down'}`;
    } else if (key === 'ArrowRight') {
      if (i < 1) return;
      place([id], sib[i - 1], 'inside');
    } else if (key === 'ArrowLeft') {
      if (!parent) return;
      place([id], parent, 'after');
    }
    focusRow(row.key);
  }

  // Dragging a row: UI SDK's bindDrag follows the pointer (a press that
  // doesn't move stays a click), bindDragPreview carries a copy of the row
  // and createAutoScroll scrolls the list near its edges. The top or bottom
  // of a row puts the notes before or after it, the middle inside it.
  // Dragging a selected note moves the whole selection.
  let drag = $state.raw<{ ids: string[]; blocked: Set<string> } | null>(null);
  let drop = $state.raw<{ id: string; zone: Zone } | null>(null);

  /** A row press must move this far to become a drag: more than UI SDK's 3px
   *  default, so a hand that slips a little while clicking still clicks. */
  const ROW_DRAG = 6;

  function startDrag(e: PointerEvent, n: Note, key: string) {
    if (searching || e.button !== 0 || e.pointerType === 'touch') return;
    if ((e.target as Element).closest('button, [data-slot="tree-indicator"]')) return;
    const el = e.currentTarget as HTMLElement;
    let preview: DragPreview | undefined;
    let scroll: ReturnType<typeof createAutoScroll> | undefined;
    let last = { x: e.clientX, y: e.clientY };
    const item = el.closest<HTMLElement>('[role="treeitem"]');
    bindDrag(el, e, {
      threshold: Math.max(dragThreshold, ROW_DRAG),
      cancelOnEscape: true,
      onStart: () => {
        // in the order of the Pages tree (not of the list, where Recent and Pinned repeat notes)
        const ids = selected.has(n.id) ? topmost(selected, all).sort((a, b) => treeOrder.indexOf(a) - treeOrder.indexOf(b)) : [n.id];
        drag = { ids, blocked: new Set(ids.flatMap((id) => [id, ...descendantIds(id, all)])) };
        preview = bindDragPreview(el, { x: e.clientX, y: e.clientY });
        // a chip just below and right of the pointer, clear of the row it points at
        Object.assign(preview.el.style, { left: `${e.clientX + 18}px`, top: `${e.clientY + 16}px` });
        if (ids.length > 1) preview.el.dataset.count = String(ids.length);
        scroll = createAutoScroll({ edge: 32, speed: 12, onScroll: () => hit(last.x, last.y), ignore: () => preview?.el });
      },
      onMove: ({ x, y }) => {
        last = { x, y };
        preview?.move(x, y);
        scroll?.update(x, y);
        hit(x, y);
      },
      onEnd: (end, canceled) => {
        preview?.remove();
        scroll?.stop();
        const started = !!drag;
        if (!canceled && drag && drop) place(drag.ids, drop.id, drop.zone);
        // a drag that came back to the row it left (and dropped nowhere) was a
        // shaky click: do what the click would have, as UI SDK swallows it
        else if (!canceled && started && document.elementFromPoint(end.clientX, end.clientY)?.closest('[data-slot="tree-label"]') === el) activate(end, key, n, item);
        drag = null;
        drop = null;
      },
    });
  }

  function hit(x: number, y: number) {
    const target = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop-target]');
    const id = target?.dataset.id;
    if (!target || !id || !sideEl?.contains(target) || drag?.blocked.has(id)) {
      drop = null;
      return;
    }
    const r = target.getBoundingClientRect();
    const f = (y - r.top) / r.height;
    drop = resolveDrop(id, f < 0.3 ? 'before' : f > 0.7 ? 'after' : 'inside');
  }

  /** Where a drop really lands, so the line shows that place. */
  function resolveDrop(id: string, zone: Zone): { id: string; zone: Zone } {
    if (zone === 'inside' || !drag) return { id, zone };
    const ids = drag.ids;
    // under an open page with sub-pages, "below it" is above its first sub-page
    const kids = (kidsOf.get(id) ?? []).filter((k) => !ids.includes(k.id));
    if (zone === 'after' && expanded.has(id) && (kidsOf.get(id) ?? []).length) {
      if (!kids.length) return { id, zone: 'inside' };
      id = kids[0].id;
      zone = 'before';
    }
    // pinned notes always sort first among their siblings, so a drop can't cross
    // that edge. A mix of pinned and not: the line shows where the unpinned ones
    // land (below the pinned block); the pinned ones go to the end of that block.
    const pinned = ids.map((i) => !!byId.get(i)?.pinned);
    const allPinnedDrag = pinned.every(Boolean);
    const sib = siblingsOf(parentKey.get(id) ?? '').filter((x) => !ids.includes(x));
    const P = sib.filter((x) => byId.get(x)?.pinned).length;
    let pos = sib.indexOf(id) + (zone === 'after' ? 1 : 0);
    pos = allPinnedDrag ? Math.min(pos, P) : Math.max(pos, P);
    return pos < sib.length ? { id: sib[pos], zone: 'before' } : { id: sib[sib.length - 1], zone: 'after' };
  }

  /* ------------------------------------------------------------ actions */

  const confirmDelete = createConfirm<{ count: number; title: string; names: string; kids: boolean }>();

  async function askDelete(ids: string[]) {
    if (!ids.length) return;
    const titles = ids.map((id) => `“${titleOf(byId.get(id))}”`);
    const names = titles.length > 3 ? `${titles.slice(0, 3).join(', ')} and ${titles.length - 3} more` : titles.join(', ');
    const kids = all.some((n) => n.parentId && ids.includes(n.parentId) && !ids.includes(n.id));
    const ok = await confirmDelete({ count: ids.length, title: titleOf(byId.get(ids[0])), names, kids });
    if (!ok) return;
    deleteNotes(ids);
    clearSelection();
  }

  /** A row's menu acts on the whole selection when the row is part of it. */
  const targets = (id: string) => (selected.has(id) && selected.size > 1 ? [...selected] : [id]);

  // One menu and one icon popover serve every row: they open from code with
  // the row as the anchor (a trigger per row would all share one open state).
  const rowMenu = createMenuController<string>();
  const iconPop = createPopoverController<{ ids: string[]; value?: string }>();
  const groupPop = createPopoverController();
  const tip = createTooltipController<string>();
  let groupName = $state('');
  /** The row the menu or the icon popover is open for. */
  let menuFor = $state.raw<{ id: string; key: string } | null>(null);
  let menuOpen = $state(false);
  let iconFor = $state<string | null>(null);
  let iconOpen = $state(false);

  function openRowMenu(id: string, key: string, at?: HTMLElement | { x: number; y: number }) {
    menuFor = { id, key };
    rowMenu.open({ payload: id, anchor: at });
  }

  function onMenuOpen(open: boolean) {
    menuOpen = open;
    if (open || !menuFor) return;
    // Esc or an outside press: back to the row, unless an action moved focus on
    const key = menuFor.key;
    setTimeout(() => {
      const a = document.activeElement;
      if (!a || a === document.body || a.closest('[data-slot="menu-content"]')) rowEl(key)?.focus({ preventScroll: true });
    }, 0);
  }

  /** Which side of its anchor the icon popover opens on: decided once, at open
   *  time, by the room left in the notes pane (not the window, which would let
   *  it run over the status bar), so it never jumps while it is open. */
  let iconSide = $state<'top' | 'bottom'>('bottom');
  const ICON_POP_H = 320;

  function openIcon(key: string | null, payload: { ids: string[]; value?: string }, at: HTMLElement | undefined) {
    iconFor = key;
    const r = at?.getBoundingClientRect();
    const pane = (popupRoot as HTMLElement | undefined)?.getBoundingClientRect();
    if (r && pane) iconSide = pane.bottom - r.bottom >= ICON_POP_H || pane.bottom - r.bottom >= r.top - pane.top ? 'bottom' : 'top';
    iconPop.open({ payload, anchor: at });
  }

  function onRowMenu(e: MouseEvent, id: string, key: string) {
    if (!own(e)) return;
    e.preventDefault();
    if (touch) return; // a long press selects on touch
    openRowMenu(id, key, { x: e.clientX, y: e.clientY });
  }

  async function runRowAction(action: string, at: { id: string; key: string } | null) {
    if (!at) return;
    const { id, key } = at;
    const n = byId.get(id);
    const ids = targets(id);
    if (action === 'open') onOpen(id);
    else if (action === 'sub') onNew(id);
    else if (action === 'icon') {
      await tick();
      // the row the menu was opened on: a note can show in two sections
      const anchorEl = rowEl(key)?.querySelector<HTMLElement>(':scope > [data-slot="tree-label"] .ico') ?? undefined;
      openIcon(key, { ids, value: ids.length === 1 ? n?.icon : undefined }, anchorEl);
    } else if (action === 'pin') setPinned(ids, !n?.pinned);
    else if (action === 'archive') {
      setArchivedMany(ids, !showArchived);
      clearSelection();
    } else if (action === 'delete') askDelete(ids);
    else if (action.startsWith('move:')) {
      moveNotes(ids, action.slice(5));
      clearSelection();
    }
  }

  function bulkMove(spaceId: string) {
    moveNotes([...selected], spaceId);
    clearSelection();
  }

  function bulkArchive() {
    setArchivedMany([...selected], !showArchived);
    clearSelection();
  }

  function finishGroup(e: SubmitEvent) {
    e.preventDefault();
    const name = groupName.trim();
    if (!name) return;
    // in list order, so the new page takes the place of the first of them
    const page = groupNotes(list.map((n) => n.id).filter((id) => selected.has(id)), name, 'folder');
    groupPop.close();
    clearSelection();
    if (page) {
      onExpand([page.id], true);
      onOpen(page.id);
    }
  }

  function onSearchKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' && visible[0]) {
      e.preventDefault();
      focusRow(visible[0].key);
    } else if (e.key === 'Enter' && searching && visible[0]) {
      onOpen(visible[0].note.id);
    }
  }

  const ICON = {
    move: 'M5 12h14M13 6l6 6-6 6',
    group: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    icon: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01',
    pin: 'M12 17v4M8 3h8l-1 6 3 4H6l3-4z',
    archive: 'M3 4h18v4H3zM5 8v11h14V8M10 12h4',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  };
</script>

{#snippet rowItem(sec: Section, n: Note, depth: number, meta: string | undefined)}
  {@const kids = sec.tree ? (kidsOf.get(n.id) ?? []) : []}
  {@const key = `${sec.id}:${n.id}`}
  {@const row = { key, note: n, meta }}
  {@const title = titleOf(n)}
  <TreeItem
    value={n.id}
    label={title}
    data-row={key}
    data-id={n.id}
    data-drop-after={sec.tree && drop?.id === n.id && drop.zone === 'after' ? '' : undefined}
    style="--depth:{depth}"
    onclick={(e: MouseEvent) => rowClick(e, key, n)}
    onkeydown={(e: KeyboardEvent) => rowKey(e, sec, row)}
    oncontextmenu={(e: MouseEvent) => onRowMenu(e, n.id, key)}
  >
    <!-- The buttons in a row are for the pointer and hidden from screen
         readers: the item itself says whether it is selected, and the menu
         (context-menu key, Shift+F10) has every action. -->
    <TreeItemLabel
      class="row"
      title="{title} · {timeAgo(n.updatedAt)}{kids.length ? ` · ${kids.length} sub-page${kids.length === 1 ? '' : 's'}` : ''}"
      data-id={n.id}
      data-drop-target={sec.tree && !searching ? '' : undefined}
      data-drop={drop?.id === n.id && sec.tree && drop.zone !== 'after' ? drop.zone : undefined}
      data-dragging={drag?.ids.includes(n.id) ? '' : undefined}
      data-menu-open={(menuOpen && menuFor?.key === key) || (iconOpen && iconFor === key) ? '' : undefined}
      style="--depth:{depth}"
      onpointerdown={(e: PointerEvent) => sec.tree && startDrag(e, n, key)}
      {@attach holdToSelect(n.id, key)}
    >
      <Checkbox class="box" aria-label="Select {title}" checked={selected.has(n.id)} onclick={(e: MouseEvent) => boxClick(e, key, n)}>
        <!-- the row is the tab stop; the box is for the pointer (Space selects from the keyboard) -->
        {#snippet render({ props, state, children })}
          <button {...props} tabindex="-1" aria-hidden="true">{@render children?.(state)}</button>
        {/snippet}
        <CheckboxIndicator class="box-ind" />
      </Checkbox>
      <!-- every section keeps the twisty's column, so top-level icons line up down the list -->
      {#if kids.length}
        <TreeItemIndicator class="tw"><svg viewBox="0 0 16 16"><path d="M6 4l4 4-4 4" /></svg></TreeItemIndicator>
      {:else}
        <span class="tw" aria-hidden="true"></span>
      {/if}
      <Button
        class="ico"
        tabindex={-1}
        aria-hidden="true"
        title="Change the icon"
        data-open={iconOpen && iconFor === key ? '' : undefined}
        onclick={(e: MouseEvent) => openIcon(key, { ids: targets(n.id), value: targets(n.id).length === 1 ? n.icon : undefined }, e.currentTarget as HTMLElement)}
      >
        <NoteIcon icon={n.icon} fallback={taskNoteIds.has(n.id) ? 'check' : 'file'} />
      </Button>
      <span class="t">{title}</span>
      {#if meta}<span class="m">{meta}</span>{:else if kids.length && !expanded.has(n.id)}<span class="m">{kids.length}</span>{/if}
      {#if sec.tree && !showArchived && !searching}
        <Button class="add" tabindex={-1} aria-hidden="true" title="Add a sub-page" onclick={() => onNew(n.id)}>+</Button>
      {/if}
      <Button
        class="more"
        tabindex={-1}
        aria-hidden="true"
        title="More"
        data-open={menuOpen && menuFor?.key === key ? '' : undefined}
        onclick={(e: MouseEvent) => openRowMenu(n.id, key, e.currentTarget as HTMLElement)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h.01M12 12h.01M18 12h.01" /></svg>
      </Button>
    </TreeItemLabel>
    {#if kids.length}
      <TreeGroup class="kids">
        {#each kids as k (k.id)}{@render rowItem(sec, k, depth + 1, undefined)}{/each}
      </TreeGroup>
    {/if}
  </TreeItem>
{/snippet}

<aside class="side" class:overlay class:selecting={selected.size > 0} class:touch class:dragging={!!drag} aria-label="Notes" bind:this={sideEl}>
  <div class="side-head">
    <InputGroup class="search">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
      <Input class="search-input" placeholder="Search notes" bind:value={search} onkeydown={onSearchKey} aria-label="Search notes" spellcheck="false" />
      <InputClear class="search-clear" aria-label="Clear the search">×</InputClear>
    </InputGroup>
    <Button class="new" title="New page" onclick={() => onNew()}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>New
    </Button>
    {#if overlay}<Button class="close" title="Close the list (Esc)" aria-label="Close the note list" onclick={onClose}>×</Button>{/if}
  </div>

  <div class="list">
    {#each sections as sec (sec.id)}
      <Collapsible class="sec-wrap" open={!closed.includes(sec.id)} onOpenChange={(open) => setSection(sec.id, open)}>
        {#if sections.length > 1 || sec.id === 'search' || sec.id === 'archived'}
          <div class="sec-head">
            <CollapsibleTrigger class="sec">
              <svg class="caret" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4l4 4-4 4" /></svg>
              <span class="sec-label">{sec.label}</span>
              {#if sec.count}<span class="n">{sec.count}</span>{/if}
            </CollapsibleTrigger>
            {#if sec.id === 'pages'}<Button class="sec-add" title="New page" aria-label="New page" onclick={() => onNew()}>+</Button>{/if}
          </div>
        {/if}
        <CollapsiblePanel class="sec-panel">
          {#if sec.rows.length}
            <Tree
              class="{sec.tree ? 'tree pages' : 'tree flat'} in-{sec.id}"
              aria-label={sec.label}
              mode="multiple"
              expandOnPress={false}
              value={[...selected].filter((id) => sec.ids.has(id))}
              onValueChange={(_v, d) => d.cancel()}
              expanded={sec.tree ? expandedList.filter((id) => sec.ids.has(id)) : []}
              onExpandedChange={(next) => sec.tree && onTreeExpanded(sec, next)}
              current={currentId && sec.ids.has(currentId) ? currentId : null}
            >
              {#each sec.roots as r (r.note.id)}{@render rowItem(sec, r.note, 0, r.meta)}{/each}
            </Tree>
          {:else}
            <p class="empty">
              {#if searching}no matches{:else if showArchived}nothing archived here{:else}
                no pages yet. <Button class="link" onclick={() => onNew()}>Write one</Button>
              {/if}
            </p>
          {/if}
        </CollapsiblePanel>
      </Collapsible>
    {/each}
  </div>

  {#if selected.size}
    <div class="bulk">
      <div class="bulk-top">
        <span class="c">{selected.size} selected</span>
        <Button class="x" title="Clear the selection (Esc)" onclick={clearSelection}>Clear</Button>
      </div>
      <Toolbar class="acts" aria-label="Selected notes">
        <Select container={popupRoot} items={$projects.map((p) => ({ value: p.id, label: p.name }))} value={null} placeholder="Move to…" onValueChange={(v) => v && bulkMove(String(v))}>
          <ToolbarButton aria-label="Move to space">
            {#snippet render({ props })}
              <SelectTrigger {...props} class="a move">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICON.move} /></svg><SelectValue />
              </SelectTrigger>
            {/snippet}
          </ToolbarButton>
          <SelectContent class="pop-list" side="top" sideOffset={34}>
            {#each $projects as p (p.id)}<SelectItem value={p.id}>{p.name}</SelectItem>{/each}
          </SelectContent>
        </Select>
        {#if !showArchived}
          <TipButton {tip} hint="Put them under a new page" class="a" aria-label="Group" onclick={(e: MouseEvent) => ((groupName = ''), groupPop.open({ anchor: e.currentTarget as HTMLElement }))}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICON.group} /></svg>
          </TipButton>
        {/if}
        <TipButton {tip} hint="Set an icon" class="a" aria-label="Icon" onclick={(e: MouseEvent) => openIcon(null, { ids: [...selected] }, e.currentTarget as HTMLElement)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICON.icon} /></svg>
        </TipButton>
        {#if !showArchived}
          <TipButton {tip} hint={allPinned ? 'Unpin' : 'Pin'} class="a {allPinned ? 'on' : ''}" aria-label={allPinned ? 'Unpin' : 'Pin'} aria-pressed={allPinned} onclick={() => setPinned([...selected], !allPinned)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICON.pin} /></svg>
          </TipButton>
        {/if}
        <TipButton {tip} hint={showArchived ? 'Restore' : 'Archive'} class="a" aria-label={showArchived ? 'Restore' : 'Archive'} onclick={bulkArchive}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICON.archive} /></svg>
        </TipButton>
        <TipButton {tip} hint="Delete" class="a danger" aria-label="Delete" onclick={() => askDelete([...selected])}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICON.trash} /></svg>
        </TipButton>
      </Toolbar>
    </div>
  {:else}
    <div class="side-foot">
      {#if showArchived}
        <Button class="foot-btn" onclick={() => onArchivedView(false)}>← notes</Button>
      {:else}
        <Button class="foot-btn" onclick={onImport}>import .md</Button>
        <Button class="foot-btn" onclick={() => onArchivedView(true)} title="Notes you archived, and notes of cleared tasks">archived{archivedCount ? ` (${archivedCount})` : ''}</Button>
      {/if}
      <span class="hint" title="Mod+click or Space selects; Shift+click selects a range; drag to move">{touch ? 'hold to select' : '⌘-click to select'}</span>
    </div>
  {/if}

  <Tooltip controller={tip}>
    <!-- clear of the bar's "N selected" line above the buttons -->
    <TooltipContent class="tip" side="top" sideOffset={34}>
      {#snippet children(s: TooltipContentState<string>)}{s.payload ?? ''}{/snippet}
    </TooltipContent>
  </Tooltip>

  <Menu container={popupRoot} controller={rowMenu} onAction={(v) => runRowAction(v, menuFor)} onOpenChange={onMenuOpen}>
    <!-- focus goes back to the row in onMenuOpen, unless an action moved it on -->
    <MenuContent class="pop-menu" align="start" finalFocus="none">
      {#snippet children(s: MenuContentState<string>)}
        {@const n = s.payload ? byId.get(s.payload) : undefined}
        {@const many = s.payload ? targets(s.payload).length : 1}
        {@const them = many > 1 ? ` ${many} notes` : ''}
        <MenuItem value="open">Open</MenuItem>
        {#if !showArchived}<MenuItem value="sub">New sub-page</MenuItem>{/if}
        <MenuItem value="icon">{many > 1 ? `Change icon of ${many} notes…` : 'Change icon…'}</MenuItem>
        {#if !showArchived}<MenuItem value="pin">{n?.pinned ? 'Unpin' : 'Pin'}{them}</MenuItem>{/if}
        <MenuSub>
          <MenuSubTrigger>{many > 1 ? `Move ${many} notes to…` : 'Move to space…'}</MenuSubTrigger>
          <MenuSubContent class="pop-menu">
            {#each $projects as p (p.id)}<MenuItem value={'move:' + p.id}>{p.name}</MenuItem>{/each}
          </MenuSubContent>
        </MenuSub>
        <MenuItem value="archive">{showArchived ? 'Restore' : 'Archive'}{them}</MenuItem>
        <MenuSeparator />
        <MenuItem value="delete" destructive>Delete{them}…</MenuItem>
      {/snippet}
    </MenuContent>
  </Menu>

  <Popover container={popupRoot} controller={iconPop} onOpenChange={(o) => (iconOpen = o)}>
    <PopoverContent class="pop-icon" side={iconSide} align="start" initialFocus="[data-autofocus]">
      {#snippet children(s: PopoverContentState<{ ids: string[]; value?: string }>)}
        {#key s.payload}
          <IconPicker
            value={s.payload?.value}
            onPick={(icon) => {
              if (s.payload) setIcon(s.payload.ids, icon);
              iconPop.close();
            }}
          />
        {/key}
      {/snippet}
    </PopoverContent>
  </Popover>

  <Popover container={popupRoot} controller={groupPop}>
    <PopoverContent class="pop-group" side="top" align="start" initialFocus="input">
      <PopoverTitle class="pop-title">Group into a new page</PopoverTitle>
      <form class="group-form" onsubmit={finishGroup}>
        <Input bind:value={groupName} placeholder="Name of the new page" aria-label="Name of the new page" />
        <Button type="submit" class="go">Group</Button>
      </form>
    </PopoverContent>
  </Popover>

  <AlertDialog container={popupRoot} controller={confirmDelete.controller}>
    <AlertDialogBackdrop class="dlg-backdrop" />
    <AlertDialogContent class="dlg">
      {#snippet children(s: DialogContentState<{ count: number; title: string; names: string; kids: boolean }>)}
        <AlertDialogTitle class="dlg-title">{s.payload && s.payload.count > 1 ? `Delete ${s.payload.count} notes?` : `Delete “${s.payload?.title ?? ''}”?`}</AlertDialogTitle>
        <AlertDialogDescription class="dlg-text">
          {[
            s.payload && s.payload.count > 1 ? `${s.payload.names}.` : '',
            s.payload?.kids ? (s.payload.count > 1 ? 'Their sub-pages move up a level.' : 'Its sub-pages move up a level.') : '',
            "This can't be undone here.",
          ]
            .filter(Boolean)
            .join(' ')}
        </AlertDialogDescription>
        <div class="dlg-row">
          <AlertDialogClose class="dlg-btn">Cancel</AlertDialogClose>
          <AlertDialogClose class="dlg-btn danger" value="confirm">Delete</AlertDialogClose>
        </div>
      {/snippet}
    </AlertDialogContent>
  </AlertDialog>
  <p class="sr-only" aria-live="polite">{announce}</p>
</aside>
