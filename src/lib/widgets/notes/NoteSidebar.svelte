<script module lang="ts">
  /** Selection, its anchor and the search per pane, so they survive the list
   *  moving between docked and overlay (which mounts it anew). */
  const kept = new Map<string, { selected: Set<string>; search: string; anchor: { key: string; base: Set<string> } | null }>();
</script>

<script lang="ts">
  // The notes sidebar, built from UI SDK parts: a Tree per section (in a
  // Collapsible), one right-click Menu (for a row, a section header or the
  // empty list), an icon Popover, a "move to page" Popover, a bulk Toolbar
  // and an AlertDialog to confirm deletes. Selection is kept here, over
  // every section, so Shift+click ranges follow what the list shows.
  import { onDestroy, tick, untrack } from 'svelte';
  import { get } from 'svelte/store';
  import { bindDrag, bindDragPreview, bindHold, createAutoScroll, dragThreshold, type DragPreview } from '@ui-sdk/core';
  import { AlertDialog, AlertDialogBackdrop, AlertDialogClose, AlertDialogContent, AlertDialogDescription, AlertDialogTitle, createConfirm } from '@ui-sdk/svelte/alert-dialog';
  import type { DialogContentState } from '@ui-sdk/svelte/dialog';
  import { Button } from '@ui-sdk/svelte/button';
  import { Checkbox, CheckboxIndicator } from '@ui-sdk/svelte/checkbox';
  import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/svelte/collapsible';
  import { Input, InputClear, InputGroup } from '@ui-sdk/svelte/input';
  import { Menu, MenuContent, MenuGroup, MenuGroupLabel, MenuItem, MenuItemIcon, MenuSeparator, MenuShortcut, MenuSub, MenuSubContent, MenuSubTrigger, createMenuController, type MenuContentState } from '@ui-sdk/svelte/menu';
  import { Popover, PopoverContent, PopoverTitle, createPopoverController, type PopoverContentState } from '@ui-sdk/svelte/popover';
  import { Select, SelectContent, SelectGroup, SelectGroupLabel, SelectItem, SelectTrigger, SelectValue } from '@ui-sdk/svelte/select';
  import { Toolbar, ToolbarButton } from '@ui-sdk/svelte/toolbar';
  import { Tooltip, TooltipContent, createTooltipController, type TooltipContentState } from '@ui-sdk/svelte/tooltip';
  import { Tree, TreeGroup, TreeItem, TreeItemIndicator, TreeItemLabel } from '@ui-sdk/svelte/tree';
  import { isTouch } from '../../core/device';
  import { notify } from '../../core/notify';
  import { projects, tasks } from '../../core/tasks';
  import IconPicker from './IconPicker.svelte';
  import NoteIcon from './NoteIcon.svelte';
  import TipButton from './TipButton.svelte';
  import { LINE_ICONS } from './icons';
  import { deleteNotes, descendantIds, duplicateNote, fullTitleOf, groupNotes, moveNotes, noteSpace, notes, placeNotes, reorderNotes, setArchivedMany, setIcon, setPinned, timeAgo, titleOf, topmost, type Note } from './store';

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
    /** Open a note in a new notes pane beside this one. */
    onOpenNewPane?: (id: string) => void;
    /** Give a note a new title (the open note's goes through its editor). */
    onRename?: (id: string, title: string) => void;
    /** Download a note as .md. */
    onExport?: (id: string) => void;
    /** Save the open note's draft now, before reading notes from the store. */
    onFlush?: () => void;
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
    onOpenNewPane = () => {},
    onRename = () => {},
    onExport = () => {},
    onFlush = () => {},
  }: Props = $props();

  const touch = isTouch();
  const uid = $props.id();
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

  /** Top-level task notes: in the Task notes section, not in the Pages tree. */
  const looseIds = $derived(showArchived ? new Set<string>() : new Set((kidsOf.get('') ?? []).filter((n) => taskNoteIds.has(n.id)).map((n) => n.id)));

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

  // A search, a collapsed branch or section hides rows but keeps them selected
  // (as Finder does); the bar says how many of them are hidden. Only notes
  // that leave this view (deleted, archived, moved away) leave the selection.
  const listIds = $derived(new Set(list.map((n) => n.id)));
  $effect(() => {
    if ([...selected].some((id) => !listIds.has(id))) selected = new Set([...selected].filter((id) => listIds.has(id)));
  });
  const selectedNotes = $derived(list.filter((n) => selected.has(n.id)));
  const hiddenSelected = $derived(selectedNotes.filter((n) => !visibleIds.has(n.id)).length);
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
    if ((e.target as Element).closest('button, input')) return; // a button in the row did its own thing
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
    if (!own(e) || (e.target as Element).closest('input')) return;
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
    } else if (e.key === 'Enter' && mod) {
      claim();
      onOpenNewPane(id);
    } else if (e.key === 'F2') {
      claim();
      startRename(id, row.key);
    } else if (mod && !e.shiftKey && e.key.toLowerCase() === 'd') {
      claim();
      duplicate(id);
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
      openRowMenu(id, row.key, labelEl(row.key), true);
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
    if (searching || renaming?.key === key || e.button !== 0 || e.pointerType === 'touch') return;
    if ((e.target as Element).closest('button, input, [data-slot="tree-indicator"]')) return;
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
    // over the rows the Pages tree shows: top-level task notes have a section of their own
    const parent = parentKey.get(id) ?? '';
    const sib = siblingsOf(parent).filter((x) => !ids.includes(x) && !(parent === '' && looseIds.has(x)));
    const P = sib.filter((x) => byId.get(x)?.pinned).length;
    let pos = sib.indexOf(id) + (zone === 'after' ? 1 : 0);
    pos = allPinnedDrag ? Math.min(pos, P) : Math.max(pos, P);
    return pos < sib.length ? { id: sib[pos], zone: 'before' } : { id: sib[sib.length - 1], zone: 'after' };
  }

  /* ------------------------------------------------------------ focus */

  /**
   * Put focus back on a row after something took it away (a dialog, a popup,
   * a bulk action that removed the bar): `prefer`'s row if it still shows,
   * else the row now at the place `prefer` had, else the range anchor, the
   * first selected row or the open note's. So Esc and the arrows work next.
   */
  function restoreFocus(prefer?: string) {
    const at = prefer ? visible.findIndex((r) => r.key === prefer) : -1;
    tick().then(() =>
      setTimeout(() => {
        const a = document.activeElement;
        // a popup or dialog that opened meanwhile keeps it
        if (a?.closest('[data-slot$="-content"][data-open]') || (renaming && a?.matches('input.rename'))) return;
        const keys = visible.map((r) => r.key);
        const key =
          (prefer && keys.includes(prefer) ? prefer : undefined) ??
          (at >= 0 && keys.length ? keys[Math.min(at, keys.length - 1)] : undefined) ??
          (anchor && keys.includes(anchor.key) ? anchor.key : undefined) ??
          visible.find((r) => selected.has(r.note.id))?.key ??
          visible.find((r) => r.note.id === currentId)?.key ??
          keys[0];
        if (key) rowEl(key)?.focus({ preventScroll: false });
      }, 0),
    );
  }

  /** Esc anywhere in the list (the bulk bar, after a popup closed) clears the selection. */
  function onSideKey(e: KeyboardEvent) {
    if (e.key !== 'Escape' || e.defaultPrevented || !selected.size) return;
    if ((e.target as Element).closest('input, textarea')) return;
    e.preventDefault();
    clearSelection();
    restoreFocus();
  }

  /* ------------------------------------------------------------ actions */

  const confirmDelete = createConfirm<{ count: number; title: string; names: string; kids: boolean }>();

  async function askDelete(ids: string[], from?: string) {
    if (!ids.length) return;
    const titles = ids.map((id) => `“${fullTitleOf(byId.get(id))}”`);
    const names = titles.length > 3 ? `${titles.slice(0, 3).join(', ')} and ${titles.length - 3} more` : titles.join(', ');
    const kids = all.some((n) => n.parentId && ids.includes(n.parentId) && !ids.includes(n.id));
    const focusKey = from ?? anchor?.key;
    const ok = await confirmDelete({ count: ids.length, title: fullTitleOf(byId.get(ids[0])), names, kids });
    if (ok) {
      deleteNotes(ids);
      clearSelection();
    }
    restoreFocus(focusKey);
  }

  /** What a row's menu acts on: the whole selection when the row is part of it. */
  const targets = (id: string) => (selected.has(id) && selected.size > 1 ? list.map((n) => n.id).filter((x) => selected.has(x)) : [id]);

  /** Where a right-click menu was opened: a row, a section's header, or the empty list. */
  type MenuAt = { kind: 'row'; id: string; key: string } | { kind: 'section'; id: string } | { kind: 'empty' };

  // One menu serves every row, header and the empty list: it opens from code
  // with the pointer (or the row) as its anchor. The popovers likewise.
  const rowMenu = createMenuController<MenuAt>();
  const apple = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent);
  const iconPop = createPopoverController<{ ids: string[]; value?: string }>();
  const groupPop = createPopoverController();
  const movePop = createPopoverController<{ ids: string[]; key: string }>();
  const tip = createTooltipController<string>();
  let groupName = $state('');
  /** The right-click menu's place while it is open (rows show it). */
  let menuFor = $state.raw<MenuAt | null>(null);
  let menuOpen = $state(false);
  let iconFor = $state<string | null>(null);
  let iconOpen = $state(false);
  /** What to do once the menu has closed (open a popover, start a rename), instead of putting focus back on the row. */
  let afterMenu: (() => void) | null = null;

  function closePopups() {
    iconPop.close();
    groupPop.close();
    movePop.close();
  }

  /*
   * Where the menu opens. From the pointer it opens like a native context
   * menu: to the right of the point, top at the pointer, moved up as far as
   * it must to fit the window (side "right", whose cross axis is clamped to
   * the viewport). From a row (the keyboard or its "…") it opens below the
   * row or above it, never over it; when neither has room, beside the row.
   * The anchor is a box read on every check, so that switch needs no reopen.
   */
  type Box = { x: number; y: number; width: number; height: number };
  let menuSide = $state<'right' | 'bottom'>('right');
  let menuOffset = $state(0);
  let menuBox: Box = { x: 0, y: 0, width: 0, height: 0 };
  const menuAnchor = { getBoundingClientRect: () => menuBox };
  /** On a narrow screen a submenu has no room beside the menu: the spaces show inline. */
  let menuNarrow = $state(false);
  const boxOf = (r: DOMRect): Box => ({ x: r.left, y: r.top, width: r.width, height: r.height });

  function openMenu(at: MenuAt, from: HTMLElement | { x: number; y: number } | undefined, keyboard = false) {
    // a right-click while a popover is open: that closes, this opens
    closePopups();
    if (renaming) finishRename(true);
    menuFor = at;
    afterMenu = null;
    menuNarrow = window.innerWidth < 600;
    let row: Box | null = null;
    if (from instanceof HTMLElement) {
      row = boxOf(from.getBoundingClientRect());
      menuSide = 'bottom';
      menuOffset = 2;
      // under the title, not the row's left edge (the "…" button: under itself)
      menuBox = from.matches('.more') ? row : { ...row, x: row.x + 24, width: Math.max(0, row.width - 24) };
    } else {
      menuSide = 'right';
      menuOffset = 1;
      menuBox = { x: from?.x ?? 0, y: from?.y ?? 0, width: 0, height: 0 };
    }
    // the pointer opens it with nothing highlighted; the keyboard on the first item
    tick().then(() => {
      rowMenu.open({ payload: at, anchor: menuAnchor, focus: keyboard ? 'first' : 'popup' });
      if (row) fitBeside(row);
    });
  }

  /** A row's menu with room neither below nor above the row: beside it (right of the list), clear of
   *  the row; on a screen too narrow for that, from the row's top, as tall as the window allows. */
  function fitBeside(row: Box) {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const c = document.querySelector<HTMLElement>('.notes .ctx-root[data-open]');
        if (!c || c.scrollHeight <= c.clientHeight + 1) return;
        const label = menuFor?.kind === 'row' ? labelEl(menuFor.key) : menuFor?.kind === 'section' ? secEl(menuFor.id) : null;
        const r = label ? boxOf(label.getBoundingClientRect()) : row;
        menuBox = window.innerWidth - (r.x + r.width) >= c.offsetWidth + 12 ? r : { x: menuBox.x, y: row.y, width: 0, height: 0 };
        menuSide = 'right';
        menuOffset = menuBox.width ? 4 : 0;
      }),
    );
  }

  /** Finder: a right-click on a row outside the selection selects just that row; on a selected one, the menu acts on them all. */
  function openRowMenu(id: string, key: string, at?: HTMLElement | { x: number; y: number }, keyboard = false) {
    if (selected.size && !selected.has(id)) selected = new Set([id]);
    // like a plain click, the menu's row is where a Shift-click starts from next
    if (selected.size <= 1) anchor = { key, base: new Set() };
    openMenu({ kind: 'row', id, key }, at, keyboard);
  }

  function onMenuOpen(open: boolean) {
    menuOpen = open;
    if (open || !menuFor) return;
    const at = menuFor;
    setTimeout(() => {
      const next = afterMenu;
      afterMenu = null;
      if (next) return next();
      // Esc or an outside press: back to the row (or header), unless an action moved focus on
      const a = document.activeElement;
      if (a && a !== document.body && !a.closest('[data-slot="menu-content"]')) return;
      if (at.kind === 'row') rowEl(at.key)?.focus({ preventScroll: true });
      else if (at.kind === 'section') secEl(at.id)?.focus({ preventScroll: true });
      else restoreFocus();
    }, 0);
  }

  const secEl = (id: string) => sideEl?.querySelector<HTMLElement>(`[data-sec="${CSS.escape(id)}"] [data-slot="collapsible-trigger"]`) ?? null;
  const labelEl = (key: string) => rowEl(key)?.querySelector<HTMLElement>(':scope > [data-slot="tree-label"]') ?? undefined;

  /** Which side of its anchor the icon popover opens on: decided once, at open
   *  time, by the room left in the notes pane (not the window, which would let
   *  it run over the status bar), so it never jumps while it is open. */
  let iconSide = $state<'top' | 'bottom'>('bottom');
  /** From the bulk bar, popovers open above it, clear of its "N selected" line. */
  let iconOffset = $state(4);
  const ICON_POP_H = 320;

  function openIcon(key: string | null, payload: { ids: string[]; value?: string }, at: HTMLElement | undefined) {
    iconFor = key;
    const r = at?.getBoundingClientRect();
    const pane = (popupRoot as HTMLElement | undefined)?.getBoundingClientRect();
    if (r && pane) iconSide = pane.bottom - r.bottom >= ICON_POP_H || pane.bottom - r.bottom >= r.top - pane.top ? 'bottom' : 'top';
    iconOffset = key === null && iconSide === 'top' ? 34 : 4;
    iconPop.open({ payload, anchor: at });
  }

  let groupSide = $state<'top' | 'bottom'>('top');
  let groupOffset = $state(34);

  function openGroup(at: HTMLElement | undefined, fromBar: boolean) {
    groupName = '';
    groupSide = fromBar ? 'top' : 'bottom';
    groupOffset = fromBar ? 34 : 4;
    groupPop.open({ anchor: at });
  }

  function onRowMenu(e: MouseEvent, id: string, key: string) {
    if (!own(e)) return;
    e.preventDefault();
    if (touch) return; // a long press selects on touch
    openRowMenu(id, key, { x: e.clientX, y: e.clientY });
  }

  /** A right-click on the list below the rows (or between sections). */
  function onListMenu(e: MouseEvent) {
    if (e.defaultPrevented || touch) return;
    const t = e.target as Element;
    if (t.closest('[role="treeitem"], .sec-head, input, a, .empty button')) return;
    e.preventDefault();
    openMenu({ kind: 'empty' }, { x: e.clientX, y: e.clientY });
  }

  function onSecMenu(e: MouseEvent, sec: Section) {
    e.preventDefault();
    if (touch) return;
    openMenu({ kind: 'section', id: sec.id }, { x: e.clientX, y: e.clientY });
  }

  function onSecKey(e: KeyboardEvent, sec: Section) {
    if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return;
    e.preventDefault();
    openMenu({ kind: 'section', id: sec.id }, e.currentTarget as HTMLElement, true);
  }

  /** Every listed note with sub-pages, to open them all. */
  const parents = $derived([...kidsOf.keys()].filter((k) => k && (kidsOf.get(k)?.length ?? 0) > 0));
  /** A note and every note under it that has sub-pages. */
  const branch = (id: string) => [id, ...descendantIds(id, list)].filter((x) => (kidsOf.get(x)?.length ?? 0) > 0);

  function runMenuAction(action: string) {
    const at = menuFor;
    if (!at) return;
    if (at.kind === 'row') return runRowAction(action, at.id, at.key);
    if (action === 'new') onNew();
    else if (action === 'import') onImport();
    else if (action === 'expand-all') onExpand(parents, true);
    else if (action === 'collapse-all') onExpand(expandedList.filter((id) => parents.includes(id)), false);
    else if (action === 'archived') onArchivedView(!showArchived);
    else if (action === 'select-all') selected = new Set(visible.map((r) => r.note.id));
    else if (action === 'sec-toggle' && at.kind === 'section') setSection(at.id, closed.includes(at.id));
    else if (action === 'sec-expand-subs' && at.kind === 'section') {
      const sec = sections.find((x) => x.id === at.id);
      onExpand(parents.filter((id) => sec?.ids.has(id)), true);
    } else if (action === 'sec-collapse-subs' && at.kind === 'section') {
      const sec = sections.find((x) => x.id === at.id);
      onExpand(expandedList.filter((id) => sec?.ids.has(id) && parents.includes(id)), false);
    }
  }

  function runRowAction(action: string, id: string, key: string) {
    const n = byId.get(id);
    const ids = targets(id);
    const many = ids.length > 1;
    if (action === 'open') onOpen(id);
    else if (action === 'open-new') onOpenNewPane(id);
    else if (action === 'sub') onNew(id);
    else if (action === 'rename') afterMenu = () => startRename(id, key);
    else if (action === 'duplicate') duplicate(id);
    else if (action === 'icon') afterMenu = () => openIcon(key, { ids, value: many ? undefined : n?.icon }, labelEl(key)?.querySelector<HTMLElement>('.ico') ?? undefined);
    else if (action === 'copy-link') copyLinks(ids);
    else if (action === 'export') onExport(id);
    else if (action === 'pin') setPinned(ids, !ids.every((x) => byId.get(x)?.pinned));
    else if (action === 'move-page') afterMenu = () => openMovePage(ids, key);
    else if (action === 'move-out') moveOut(id, key);
    else if (action === 'expand-subs') onExpand(branch(id), true);
    else if (action === 'collapse-subs') onExpand(branch(id), false);
    else if (action === 'group') afterMenu = () => openGroup(labelEl(key), false);
    else if (action === 'clear') {
      clearSelection();
    } else if (action === 'archive') {
      setArchivedMany(ids, !showArchived);
      if (many) clearSelection();
      restoreFocus(key);
    } else if (action === 'delete') afterMenu = () => askDelete(ids, key);
    else if (action.startsWith('move:')) {
      moveNotes(ids, action.slice(5));
      if (many) clearSelection();
      restoreFocus(key);
    }
  }

  /** A copy of the note right after it (its text as the editor has it). */
  function duplicate(id: string) {
    onFlush();
    const copy = duplicateNote(id);
    if (!copy) return;
    const sib = siblingsOf(parentKey.get(id) ?? '').filter((x) => x !== copy.id);
    sib.splice(sib.indexOf(id) + 1, 0, copy.id);
    reorderNotes(sib);
    announce = `Duplicated ${fullTitleOf(byId.get(id))}`;
    const sec = visible.find((r) => r.note.id === id)?.key.split(':')[0] ?? 'pages';
    restoreFocus(`${sec}:${copy.id}`);
  }

  /** One level up: right after the page it was under. */
  function moveOut(id: string, key: string) {
    const parent = parentKey.get(id) ?? '';
    if (!parent) return;
    place([id], parent, 'after');
    restoreFocus(key.startsWith('pages:') ? key : `pages:${id}`);
  }

  /** The app's link to a note, as @ mentions write it: @[Title](note:id). */
  const linkOf = (n: Note) => `@[${fullTitleOf(n).replace(/[[\]\n]/g, ' ').trim()}](note:${n.id})`;

  async function copyLinks(ids: string[]) {
    onFlush();
    const now = get(notes);
    const text = ids
      .map((id) => now.find((n) => n.id === id))
      .filter((n): n is Note => !!n)
      .map(linkOf)
      .join('\n');
    if (!text) return;
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      // no clipboard permission (an embedded page, an old browser): the old way
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
      document.body.append(ta);
      ta.select();
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      ta.remove();
    }
    if (ok) notify(ids.length > 1 ? `Copied ${ids.length} links` : 'Link copied', { body: ids.length > 1 ? 'Paste them into a note or a task.' : text, tone: 'success', durationMs: 2500 });
    else notify('Could not copy the link', { body: text, tone: 'error' });
  }

  /* ------------------------------------------------------------ move to page */

  let moveQ = $state('');
  let moveAt = $state(0);
  /** The notes the "move to page" popover is open for, and the row it opened from. */
  let moveFor = $state.raw<{ ids: string[]; key: string } | null>(null);

  interface MoveOption {
    id: string; // '' = top level
    title: string;
    depth: number;
    icon?: string;
    task?: boolean;
    /** Where the notes already are: shown, not offered. */
    here: boolean;
  }

  /** The pages notes can go under: every listed page but them and their sub-pages, in tree order, after "Top level". */
  function moveOptions(ids: string[], q: string): MoveOption[] {
    const blocked = new Set(ids.flatMap((id) => [id, ...descendantIds(id, list)]));
    const parentsNow = new Set(ids.map((id) => parentKey.get(id) ?? ''));
    const here = (p: string) => parentsNow.size === 1 && parentsNow.has(p);
    const s = q.trim().toLowerCase();
    const depth = (id: string) => {
      let d = 0;
      for (let p = parentKey.get(id); p; p = parentKey.get(p)) if (++d > 50) break;
      return d;
    };
    const pages = treeOrder
      .filter((id) => !blocked.has(id))
      .map((id) => byId.get(id))
      .filter((n): n is Note => !!n && (!s || fullTitleOf(n).toLowerCase().includes(s)))
      .slice(0, 300)
      .map((n) => ({ id: n.id, title: fullTitleOf(n), depth: s ? 0 : depth(n.id), icon: n.icon, task: taskNoteIds.has(n.id), here: here(n.id) }));
    const top = { id: '', title: 'Top level', depth: 0, here: here('') };
    return !s || 'top level'.includes(s) ? [top, ...pages] : pages;
  }

  const moveOpts = $derived(moveFor ? moveOptions(moveFor.ids, moveQ) : []);

  /** The page picker's width: up to 260px, kept inside the list. */
  let moveW = $state(260);

  function openMovePage(ids: string[], key: string) {
    moveQ = '';
    moveFor = { ids, key };
    const l = labelEl(key)?.getBoundingClientRect();
    const side = sideEl?.getBoundingClientRect();
    moveW = l && side ? Math.max(200, Math.min(260, Math.round(side.right - l.left - 6))) : 260;
    moveAt = firstFree(0, 1);
    movePop.open({ payload: { ids, key }, anchor: labelEl(key) });
  }

  /** The next option that can be picked from `i` on, going `dir`. */
  function firstFree(i: number, dir: 1 | -1): number {
    const opts = moveOpts;
    for (let k = 0; k < opts.length; k++) {
      const j = (((i + k * dir) % opts.length) + opts.length) % opts.length;
      if (!opts[j].here) return j;
    }
    return -1;
  }

  function onMoveKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const dir = e.key === 'ArrowDown' ? 1 : -1;
      moveAt = firstFree(moveAt + dir, dir);
      tick().then(() => popupRoot?.querySelector('.pop-move [data-active]')?.scrollIntoView({ block: 'nearest' }));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const o = moveOpts[moveAt];
      if (o && !o.here) pickMove(o.id);
    }
  }

  function pickMove(parentId: string) {
    const p = moveFor;
    if (!p) return;
    // in the order of the Pages tree, each with its sub-pages
    const ids = topmost(p.ids, all).sort((a, b) => treeOrder.indexOf(a) - treeOrder.indexOf(b));
    movePop.close();
    if (parentId) place(ids, parentId, 'inside');
    else {
      const inPlace = (n: Note) => (parentKey.get(n.id) ?? '') === '';
      const sib = siblingsOf('');
      placeNotes(ids, undefined, sib, sib.length, inPlace);
      announce = `Moved ${ids.length > 1 ? `${ids.length} notes` : titleOf(byId.get(ids[0]))} to the top level`;
    }
    if (ids.length > 1) clearSelection();
    restoreFocus(`pages:${ids[0]}`);
  }

  $effect(() => {
    // a new search starts at its first match
    moveQ;
    untrack(() => (moveAt = firstFree(0, 1)));
  });

  /* ------------------------------------------------------------ rename */

  let renaming = $state.raw<{ id: string; key: string } | null>(null);
  let renameText = $state('');

  function startRename(id: string, key: string) {
    if (!rowEl(key)) return;
    renameText = fullTitleOf(get(notes).find((n) => n.id === id));
    renaming = { id, key };
  }

  function finishRename(save: boolean) {
    const r = renaming;
    if (!r) return;
    renaming = null;
    const title = renameText.replace(/\s+/g, ' ').trim();
    if (save && title && title !== fullTitleOf(byId.get(r.id))) {
      onRename(r.id, title);
      announce = `Renamed to ${title}`;
    }
    focusRow(r.key);
  }

  /** The rename field takes its keys and presses for itself: the row and the Tree under it must not see them. */
  function renameField(el: HTMLInputElement) {
    const stop = (e: Event) => e.stopPropagation();
    const key = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        finishRename(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finishRename(false);
      }
    };
    const blur = () => finishRename(true);
    const types = ['pointerdown', 'mousedown', 'click', 'dblclick', 'keyup', 'keypress'] as const;
    el.addEventListener('keydown', key);
    el.addEventListener('blur', blur);
    for (const t of types) el.addEventListener(t, stop);
    requestAnimationFrame(() => {
      el.focus();
      // all of it selected, with the start of a long title in view (not its end)
      el.setSelectionRange(0, el.value.length, 'backward');
      el.scrollLeft = 0;
    });
    return () => {
      el.removeEventListener('keydown', key);
      el.removeEventListener('blur', blur);
      for (const t of types) el.removeEventListener(t, stop);
    };
  }

  /* ------------------------------------------------------------ bulk bar */

  /** The space every selected note is in, if they share one (the bulk "Move…" list marks it). */
  const selSpace = $derived.by(() => {
    const spaces = new Set([...selected].map((id) => byId.get(id)).filter((n): n is Note => !!n).map((n) => noteSpace(n)));
    return spaces.size === 1 ? [...spaces][0] : undefined;
  });

  function bulkMove(spaceId: string) {
    moveNotes([...selected], spaceId);
    clearSelection();
    restoreFocus();
  }

  function bulkArchive() {
    setArchivedMany([...selected], !showArchived);
    clearSelection();
    restoreFocus();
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
    } else if (e.key === 'Escape' && !search && selected.size) {
      // an empty search field: Esc clears the selection, as it does in the list
      e.preventDefault();
      e.stopPropagation();
      clearSelection();
    }
  }

  /** 24px line icons for the bar and the menus (some from the note icon set). */
  const ICON = {
    move: 'M5 12h14M13 6l6 6-6 6',
    group: LINE_ICONS.folder,
    icon: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01',
    pin: LINE_ICONS.pin,
    archive: LINE_ICONS.archive,
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
    open: LINE_ICONS.file,
    pane: 'M4 4h16v16H4zM13 4v16',
    plus: 'M12 5v14M5 12h14',
    rename: LINE_ICONS.pen,
    duplicate: 'M9 9h11v11H9zM5 15H4V4h11v1',
    link: LINE_ICONS.link,
    download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
    upload: 'M12 16V5M7 10l5-5 5 5M5 20h14',
    toPage: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM10 13h6M13 10l3 3-3 3',
    out: 'M10 15l-5-5 5-5M5 10h9a5 5 0 0 1 5 5v4',
    space: LINE_ICONS.layers,
    expand: 'M7 7l5 5 5-5M7 13l5 5 5-5',
    collapse: 'M7 11l5-5 5 5M7 17l5-5 5 5',
    restore: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
    back: 'M19 12H5M11 6l-6 6 6 6',
    all: LINE_ICONS.check,
    clear: 'M6 6l12 12M18 6L6 18',
    check: 'M5 12l5 5 9-10',
  };
</script>

{#snippet rowItem(sec: Section, n: Note, depth: number, meta: string | undefined)}
  {@const kids = sec.tree ? (kidsOf.get(n.id) ?? []) : []}
  {@const key = `${sec.id}:${n.id}`}
  {@const row = { key, note: n, meta }}
  {@const title = fullTitleOf(n)}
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
      data-menu-open={(menuOpen && menuFor?.kind === 'row' && menuFor.key === key) || (iconOpen && iconFor === key) ? '' : undefined}
      data-renaming={renaming?.key === key ? '' : undefined}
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
      {#if renaming?.key === key}
        <input class="rename" aria-label="New title for {title}" spellcheck="false" bind:value={renameText} {@attach renameField} />
      {:else if sec.id === 'search'}
        <!-- a search result: the whole title on one line, where it is (and when) under it -->
        <span class="tm"><span class="t">{title}</span>{#if meta}<span class="m">{meta}</span>{/if}</span>
      {:else}
        <span class="t">{title}</span>
        {#if meta}<span class="m">{meta}</span>{:else if kids.length && !expanded.has(n.id)}<span class="m">{kids.length}</span>{/if}
      {/if}
      {#if sec.tree && !showArchived && !searching && renaming?.key !== key}
        <Button class="add" tabindex={-1} aria-hidden="true" title="Add a sub-page" onclick={() => onNew(n.id)}>+</Button>
      {/if}
      {#if renaming?.key !== key}
        <Button
          class="more"
          tabindex={-1}
          aria-hidden="true"
          title="More"
          data-open={menuOpen && menuFor?.kind === 'row' && menuFor.key === key ? '' : undefined}
          onclick={(e: MouseEvent) => openRowMenu(n.id, key, e.currentTarget as HTMLElement, e.detail === 0)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h.01M12 12h.01M18 12h.01" /></svg>
        </Button>
      {/if}
    </TreeItemLabel>
    {#if kids.length}
      <TreeGroup class="kids">
        {#each kids as k (k.id)}{@render rowItem(sec, k, depth + 1, undefined)}{/each}
      </TreeGroup>
    {/if}
  </TreeItem>
{/snippet}

<!-- an item's icon in a menu: a 24px line icon (or an empty slot, so labels line up) -->
{#snippet mi(d: string)}
  <MenuItemIcon class="mi"><svg viewBox="0 0 24 24" aria-hidden="true">{#if d}<path {d} />{/if}</svg></MenuItemIcon>
{/snippet}

{#snippet spaceSub(label: string, here: string | undefined)}
  {#if menuNarrow}
    <!-- no room for a submenu beside the menu on a phone: the spaces show in place -->
    <MenuSeparator />
    <MenuGroup>
      <MenuGroupLabel class="ml">{label}</MenuGroupLabel>
      {#each $projects as p (p.id)}
        <MenuItem value={'move:' + p.id} disabled={p.id === here}>{@render mi(p.id === here ? ICON.check : ICON.space)}{p.name}</MenuItem>
      {/each}
    </MenuGroup>
  {:else}
  <MenuSub>
    <MenuSubTrigger>{@render mi(ICON.space)}{label}</MenuSubTrigger>
    <MenuSubContent class="pop-menu ctx">
      {#each $projects as p (p.id)}
        <MenuItem value={'move:' + p.id} disabled={p.id === here}>{@render mi(p.id === here ? ICON.check : '')}{p.name}</MenuItem>
      {/each}
    </MenuSubContent>
  </MenuSub>
  {/if}
{/snippet}

<!-- the Delete hint: the key that deletes here (⌘⌫ / ⌫ on a Mac, where few keyboards have ⌦) -->
{#snippet delHint(many: boolean)}
  <MenuShortcut>{apple ? (many ? '⌫' : '⌘⌫') : 'Del'}</MenuShortcut>
{/snippet}

<!-- A row's menu: one note, or (on a row of a selection of several) the whole selection. -->
{#snippet rowMenuItems(id: string)}
  {@const n = byId.get(id)}
  {@const ids = targets(id)}
  {@const N = ids.length}
  {@const pinnedAll = ids.every((x) => byId.get(x)?.pinned)}
  {@const live = !showArchived}
  {#if N > 1}
    <MenuGroup>
      <MenuGroupLabel class="ml">{N} notes</MenuGroupLabel>
      {#if live}<MenuItem value="group">{@render mi(ICON.group)}Group into new page…</MenuItem>{/if}
      <MenuItem value="icon">{@render mi(ICON.icon)}Change icon of {N}…</MenuItem>
      <MenuItem value="copy-link">{@render mi(ICON.link)}Copy {N} links</MenuItem>
    </MenuGroup>
    <MenuSeparator />
    {#if live}
      <MenuItem value="pin">{@render mi(ICON.pin)}{pinnedAll ? 'Unpin' : 'Pin'} {N}</MenuItem>
      <MenuItem value="move-page">{@render mi(ICON.toPage)}Move {N} to page…</MenuItem>
    {/if}
    {@render spaceSub(`Move ${N} to space`, undefined)}
    <MenuSeparator />
    <MenuItem value="clear">{@render mi(ICON.clear)}Clear selection<MenuShortcut>Esc</MenuShortcut></MenuItem>
    <MenuSeparator />
    <MenuItem value="archive">{@render mi(live ? ICON.archive : ICON.restore)}{live ? 'Archive' : 'Restore'} {N}</MenuItem>
    <MenuItem value="delete" destructive>{@render mi(ICON.trash)}Delete {N}…{@render delHint(true)}</MenuItem>
  {:else}
    {@const sub = !!parentKey.get(id)}
    {@const hasKids = (kidsOf.get(id)?.length ?? 0) > 0}
    <MenuItem value="open" shortcut="enter">{@render mi(ICON.open)}Open</MenuItem>
    <MenuItem value="open-new" shortcut="mod+enter">{@render mi(ICON.pane)}Open in new pane</MenuItem>
    <MenuSeparator />
    {#if live}<MenuItem value="sub">{@render mi(ICON.plus)}New sub-page</MenuItem>{/if}
    <MenuItem value="rename" shortcut="f2">{@render mi(ICON.rename)}Rename</MenuItem>
    <MenuItem value="duplicate" shortcut="mod+d">{@render mi(ICON.duplicate)}Duplicate</MenuItem>
    <MenuItem value="icon">{@render mi(ICON.icon)}Change icon…</MenuItem>
    <MenuSeparator />
    <MenuItem value="copy-link">{@render mi(ICON.link)}Copy link</MenuItem>
    <MenuItem value="export">{@render mi(ICON.download)}Export .md</MenuItem>
    <MenuSeparator />
    {#if live}
      <MenuItem value="pin">{@render mi(ICON.pin)}{n?.pinned ? 'Unpin' : 'Pin'}</MenuItem>
      <MenuItem value="move-page">{@render mi(ICON.toPage)}Move to page…</MenuItem>
    {/if}
    {#if sub}<MenuItem value="move-out" shortcut="mod+shift+arrowleft">{@render mi(ICON.out)}Move out</MenuItem>{/if}
    {@render spaceSub('Move to space', n ? noteSpace(n) : undefined)}
    {#if hasKids}
      <MenuSeparator />
      <MenuItem value="expand-subs">{@render mi(ICON.expand)}Expand all sub-pages</MenuItem>
      <MenuItem value="collapse-subs">{@render mi(ICON.collapse)}Collapse all sub-pages</MenuItem>
    {/if}
    <MenuSeparator />
    <MenuItem value="archive">{@render mi(live ? ICON.archive : ICON.restore)}{live ? 'Archive' : 'Restore'}</MenuItem>
    <MenuItem value="delete" destructive>{@render mi(ICON.trash)}Delete…{@render delHint(false)}</MenuItem>
  {/if}
{/snippet}

<!-- Esc on the bar (or wherever focus lands after a popup) clears the selection -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<aside class="side" class:overlay class:selecting={selected.size > 0} class:touch class:dragging={!!drag} aria-label="Notes" bind:this={sideEl} onkeydown={onSideKey}>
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

  <!-- right-click below the rows: the list's own menu (new page, import, expand, select all) -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="list" oncontextmenu={onListMenu}>
    {#each sections as sec (sec.id)}
      <Collapsible class="sec-wrap" open={!closed.includes(sec.id)} onOpenChange={(open) => setSection(sec.id, open)}>
        {#if sections.length > 1 || sec.id === 'search' || sec.id === 'archived'}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div class="sec-head" data-sec={sec.id} oncontextmenu={(e) => onSecMenu(e, sec)} onkeydown={(e) => onSecKey(e, sec)}>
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
        <span class="cw">
          <span class="c">{selected.size} selected</span>
          {#if hiddenSelected}
            <span class="ch" title="Selected, but hidden by the {searching ? 'search' : 'list'}: the actions below still apply to them">{hiddenSelected} hidden{searching ? ' by search' : ''}</span>
          {/if}
        </span>
        <Button class="x" title="Clear the selection (Esc)" onclick={() => (clearSelection(), restoreFocus())}>Clear</Button>
      </div>
      <Toolbar class="acts" aria-label="Selected notes">
        <Select container={popupRoot} items={$projects.map((p) => ({ value: p.id, label: p.name }))} value={null} placeholder="Move…" onValueChange={(v) => v && bulkMove(String(v))}>
          <ToolbarButton aria-label="Move to space">
            {#snippet render({ props })}
              <SelectTrigger {...props} class="a move" title="Move to space">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICON.move} /></svg><SelectValue />
              </SelectTrigger>
            {/snippet}
          </ToolbarButton>
          <SelectContent class="pop-list" side="top" sideOffset={34}>
            {@const here = selSpace}
            <SelectGroup>
              <SelectGroupLabel class="ml">Move {selected.size} to space</SelectGroupLabel>
              {#each $projects as p (p.id)}
                <SelectItem value={p.id} disabled={p.id === here}>
                  <svg class="si" viewBox="0 0 24 24" aria-hidden="true">{#if p.id === here}<path d={ICON.check} />{/if}</svg>{p.name}
                </SelectItem>
              {/each}
            </SelectGroup>
          </SelectContent>
        </Select>
        {#if !showArchived}
          <TipButton {tip} hint="Put them under a new page" class="a" aria-label="Group" onclick={(e: MouseEvent) => openGroup(e.currentTarget as HTMLElement, true)}>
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
      <span class="hint" title="Mod+click or Space selects; Shift+click selects a range; drag to move; right-click for more">{touch ? 'hold to select' : '⌘-click to select'}</span>
    </div>
  {/if}

  <Tooltip controller={tip}>
    <!-- clear of the bar's "N selected" line above the buttons -->
    <TooltipContent class="tip" side="top" sideOffset={34}>
      {#snippet children(s: TooltipContentState<string>)}{s.payload ?? ''}{/snippet}
    </TooltipContent>
  </Tooltip>

  <Menu container={popupRoot} controller={rowMenu} onAction={(v) => runMenuAction(String(v))} onOpenChange={onMenuOpen}>
    <!-- focus goes back to the row in onMenuOpen, unless an action moved it on -->
    <MenuContent class="pop-menu ctx ctx-root" side={menuSide} sideOffset={menuOffset} align="start" anchor={menuAnchor} finalFocus="none">
      {#snippet children(s: MenuContentState<MenuAt>)}
        {@const at = s.payload}
        {#if at?.kind === 'row'}
          {@render rowMenuItems(at.id)}
        {:else if at?.kind === 'section'}
          {@const sec = sections.find((x) => x.id === at.id)}
          {@const isClosed = closed.includes(at.id)}
          <MenuItem value="sec-toggle">{@render mi(isClosed ? ICON.expand : ICON.collapse)}{isClosed ? 'Expand section' : 'Collapse section'}</MenuItem>
          {#if at.id === 'pages'}
            <MenuSeparator />
            <MenuItem value="new">{@render mi(ICON.plus)}New page</MenuItem>
            <MenuItem value="sec-expand-subs" disabled={!parents.some((id) => sec?.ids.has(id) && !expanded.has(id))}>{@render mi(ICON.expand)}Expand all sub-pages</MenuItem>
            <MenuItem value="sec-collapse-subs" disabled={!expandedList.some((id) => sec?.ids.has(id) && parents.includes(id))}>{@render mi(ICON.collapse)}Collapse all sub-pages</MenuItem>
          {/if}
        {:else if at?.kind === 'empty'}
          {#if !showArchived}
            <MenuItem value="new">{@render mi(ICON.plus)}New page</MenuItem>
            <MenuItem value="import">{@render mi(ICON.upload)}Import .md…</MenuItem>
            <MenuSeparator />
          {/if}
          <MenuItem value="expand-all" disabled={!parents.some((p) => !expanded.has(p))}>{@render mi(ICON.expand)}Expand all</MenuItem>
          <MenuItem value="collapse-all" disabled={!expandedList.some((id) => parents.includes(id))}>{@render mi(ICON.collapse)}Collapse all</MenuItem>
          <MenuSeparator />
          <MenuItem value="archived">{@render mi(showArchived ? ICON.back : ICON.archive)}{showArchived ? 'Back to notes' : `Show archived${archivedCount ? ` (${archivedCount})` : ''}`}</MenuItem>
          <MenuItem value="select-all" shortcut="mod+a" disabled={!visible.length}>{@render mi(ICON.all)}Select all</MenuItem>
        {/if}
      {/snippet}
    </MenuContent>
  </Menu>

  <Popover container={popupRoot} controller={iconPop} onOpenChange={(o) => (iconOpen = o)}>
    <PopoverContent
      class="pop-icon"
      side={iconSide}
      sideOffset={iconOffset}
      align="start"
      initialFocus="[data-autofocus]"
      finalFocus={() => (iconFor ? rowEl(iconFor) : sideEl?.querySelector<HTMLElement>('.bulk [aria-label="Icon"]')) ?? null}
    >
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
    <PopoverContent
      class="pop-group"
      side={groupSide}
      sideOffset={groupOffset}
      align="start"
      initialFocus="input"
      finalFocus={() => (groupSide === 'bottom' && anchor ? rowEl(anchor.key) : sideEl?.querySelector<HTMLElement>('.bulk [aria-label="Group"]')) ?? null}
    >
      <PopoverTitle class="pop-title">Group into a new page</PopoverTitle>
      <form class="group-form" onsubmit={finishGroup}>
        <Input bind:value={groupName} placeholder="Name of the new page" aria-label="Name of the new page" />
        <Button type="submit" class="go">Group</Button>
      </form>
    </PopoverContent>
  </Popover>

  <Popover container={popupRoot} controller={movePop}>
    <PopoverContent class="pop-move" style="width:{moveW}px" side="bottom" align="start" initialFocus="input" finalFocus={() => (moveFor ? rowEl(moveFor.key) : null)}>
      <PopoverTitle class="pop-title">{moveFor && moveFor.ids.length > 1 ? `Move ${moveFor.ids.length} notes to` : `Move “${fullTitleOf(byId.get(moveFor?.ids[0] ?? ''))}” to`}</PopoverTitle>
      <Input
        class="move-q"
        bind:value={moveQ}
        placeholder="Search pages"
        aria-label="Search pages"
        role="combobox"
        aria-expanded="true"
        aria-controls="{uid}-move-list"
        aria-activedescendant={moveAt >= 0 ? `${uid}-move-${moveAt}` : undefined}
        spellcheck="false"
        onkeydown={onMoveKey}
      />
      <div class="move-list" id="{uid}-move-list" role="listbox" aria-label="Pages">
        {#each moveOpts as o, i (o.id)}
          <!-- the keys are the search field's (a combobox): it moves the active option -->
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <div
            id="{uid}-move-{i}"
            class="move-opt"
            role="option"
            tabindex="-1"
            aria-selected={i === moveAt}
            aria-disabled={o.here}
            data-active={i === moveAt ? '' : undefined}
            data-here={o.here ? '' : undefined}
            style="--d:{o.depth}"
            onpointermove={() => !o.here && (moveAt = i)}
            onclick={() => !o.here && pickMove(o.id)}
          >
            {#if o.id}<NoteIcon icon={o.icon} fallback={o.task ? 'check' : 'file'} />{:else}<svg class="ni" viewBox="0 0 24 24" aria-hidden="true"><path d={LINE_ICONS.home} /></svg>{/if}
            <span class="t">{o.title}</span>
            {#if o.here}<span class="m">here</span>{/if}
          </div>
        {:else}
          <p class="empty">no pages match</p>
        {/each}
      </div>
    </PopoverContent>
  </Popover>

  <AlertDialog container={popupRoot} controller={confirmDelete.controller}>
    <AlertDialogBackdrop class="dlg-backdrop" />
    <!-- focus goes back to a row in askDelete, the rows it was on may be gone -->
    <AlertDialogContent class="dlg" finalFocus="none">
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
