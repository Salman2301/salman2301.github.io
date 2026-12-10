<script lang="ts">
  // The bar above the editor: list toggle, icon, breadcrumb, view mode,
  // space and the note's actions, from UI SDK parts. In a narrow pane the
  // actions (and below that the mode and space too) fold into a "…" Menu.
  import { AlertDialog, AlertDialogBackdrop, AlertDialogClose, AlertDialogContent, AlertDialogDescription, AlertDialogTitle, createConfirm } from '@ui-sdk/svelte/alert-dialog';
  import { Button } from '@ui-sdk/svelte/button';
  import { Menu, MenuContent, MenuItem, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuSub, MenuSubContent, MenuSubTrigger, MenuTrigger } from '@ui-sdk/svelte/menu';
  import { Popover, PopoverContent, PopoverTrigger, createPopoverController } from '@ui-sdk/svelte/popover';
  import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from '@ui-sdk/svelte/segmented-control';
  import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ui-sdk/svelte/select';
  import type { DialogContentState } from '@ui-sdk/svelte/dialog';
  import { Toolbar } from '@ui-sdk/svelte/toolbar';
  import { Tooltip, TooltipContent, createTooltipController, type TooltipContentState } from '@ui-sdk/svelte/tooltip';
  import { projects } from '../../core/tasks';
  import IconPicker from './IconPicker.svelte';
  import NoteIcon from './NoteIcon.svelte';
  import TipButton from './TipButton.svelte';
  import { fullTitleOf, notes, noteSpace, setIcon, type Note } from './store';

  type Mode = 'live' | 'source' | 'read';
  interface Props {
    current?: Note;
    crumbs: Note[];
    mode: Mode;
    showComments: boolean;
    openComments: number;
    onToggleList: () => void;
    onOpen: (id: string) => void;
    onMode: (mode: Mode) => void;
    onMove: (spaceId: string) => void;
    onPin: () => void;
    onArchive: (on: boolean) => void;
    onComments: () => void;
    onExport: () => void;
    /** Delete this note (the one the dialog named, even if another is open by then). */
    onDelete: (id: string) => void;
  }
  let { current = undefined, crumbs, mode, showComments, openComments, onToggleList, onOpen, onMode, onMove, onPin, onArchive, onComments, onExport, onDelete }: Props = $props();

  const MODES: { id: Mode; title: string }[] = [
    { id: 'live', title: 'Live preview: rendered, the line you edit shows its markdown' },
    { id: 'source', title: 'Source: plain markdown' },
    { id: 'read', title: 'Reading view' },
  ];

  const tip = createTooltipController<string>();
  const iconPop = createPopoverController();
  const confirmDelete = createConfirm<{ id: string; title: string }>();
  let barEl = $state<HTMLElement>();
  /** Below this the bar has no room for the mode and space controls (see notes-ui.css), so "…" has them. */
  let barW = $state(1000);
  const compact = $derived(barW <= 440);
  /** Popups render outside the Resizable (see NoteSidebar). */
  const popupRoot = $derived(barEl?.closest('.notes') ?? undefined);

  async function askDelete() {
    if (!current) return;
    // the note asked about, not whichever is open when the answer comes
    const id = current.id;
    if (await confirmDelete({ id, title: fullTitleOf(current) })) onDelete(id);
  }

  function runMore(v: string) {
    if (v === 'pin') onPin();
    else if (v === 'archive') onArchive(true);
    else if (v === 'restore') onArchive(false);
    else if (v === 'comments') onComments();
    else if (v === 'export') onExport();
    else if (v === 'delete') askDelete();
    else if (v.startsWith('move:')) onMove(v.slice(5));
  }
</script>

<div class="bar" bind:this={barEl} bind:clientWidth={barW}>
  <Toolbar class="bar-tools" aria-label="Note list">
    <TipButton {tip} hint="Toggle the note list" class="icon-btn" aria-label="Toggle note list" onclick={onToggleList}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><line x1="2.5" y1="4" x2="13.5" y2="4" /><line x1="2.5" y1="8" x2="13.5" y2="8" /><line x1="2.5" y1="12" x2="13.5" y2="12" /></svg>
    </TipButton>
  </Toolbar>
  {#if current}
    <Popover container={popupRoot} controller={iconPop}>
      <PopoverTrigger class="title-ico" aria-label="Change icon" title="Change icon">
        <NoteIcon icon={current.icon} size={15} />
      </PopoverTrigger>
      <PopoverContent class="pop-icon" side="bottom" align="start" initialFocus="[data-autofocus]">
        <IconPicker
          value={current.icon}
          onPick={(icon) => {
            if (current) setIcon([current.id], icon);
            iconPop.close();
          }}
        />
      </PopoverContent>
    </Popover>
  {/if}
  {#if !current}
    <span class="title empty">no note open</span>
  {:else}
  <span class="title">
    {#each crumbs as c (c.id)}<Button class="crumb" title="Open {fullTitleOf(c)}" onclick={() => onOpen(c.id)}>{fullTitleOf(c)}</Button><span class="sep">/</span>{/each}{fullTitleOf(current)}{#if current?.archived}<span class="arch"> archived</span>{/if}
  </span>
  {/if}
  <SegmentedControl class="modes" aria-label="View mode" value={mode} onValueChange={(v) => v && onMode(v as Mode)}>
    <SegmentedControlIndicator class="modes-ind" />
    {#each MODES as m (m.id)}
      <SegmentedControlItem class="mode" value={m.id} title={m.title}>{m.id}</SegmentedControlItem>
    {/each}
  </SegmentedControl>
  {#if current}
    <Select container={popupRoot} items={$projects.map((p) => ({ value: p.id, label: p.name }))} value={noteSpace(current)} onValueChange={(v) => v && onMove(String(v))}>
      <SelectTrigger class="space-pick" aria-label="Space" title="Space this note belongs to"
        ><SelectValue /><svg class="chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg></SelectTrigger
      >
      <SelectContent class="pop-list">
        {#each $projects as p (p.id)}<SelectItem value={p.id}>{p.name}</SelectItem>{/each}
      </SelectContent>
    </Select>
    <Toolbar class="bar-tools bar-acts" aria-label="Note actions">
      {#if current.archived}
        <TipButton {tip} hint="Put it back in the note list" class="txt" onclick={() => onArchive(false)}>restore</TipButton>
      {:else}
        <TipButton {tip} hint="Pin to the top" class="txt" aria-pressed={!!current.pinned} onclick={onPin}>{current.pinned ? 'unpin' : 'pin'}</TipButton>
        <TipButton {tip} hint="Move it out of the list, to the archived notes" class="txt" onclick={() => onArchive(true)}>archive</TipButton>
      {/if}
      <TipButton {tip} hint="Comments on this note. Select text and press Mod+Alt+M to add one" class="txt {showComments ? 'on' : ''}" aria-pressed={showComments} onclick={onComments}
        >comments{#if openComments}<span class="count">{openComments}</span>{/if}</TipButton
      >
      <TipButton {tip} hint="Download as .md" class="txt" onclick={onExport}>export</TipButton>
      <TipButton {tip} hint="Delete this note" class="txt danger" onclick={askDelete}>delete</TipButton>
    </Toolbar>
    <Menu container={popupRoot} onAction={runMore}>
      <MenuTrigger class="bar-more icon-btn" aria-label="More actions" title="More actions">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h.01M12 12h.01M18 12h.01" /></svg>
      </MenuTrigger>
      <MenuContent class="pop-menu" align="end">
        {#if compact}
          <MenuRadioGroup value={mode} onValueChange={(v) => v && onMode(v as Mode)}>
            {#each MODES as m (m.id)}<MenuRadioItem value={m.id}>View: {m.id}</MenuRadioItem>{/each}
          </MenuRadioGroup>
          <MenuSub>
            <MenuSubTrigger>Move to space…</MenuSubTrigger>
            <MenuSubContent class="pop-menu">
              {#each $projects as p (p.id)}<MenuItem value={'move:' + p.id}>{p.name}</MenuItem>{/each}
            </MenuSubContent>
          </MenuSub>
          <MenuSeparator />
        {/if}
        {#if current.archived}
          <MenuItem value="restore">Restore</MenuItem>
        {:else}
          <MenuItem value="pin">{current.pinned ? 'Unpin' : 'Pin'}</MenuItem>
          <MenuItem value="archive">Archive</MenuItem>
        {/if}
        <MenuItem value="comments">{showComments ? 'Hide comments' : 'Comments'}{openComments ? ` (${openComments})` : ''}</MenuItem>
        <MenuItem value="export">Export .md</MenuItem>
        <MenuSeparator />
        <MenuItem value="delete" destructive>Delete…</MenuItem>
      </MenuContent>
    </Menu>
  {/if}
  <AlertDialog container={popupRoot} controller={confirmDelete.controller}>
    <AlertDialogBackdrop class="dlg-backdrop" />
    <AlertDialogContent class="dlg">
      {#snippet children(s: DialogContentState<{ id: string; title: string }>)}
        <AlertDialogTitle class="dlg-title">Delete “{s.payload?.title ?? ''}”?</AlertDialogTitle>
        <AlertDialogDescription class="dlg-text"
          >{s.payload && $notes.some((n) => n.parentId === s.payload?.id) ? 'Its sub-pages move up a level. ' : ''}This can't be undone here.</AlertDialogDescription
        >
        <div class="dlg-row">
          <AlertDialogClose class="dlg-btn">Cancel</AlertDialogClose>
          <AlertDialogClose class="dlg-btn danger" value="confirm">Delete</AlertDialogClose>
        </div>
      {/snippet}
    </AlertDialogContent>
  </AlertDialog>
  <Tooltip controller={tip}>
    <TooltipContent class="tip" side="bottom">
      {#snippet children(s: TooltipContentState<string>)}{s.payload ?? ''}{/snippet}
    </TooltipContent>
  </Tooltip>
</div>
