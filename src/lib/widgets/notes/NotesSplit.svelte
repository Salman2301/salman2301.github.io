<script lang="ts">
  // The note list beside the editor, in a UI SDK Resizable: drag the edge
  // or use the arrow keys on it; a double-click puts it back to 248px. The
  // width is kept in pixels per pane: Resizable works in percent, so the
  // group is controlled with the layout that width makes at the pane's
  // current size (a pane or window resize keeps the px, and saves nothing).
  // A narrow pane shows the list over the editor instead, with a scrim.
  import { untrack, type Snippet } from 'svelte';
  import { Resizable, ResizableHandle, ResizablePanel } from '@ui-sdk/svelte/resizable';

  interface Props {
    /** The list sits beside the editor (else over it, or hidden). */
    docked: boolean;
    /** The list shows over the editor. */
    overlay: boolean;
    /** The saved width in px. */
    width?: number;
    onWidth: (px: number) => void;
    /** A press on the scrim beside the overlay list. */
    onCloseOverlay?: () => void;
    sidebar: Snippet;
    main: Snippet;
  }
  let { docked, overlay, width = undefined, onWidth, onCloseOverlay = () => {}, sidebar, main }: Props = $props();

  const DEFAULT = 248;
  const MIN = 180;
  const MAX = 480;
  /** The editor keeps at least this much, so a wide list in a small pane can't squeeze it away. */
  const MAIN_MIN = 280;
  const clamp = (px: number) => Math.round(Math.max(MIN, Math.min(MAX, px)));
  const px = $derived(clamp(typeof width === 'number' && width > 0 ? width : DEFAULT));

  const uid = $props.id();
  const sideId = `notes-side-${uid}`;
  let group = $state<HTMLElement>();
  /** The group's width (the handle is 1px of it). */
  let total = $state(0);
  /** The width while the edge is dragged or stepped, before it is saved. */
  let live = $state<number | null>(null);
  const shown = $derived(Math.max(MIN, Math.min(live ?? px, total > 0 ? total - 1 - MAIN_MIN : Infinity)));
  const pct = (w: number) => Math.max(0, Math.min(100, (w / Math.max(1, total)) * 100));
  const layout = $derived(total > 0 ? [pct(shown), 100 - pct(shown)] : undefined);
  const toPx = (l: number[]) => clamp((l[0] / 100) * total);

  // once the saved width catches up, show it
  $effect(() => {
    px;
    untrack(() => (live = null));
  });

  function onChange(l: number[], d: { reason?: string }) {
    // the pane resizing isn't a new width: the layout follows `total` instead
    if (d.reason === 'resize') return;
    live = toPx(l);
  }

  function commit(l: number[], d: { reason?: string }) {
    if (d.reason === 'resize') return;
    const next = toPx(l);
    if (next !== px) onWidth(next);
    else live = null;
  }

  const handleEl = () => group?.querySelector<HTMLElement>('[data-slot="resizable-handle"]');

  /** A press on the edge (or within its hit area, which reaches past it) leaves it focused, so the arrow keys work next.
   *  Focus from a press shows no ring (data-pointer): only the keyboard's does. */
  function onDown(e: PointerEvent) {
    if (e.button !== 0) return;
    setTimeout(() => {
      const h = handleEl();
      if (h && (h.matches('[data-dragging], [data-hovering]') || h.contains(e.target as Node))) {
        h.dataset.pointer = '';
        h.focus({ preventScroll: true });
        const clear = () => {
          delete h.dataset.pointer;
          h.removeEventListener('blur', clear);
          h.removeEventListener('keydown', clear);
        };
        h.addEventListener('blur', clear);
        h.addEventListener('keydown', clear);
      }
    }, 0);
  }

  function reset(e: MouseEvent) {
    e.preventDefault();
    live = null;
    if (px !== DEFAULT) onWidth(DEFAULT);
  }
</script>

<div class="split" bind:this={group} bind:clientWidth={total} onpointerdowncapture={onDown}>
  {#if docked}
    <Resizable class="split-group" {layout} onLayoutChange={onChange} onLayoutCommit={commit}>
      <ResizablePanel id={sideId} class="split-side" defaultSize="{px}px" minSize="{MIN}px" maxSize="{MAX}px">
        {@render sidebar()}
      </ResizablePanel>
      <ResizableHandle
        class="split-handle"
        aria-label="Resize the note list"
        aria-valuenow={Math.round(shown)}
        aria-valuemin={MIN}
        aria-valuemax={Math.max(MIN, Math.min(MAX, total - MAIN_MIN))}
        aria-valuetext="{Math.round(shown)} pixels"
        title="Drag to resize, double-click to reset"
        ondblclick={reset}
      />
      <ResizablePanel class="split-main" minSize="{MAIN_MIN}px">
        {@render main()}
      </ResizablePanel>
    </Resizable>
  {:else}
    {@render main()}
    {#if overlay}
      <button type="button" class="split-scrim" aria-label="Close the note list" tabindex="-1" onclick={onCloseOverlay}></button>
      {@render sidebar()}
    {/if}
  {/if}
</div>
