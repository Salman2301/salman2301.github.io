<script lang="ts">
  import { tick } from 'svelte';
  import { isTouch } from '../../core/device';
  import { projects, tasks } from '../../core/tasks';
  import IconPicker from './IconPicker.svelte';
  import NoteIcon from './NoteIcon.svelte';
  import { deleteNotes, groupNotes, moveNotes, reorderNotes, setArchivedMany, setIcon, setParent, setPinned, timeAgo, titleOf, topmost, type Note } from './store';

  /** The notes of this view (the space's notes, or its archived ones), sorted. */
  export let list: Note[] = [];
  /** Every note, to name a search result's parent. */
  export let all: Note[] = [];
  export let currentId: string | undefined = undefined;
  export let expanded: Set<string> = new Set();
  export let closed: string[] = ['tasks'];
  export let showArchived = false;
  export let archivedCount = 0;
  export let overlay = false;
  export let onOpen: (id: string) => void = () => {};
  export let onNew: (parentId?: string) => void = () => {};
  export let onExpand: (ids: Iterable<string>, on: boolean) => void = () => {};
  export let onSections: (closed: string[]) => void = () => {};
  export let onImport: () => void = () => {};
  export let onArchivedView: (on: boolean) => void = () => {};

  let search = '';
  let listEl: HTMLElement;
  const touch = isTouch();

  /* ------------------------------------------------------------ what shows */

  interface Row {
    key: string;
    note: Note;
    depth: number;
    kids: number;
    meta?: string;
  }
  interface Section {
    id: string;
    label: string;
    rows: Row[];
    count: number;
    tree: boolean;
  }

  $: byId = new Map(all.map((n) => [n.id, n] as const));
  $: taskNoteIds = new Set($tasks.map((t) => t.noteId).filter(Boolean) as string[]);
  $: searching = !!search.trim();
  $: parentKey = treeParents(list);
  $: sections = searching ? searchSections(list, search) : buildSections(list, parentKey, expanded, taskNoteIds, showArchived);
  $: visible = sections.flatMap((s) => (closed.includes(s.id) ? [] : s.rows));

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

  function treeRows(notes: Note[], parents: Map<string, string>, open: Set<string>, skip: Set<string>): Row[] {
    const kids = new Map<string, Note[]>();
    for (const n of notes) {
      const p = parents.get(n.id) ?? '';
      if (!p && skip.has(n.id)) continue;
      if (!kids.has(p)) kids.set(p, []);
      kids.get(p)!.push(n);
    }
    const out: Row[] = [];
    const walk = (n: Note, depth: number) => {
      const mine = kids.get(n.id) ?? [];
      out.push({ key: `p:${n.id}`, note: n, depth, kids: mine.length });
      if (open.has(n.id)) for (const c of mine) walk(c, depth + 1);
    };
    for (const n of kids.get('') ?? []) walk(n, 0);
    return out;
  }

  function buildSections(notes: Note[], parents: Map<string, string>, open: Set<string>, taskIds: Set<string>, archived: boolean): Section[] {
    if (archived) {
      const rows = treeRows(notes, parents, open, new Set());
      return [{ id: 'archived', label: 'Archived', rows, count: notes.length, tree: true }];
    }
    // task notes at the top level fold into a group of their own; nested ones stay where they were put
    const loose = notes.filter((n) => taskIds.has(n.id) && !parents.get(n.id));
    const looseIds = new Set(loose.map((n) => n.id));
    const pages = treeRows(notes, parents, open, looseIds);
    const out: Section[] = [];
    const pinned = notes.filter((n) => n.pinned);
    if (pinned.length) out.push({ id: 'pinned', label: 'Pinned', rows: pinned.map((n) => ({ key: `f:${n.id}`, note: n, depth: 0, kids: 0 })), count: pinned.length, tree: false });
    if (notes.length > 8) {
      const recent = notes
        .filter((n) => !n.pinned && !looseIds.has(n.id))
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 4);
      out.push({ id: 'recent', label: 'Recent', rows: recent.map((n) => ({ key: `r:${n.id}`, note: n, depth: 0, kids: 0, meta: timeAgo(n.updatedAt) })), count: 0, tree: false });
    }
    out.push({ id: 'pages', label: 'Pages', rows: pages, count: notes.length - loose.length, tree: true });
    if (loose.length) {
      const rows = [...loose].sort((a, b) => b.updatedAt - a.updatedAt).map((n) => ({ key: `t:${n.id}`, note: n, depth: 0, kids: 0 }));
      out.push({ id: 'tasks', label: 'Task notes', rows, count: loose.length, tree: false });
    }
    return out;
  }

  function searchSections(notes: Note[], q: string): Section[] {
    const s = q.trim().toLowerCase();
    const hits = notes.filter((n) => n.body.toLowerCase().includes(s));
    // title matches first
    hits.sort((a, b) => Number(titleOf(b).toLowerCase().includes(s)) - Number(titleOf(a).toLowerCase().includes(s)));
    const rows = hits.map((n) => {
      const p = n.parentId ? byId.get(n.parentId) : undefined;
      return { key: `s:${n.id}`, note: n, depth: 0, kids: 0, meta: `${p ? `in ${titleOf(p)} · ` : ''}${timeAgo(n.updatedAt)}` };
    });
    return [{ id: 'search', label: `${hits.length} found`, rows, count: 0, tree: false }];
  }

  function toggleSection(id: string) {
    onSections(closed.includes(id) ? closed.filter((x) => x !== id) : [...closed, id]);
  }

  /* ------------------------------------------------------------ selection */

  // Click opens a note. Mod+click (or the box) adds it to the selection,
  // Shift+click selects the range from the last one picked. With notes
  // selected, the bar at the bottom acts on all of them.
  let selected = new Set<string>();
  /** The row a Shift+click range starts from (a note can show in two sections, so it is a row key). */
  let anchor: string | null = null;
  $: listed = new Set(list.map((n) => n.id));
  $: if ([...selected].some((id) => !listed.has(id))) selected = new Set([...selected].filter((id) => listed.has(id)));
  $: selecting = selected.size > 0;
  $: selectedNotes = list.filter((n) => selected.has(n.id));
  $: allPinned = selectedNotes.length > 0 && selectedNotes.every((n) => n.pinned);

  function toggleSelect(id: string, key?: string) {
    const next = new Set(selected);
    next.has(id) ? next.delete(id) : next.add(id);
    selected = next;
    anchor = key ?? visible.find((r) => r.note.id === id)?.key ?? null;
    confirmDelete = false;
  }

  function selectRange(toKey: string) {
    const keys = visible.map((r) => r.key);
    const to = keys.indexOf(toKey);
    // from the last row picked; else from the open note's row nearest to this one
    let from = anchor ? keys.indexOf(anchor) : -1;
    if (from < 0 && currentId) {
      const at = keys.map((k, i) => (k.slice(2) === currentId ? i : -1)).filter((i) => i >= 0);
      from = at.sort((a, b) => Math.abs(a - to) - Math.abs(b - to))[0] ?? -1;
    }
    if (from < 0 || to < 0) return toggleSelect(toKey.slice(2), toKey);
    const [a, b] = from < to ? [from, to] : [to, from];
    selected = new Set([...selected, ...visible.slice(a, b + 1).map((r) => r.note.id)]);
    confirmDelete = false;
  }

  function clearSelection() {
    selected = new Set();
    anchor = null;
    confirmDelete = false;
    grouping = false;
  }

  function onRowClick(e: MouseEvent, row: Row) {
    if (e.shiftKey) {
      e.preventDefault();
      selectRange(row.key);
    } else if (e.metaKey || e.ctrlKey || (selecting && touch)) {
      toggleSelect(row.note.id, row.key);
    } else {
      clearSelection();
      anchor = row.key;
      onOpen(row.note.id);
    }
  }

  function onBox(e: MouseEvent, row: Row) {
    e.stopPropagation();
    if (e.shiftKey) selectRange(row.key);
    else toggleSelect(row.note.id, row.key);
  }

  /* ------------------------------------------------------------ bulk actions */

  let confirmDelete = false;
  let grouping = false;
  let groupName = '';
  let groupInput: HTMLInputElement;

  const ids = () => [...selected];

  function bulkMove(e: Event) {
    const el = e.currentTarget as HTMLSelectElement;
    if (el.value) moveNotes(ids(), el.value);
    el.value = '';
    clearSelection();
  }

  function bulkArchive() {
    setArchivedMany(ids(), !showArchived);
    clearSelection();
  }

  function bulkDelete() {
    if (!confirmDelete) {
      confirmDelete = true;
      return;
    }
    deleteNotes(ids());
    clearSelection();
  }

  async function startGroup() {
    grouping = true;
    groupName = '';
    await tick();
    groupInput?.focus();
  }

  function finishGroup() {
    const name = groupName.trim();
    if (!name) return (grouping = false);
    // in list order, so the new page takes the place of the first of them
    const page = groupNotes(list.map((n) => n.id).filter((id) => selected.has(id)), name, 'folder');
    clearSelection();
    if (page) {
      onExpand([page.id], true);
      onOpen(page.id);
    }
  }

  /* ------------------------------------------------------------ icons */

  let picker: { x: number; y: number; ids: string[]; value?: string } | null = null;

  function pickIconFor(e: MouseEvent, note: Note) {
    e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const forIds = selected.has(note.id) ? ids() : [note.id];
    picker = { x: r.left, y: r.bottom + 4, ids: forIds, value: forIds.length === 1 ? note.icon : undefined };
  }

  function pickIconBulk(e: MouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    picker = { x: r.left, y: r.top - 8 - 300, ids: ids() };
  }

  function onPicked(e: CustomEvent<string>) {
    if (picker) setIcon(picker.ids, e.detail);
    picker = null;
  }

  /* ------------------------------------------------------------ dragging */

  // The top or bottom edge of a row puts the dragged notes before or after
  // it, the middle puts them inside. Dragging a selected note moves the
  // whole selection.
  type Zone = 'before' | 'after' | 'inside';
  let dragIds: string[] = [];
  let overId: string | null = null;
  let overZone: Zone = 'before';

  function onDragStart(e: DragEvent, id: string) {
    const order = visible.map((r) => r.note.id);
    dragIds = selected.has(id) ? topmost(selected, all).sort((a, b) => order.indexOf(a) - order.indexOf(b)) : [id];
    e.dataTransfer?.setData('text/plain', dragIds.join(','));
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  }

  function onDragOver(e: DragEvent, id: string) {
    if (!dragIds.length || dragIds.includes(id)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    overId = id;
    overZone = y < 0.3 ? 'before' : y > 0.7 ? 'after' : 'inside';
  }

  /** The notes sharing a tree parent, in order. */
  const siblingsOf = (parent: string) => list.filter((n) => (parentKey.get(n.id) ?? '') === parent).map((n) => n.id);

  /** Put `moving` under `parent` ('' = top level), from `index` on among its siblings. */
  function placeMany(moving: string[], parent: string, index: number) {
    const ok = moving.filter((id) => (parentKey.get(id) ?? '') === parent || setParent(id, parent || undefined));
    const sib = siblingsOf(parent).filter((x) => !ok.includes(x));
    sib.splice(Math.max(0, Math.min(index, sib.length)), 0, ...ok);
    reorderNotes(sib);
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    if (dragIds.length && overId && !dragIds.includes(overId)) {
      if (overZone === 'inside') {
        placeMany(dragIds, overId, Infinity);
        if (!expanded.has(overId)) onExpand([overId], true);
      } else {
        const parent = parentKey.get(overId) ?? '';
        const sib = siblingsOf(parent).filter((x) => !dragIds.includes(x));
        placeMany(dragIds, parent, sib.indexOf(overId) + (overZone === 'after' ? 1 : 0));
      }
    }
    endDrag();
  }

  function endDrag() {
    dragIds = [];
    overId = null;
  }

  /* ------------------------------------------------------------ keyboard */

  const focusRow = (key: string) => tick().then(() => (listEl?.querySelector(`[data-row="${key}"]`) as HTMLElement | null)?.focus());

  function onItemKey(e: KeyboardEvent, row: Row, tree: boolean) {
    const id = row.note.id;
    const mod = e.metaKey || e.ctrlKey;
    // Mod+Shift+arrows move a note in the tree
    if (mod && e.shiftKey && tree && !searching) {
      const parent = parentKey.get(id) ?? '';
      const sib = siblingsOf(parent);
      const i = sib.indexOf(id);
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const j = i + (e.key === 'ArrowUp' ? -1 : 1);
        if (i < 0 || j < 0 || j >= sib.length) return;
        [sib[i], sib[j]] = [sib[j], sib[i]];
        reorderNotes(sib);
      } else if (e.key === 'ArrowRight') {
        if (i < 1) return;
        placeMany([id], sib[i - 1], Infinity);
        onExpand([sib[i - 1]], true);
      } else if (e.key === 'ArrowLeft') {
        if (!parent) return;
        const up = parentKey.get(parent) ?? '';
        placeMany([id], up, siblingsOf(up).indexOf(parent) + 1);
      } else return;
      e.preventDefault();
      focusRow(row.key);
      return;
    }
    const keys = visible.map((r) => r.key);
    const at = keys.indexOf(row.key);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const next = visible[at + (e.key === 'ArrowDown' ? 1 : -1)];
      if (!next) return;
      e.preventDefault();
      if (e.shiftKey) {
        selected = new Set([...selected, id, next.note.id]);
        anchor ??= row.key;
      }
      focusRow(next.key);
    } else if (e.key === 'ArrowRight' && row.kids && !expanded.has(id)) {
      e.preventDefault();
      onExpand([id], true);
    } else if (e.key === 'ArrowLeft' && expanded.has(id)) {
      e.preventDefault();
      onExpand([id], false);
    } else if (e.key === ' ' || e.key === 'x') {
      e.preventDefault();
      toggleSelect(id, row.key);
    } else if (mod && e.key === 'a') {
      e.preventDefault();
      selected = new Set(visible.map((r) => r.note.id));
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && selecting) {
      e.preventDefault();
      bulkDelete();
    } else if (e.key === 'Escape' && selecting) {
      e.stopPropagation();
      clearSelection();
    }
  }

  function onSearchKey(e: KeyboardEvent) {
    if (e.key === 'Escape') search = '';
    else if (e.key === 'ArrowDown' && visible[0]) {
      e.preventDefault();
      focusRow(visible[0].key);
    } else if (e.key === 'Enter' && searching && visible[0]) {
      onOpen(visible[0].note.id);
    }
  }
</script>

<aside class="side" class:overlay class:selecting class:touch aria-label="Notes">
  <div class="side-head">
    <label class="search">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
      <input placeholder="Search notes" bind:value={search} on:keydown={onSearchKey} aria-label="Search notes" spellcheck="false" />
    </label>
    <button class="new" title="New page" on:click={() => onNew()}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>New
    </button>
  </div>

  <div class="list" bind:this={listEl} role="tree" aria-multiselectable="true">
    {#each sections as sec (sec.id)}
      {#if sections.length > 1 || sec.id === 'search' || sec.id === 'archived'}
        <button class="sec" aria-expanded={!closed.includes(sec.id)} on:click={() => toggleSection(sec.id)}>
          <svg class="caret" class:open={!closed.includes(sec.id)} viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4l4 4-4 4" /></svg>
          <span>{sec.label}</span>
          {#if sec.count}<span class="n">{sec.count}</span>{/if}
          {#if sec.id === 'pages'}<span class="sec-add" role="presentation" title="New page" on:click|stopPropagation={() => onNew()}>+</span>{/if}
        </button>
      {/if}
      {#if !closed.includes(sec.id)}
        <ul class:tree={sec.tree}>
          {#each sec.rows as row (row.key)}
            {@const n = row.note}
            <li
              draggable={sec.tree && !searching}
              style="--depth:{row.depth}"
              class:dragging={dragIds.includes(n.id)}
              class:drop-before={sec.tree && overId === n.id && overZone === 'before'}
              class:drop-after={sec.tree && overId === n.id && overZone === 'after'}
              class:drop-inside={sec.tree && overId === n.id && overZone === 'inside'}
              on:dragstart={(e) => onDragStart(e, n.id)}
              on:dragover={(e) => sec.tree && onDragOver(e, n.id)}
              on:drop={onDrop}
              on:dragend={endDrag}
            >
              <div class="row" class:active={currentId === n.id} class:sel={selected.has(n.id)}>
                <button class="box" class:on={selected.has(n.id)} role="checkbox" aria-checked={selected.has(n.id)} aria-label="Select {titleOf(n)}" tabindex="-1" on:click={(e) => onBox(e, row)} />
                {#if sec.tree}
                  {#if row.kids}
                    <button class="tw" class:open={expanded.has(n.id)} tabindex="-1" aria-label={expanded.has(n.id) ? 'Close' : 'Open'} on:click={() => onExpand([n.id], !expanded.has(n.id))}>
                      <svg viewBox="0 0 16 16"><path d="M6 4l4 4-4 4" /></svg>
                    </button>
                  {:else}
                    <span class="tw" aria-hidden="true" />
                  {/if}
                {/if}
                <button class="ico" tabindex="-1" title="Change icon" aria-label="Change the icon of {titleOf(n)}" on:click={(e) => pickIconFor(e, n)}>
                  <NoteIcon icon={n.icon} fallback={taskNoteIds.has(n.id) ? 'check' : 'file'} />
                </button>
                <button
                  class="item"
                  role="treeitem"
                  aria-selected={selected.has(n.id)}
                  aria-expanded={sec.tree && row.kids ? expanded.has(n.id) : undefined}
                  data-row={row.key}
                  title="{titleOf(n)} · {timeAgo(n.updatedAt)}{row.kids ? ` · ${row.kids} sub-page${row.kids === 1 ? '' : 's'}` : ''}"
                  on:click={(e) => onRowClick(e, row)}
                  on:keydown={(e) => onItemKey(e, row, sec.tree)}
                  on:contextmenu={(e) => {
                    if (!touch) return;
                    e.preventDefault();
                    toggleSelect(n.id, row.key);
                  }}
                >
                  <span class="t">{titleOf(n)}</span>
                  {#if row.meta}<span class="m">{row.meta}</span>{:else if row.kids && !expanded.has(n.id)}<span class="m">{row.kids}</span>{/if}
                </button>
                {#if sec.tree && !showArchived}
                  <button class="add" tabindex="-1" title="Add a sub-page" aria-label="Add a sub-page to {titleOf(n)}" on:click={() => onNew(n.id)}>+</button>
                {/if}
              </div>
            </li>
          {/each}
          {#if sec.rows.length === 0}
            <li class="empty">
              {#if searching}no matches{:else if showArchived}nothing archived here{:else}
                no pages yet. <button class="link" on:click={() => onNew()}>Write one</button>
              {/if}
            </li>
          {/if}
        </ul>
      {/if}
    {/each}
  </div>

  {#if selecting}
    <div class="bulk" role="toolbar" aria-label="Selected notes">
      {#if grouping}
        <form class="group" on:submit|preventDefault={finishGroup}>
          <input bind:this={groupInput} bind:value={groupName} placeholder="Name of the new page" aria-label="Name of the new page" on:keydown={(e) => e.key === 'Escape' && (grouping = false)} />
          <button type="submit" class="go">Group</button>
        </form>
      {:else}
        <div class="bulk-top">
          <span class="c">{selected.size} selected</span>
          <button class="x" title="Clear the selection (Esc)" on:click={clearSelection}>Clear</button>
        </div>
        <div class="acts">
          <label class="a" title="Move to another space">
            <svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            <select on:change={bulkMove} aria-label="Move to space">
              <option value="">Move to…</option>
              {#each $projects as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
            </select>
          </label>
          {#if !showArchived}
            <button class="a" title="Put them under a new page" on:click={startGroup}><svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg></button>
          {/if}
          <button class="a" title="Set an icon" on:click={pickIconBulk}><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01" /></svg></button>
          {#if !showArchived}
            <button class="a" class:on={allPinned} title={allPinned ? 'Unpin' : 'Pin'} on:click={() => setPinned(ids(), !allPinned)}><svg viewBox="0 0 24 24"><path d="M12 17v4M8 3h8l-1 6 3 4H6l3-4z" /></svg></button>
          {/if}
          <button class="a" title={showArchived ? 'Restore' : 'Archive'} on:click={bulkArchive}><svg viewBox="0 0 24 24"><path d="M3 4h18v4H3zM5 8v11h14V8M10 12h4" /></svg></button>
          <button class="a danger" class:armed={confirmDelete} title="Delete" on:click={bulkDelete}>
            {#if confirmDelete}Delete {selected.size}?{:else}<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg>{/if}
          </button>
        </div>
      {/if}
    </div>
  {:else}
    <div class="side-foot">
      {#if showArchived}
        <button on:click={() => onArchivedView(false)}>← notes</button>
      {:else}
        <button on:click={onImport}>import .md</button>
        <button on:click={() => onArchivedView(true)} title="Notes you archived, and notes of cleared tasks">archived{archivedCount ? ` (${archivedCount})` : ''}</button>
      {/if}
      <span class="hint" title="Mod+click or Space selects; Shift+click selects a range">{touch ? 'hold to select' : '⌘-click to select'}</span>
    </div>
  {/if}
</aside>

{#if picker}
  <IconPicker x={picker.x} y={Math.max(8, picker.y)} value={picker.value} on:pick={onPicked} on:close={() => (picker = null)} />
{/if}

<style>
  .side {
    --sel: #3b82f6;
    display: flex;
    flex-direction: column;
    width: 248px;
    flex: 0 0 248px;
    border-right: 1px solid color-mix(in srgb, var(--bg2) 80%, transparent);
    background: color-mix(in srgb, var(--bg2) 14%, var(--bg1));
    min-height: 0;
    position: relative;
  }
  .side.overlay {
    position: absolute;
    inset: 0 auto 0 0;
    z-index: 5;
    width: min(280px, 88%);
    box-shadow: 12px 0 30px -12px rgba(0, 0, 0, 0.6);
  }
  svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .side-head {
    display: flex;
    gap: 6px;
    padding: 8px;
  }
  .search {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 8px;
    border-radius: 7px;
    border: 1px solid color-mix(in srgb, var(--bg2) 80%, transparent);
    background: var(--bg1);
    color: var(--t1);
  }
  .search:focus-within {
    border-color: var(--hl1);
  }
  .search svg {
    width: 13px;
    height: 13px;
    flex: 0 0 13px;
  }
  .search input {
    flex: 1;
    min-width: 0;
    padding: 5px 0;
    border: 0;
    background: none;
    color: var(--t2);
    font: inherit;
    font-size: 12px;
    outline: none;
  }
  .new {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 0 10px 0 7px;
    border-radius: 7px;
    background: var(--hl1);
    color: var(--bg1);
    font-weight: 700;
    font-size: 12px;
  }
  .new svg {
    width: 13px;
    height: 13px;
    stroke-width: 2.4;
  }
  .new:hover {
    filter: brightness(1.1);
  }
  .list {
    flex: 1;
    overflow: auto;
    padding: 0 6px 8px;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .sec {
    display: flex;
    align-items: center;
    gap: 4px;
    width: 100%;
    margin-top: 8px;
    padding: 3px 4px;
    border-radius: 5px;
    color: var(--t1);
    font-size: 10.5px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    text-align: left;
  }
  .sec:hover {
    color: var(--t2);
  }
  .sec .n {
    letter-spacing: 0;
    opacity: 0.7;
  }
  .caret {
    width: 9px;
    height: 9px;
    stroke-width: 2.2;
    transition: transform 0.12s;
  }
  .caret.open {
    transform: rotate(90deg);
  }
  .sec-add {
    margin-left: auto;
    padding: 0 4px;
    font-size: 14px;
    line-height: 1;
    opacity: 0;
  }
  .sec:hover .sec-add {
    opacity: 1;
  }
  .sec-add:hover {
    color: var(--hl1);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 2px;
    padding-left: calc(var(--depth, 0) * 14px);
    border-radius: 6px;
    min-height: 26px;
  }
  .row:hover {
    background: color-mix(in srgb, var(--bg2) 50%, transparent);
  }
  .row.active {
    background: color-mix(in srgb, var(--hl1) 18%, transparent);
  }
  .row.active .t {
    color: var(--hl1);
  }
  .row.sel {
    background: color-mix(in srgb, var(--sel) 22%, transparent);
    box-shadow: inset 2px 0 0 var(--sel);
  }
  /* the box shows on hover, and on every row once something is selected */
  .box {
    flex: 0 0 0;
    width: 0;
    height: 13px;
    margin-left: 2px;
    border: 1.5px solid color-mix(in srgb, var(--t1) 70%, transparent);
    border-radius: 3px;
    display: grid;
    place-items: center;
    overflow: hidden;
    opacity: 0;
    transition: opacity 0.1s;
  }
  .row:hover .box,
  .selecting .box {
    flex-basis: 13px;
    width: 13px;
    opacity: 1;
    margin-right: 3px;
  }
  .box.on {
    background: var(--sel);
    border-color: var(--sel);
  }
  .box.on::after {
    content: '';
    width: 6px;
    height: 3px;
    border: 2px solid #fff;
    border-top: 0;
    border-right: 0;
    transform: rotate(-45deg) translate(1px, -1px);
  }
  .tw {
    flex: 0 0 16px;
    height: 18px;
    display: grid;
    place-items: center;
    border-radius: 4px;
    color: var(--t1);
  }
  button.tw:hover {
    background: color-mix(in srgb, var(--bg2) 70%, transparent);
    color: var(--hl1);
  }
  .tw svg {
    width: 10px;
    height: 10px;
    stroke-width: 2;
    transition: transform 0.12s;
  }
  .tw.open svg {
    transform: rotate(90deg);
  }
  .ico {
    flex: 0 0 22px;
    height: 22px;
    display: grid;
    place-items: center;
    border-radius: 5px;
    color: var(--t1);
  }
  .ico:hover {
    background: color-mix(in srgb, var(--bg2) 80%, transparent);
    color: var(--t2);
  }
  .item {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: baseline;
    gap: 6px;
    padding: 4px 4px 4px 2px;
    text-align: left;
    color: var(--t2);
    border-radius: 5px;
  }
  .item:focus-visible {
    outline: 1px solid var(--hl1);
    outline-offset: -1px;
  }
  .t {
    flex: 1;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .m {
    flex: 0 0 auto;
    font-size: 10.5px;
    color: var(--t1);
    max-width: 50%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .add {
    flex: 0 0 18px;
    height: 18px;
    margin-right: 2px;
    border-radius: 4px;
    color: var(--t1);
    font-size: 14px;
    line-height: 1;
    opacity: 0;
  }
  .row:hover .add,
  .add:focus-visible {
    opacity: 1;
  }
  .add:hover {
    color: var(--hl1);
    background: color-mix(in srgb, var(--bg2) 70%, transparent);
  }
  li[draggable='true'] .item {
    cursor: grab;
  }
  li.dragging {
    opacity: 0.4;
  }
  li.drop-before .row {
    box-shadow: inset 0 2px 0 var(--hl1);
  }
  li.drop-after .row {
    box-shadow: inset 0 -2px 0 var(--hl1);
  }
  li.drop-inside .row {
    box-shadow: inset 0 0 0 1px var(--hl1);
    background: color-mix(in srgb, var(--hl1) 10%, transparent);
  }
  .empty {
    padding: 8px;
    font-size: 11.5px;
    color: var(--t1);
  }
  .link {
    color: var(--hl1);
    text-decoration: underline;
  }
  .side-foot {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 6px 10px;
    font-size: 11px;
    color: var(--t1);
    border-top: 1px dashed var(--bg2);
  }
  .side-foot button:hover {
    color: var(--hl1);
  }
  .hint {
    margin-left: auto;
    opacity: 0.6;
    white-space: nowrap;
  }
  .bulk {
    margin: 6px;
    padding: 7px 8px;
    border-radius: 10px;
    border: 1px solid color-mix(in srgb, var(--sel) 45%, var(--bg2));
    background: color-mix(in srgb, var(--sel) 12%, var(--bg1));
    box-shadow: 0 8px 24px -8px rgba(0, 0, 0, 0.6);
  }
  .bulk-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 5px;
  }
  .c {
    color: color-mix(in srgb, var(--sel) 55%, #fff);
    font-weight: 700;
    font-size: 12px;
  }
  .x {
    font-size: 11px;
    color: var(--t1);
  }
  .x:hover {
    color: var(--t2);
  }
  .acts {
    display: flex;
    gap: 2px;
  }
  .a {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-width: 28px;
    height: 26px;
    padding: 0 6px;
    border-radius: 6px;
    color: var(--t2);
    font-size: 11.5px;
    cursor: pointer;
  }
  .a:first-child {
    flex: 1;
    justify-content: flex-start;
  }
  .a:hover,
  .a.on {
    background: color-mix(in srgb, var(--bg2) 70%, transparent);
  }
  .a.on {
    color: var(--hl1);
  }
  .a svg {
    width: 14px;
    height: 14px;
    flex: 0 0 14px;
  }
  .a select {
    appearance: none;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
    outline: none;
    min-width: 0;
    width: 100%;
  }
  .a select option {
    background: var(--bg1);
    color: var(--t2);
  }
  .a.danger {
    color: #f87171;
  }
  .a.armed {
    background: #f87171;
    color: var(--bg1);
    font-weight: 700;
  }
  .group {
    display: flex;
    gap: 4px;
  }
  .group input {
    flex: 1;
    min-width: 0;
    padding: 5px 8px;
    border-radius: 6px;
    border: 1px solid var(--bg2);
    background: var(--bg1);
    color: var(--t2);
    font: inherit;
    font-size: 12px;
    outline: none;
  }
  .group input:focus {
    border-color: var(--sel);
  }
  .go {
    padding: 0 10px;
    border-radius: 6px;
    background: var(--sel);
    color: #fff;
    font-weight: 700;
    font-size: 12px;
  }
</style>
