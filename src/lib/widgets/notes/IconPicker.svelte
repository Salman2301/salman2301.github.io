<script lang="ts">
  import { createEventDispatcher, onMount } from 'svelte';
  import { EMOJI, ICON_COLORS, ICON_NAMES, LINE_ICONS, normalizeIcon, parseIcon } from './icons';

  /** Where it opens (viewport px): it stays on screen. */
  export let x = 0;
  export let y = 0;
  export let value: string | undefined = undefined;

  const dispatch = createEventDispatcher<{ pick: string; close: void }>();
  const current = parseIcon(value);
  let tab: 'icons' | 'emoji' = current?.kind === 'emoji' ? 'emoji' : 'icons';
  let color = current?.kind === 'line' ? Object.keys(ICON_COLORS).find((k) => ICON_COLORS[k] === current.color) ?? '' : '';
  let query = '';
  let el: HTMLDivElement;
  let input: HTMLInputElement;

  $: q = query.trim().toLowerCase();
  $: icons = ICON_NAMES.filter((n) => !q || n.includes(q));
  $: emoji = EMOJI.filter(([e, words]) => !q || words.includes(q) || e === q);
  $: typed = tab === 'emoji' && query.trim() && !/^[a-z\s]+$/i.test(query.trim()) ? normalizeIcon(query).icon : undefined;

  let left = x;
  let top = y;
  onMount(() => {
    const r = el.getBoundingClientRect();
    left = Math.max(8, Math.min(x, window.innerWidth - r.width - 8));
    top = y + r.height > window.innerHeight - 8 ? Math.max(8, y - r.height - 8) : y;
    input?.focus();
  });

  const pick = (icon: string) => dispatch('pick', icon);

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      dispatch('close');
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (typed) pick(typed);
      else if (tab === 'icons' && icons[0]) pick(color ? `${icons[0]}:${color}` : icons[0]);
      else if (tab === 'emoji' && emoji[0]) pick(emoji[0][0]);
    }
  }

  function onWindowDown(e: PointerEvent) {
    if (el && !el.contains(e.target as Node)) dispatch('close');
  }
</script>

<svelte:window on:pointerdown|capture={onWindowDown} />

<!-- svelte-ignore a11y-no-noninteractive-element-interactions -->
<div class="picker" bind:this={el} style="left:{left}px;top:{top}px" role="dialog" aria-label="Choose an icon" on:keydown={onKey}>
  <div class="head">
    <div class="tabs" role="tablist">
      <button role="tab" aria-selected={tab === 'icons'} class:on={tab === 'icons'} on:click={() => (tab = 'icons')}>Icons</button>
      <button role="tab" aria-selected={tab === 'emoji'} class:on={tab === 'emoji'} on:click={() => (tab = 'emoji')}>Emoji</button>
    </div>
    {#if value}<button class="rm" on:click={() => pick('')}>Remove</button>{/if}
  </div>
  <input bind:this={input} bind:value={query} class="q" placeholder={tab === 'icons' ? 'Search icons' : 'Search, or paste any emoji'} spellcheck="false" aria-label="Search icons" />
  {#if tab === 'icons'}
    <div class="colors" role="radiogroup" aria-label="Colour">
      <button class="sw none" class:on={!color} title="Text colour" aria-label="Text colour" on:click={() => (color = '')} />
      {#each Object.entries(ICON_COLORS) as [name, hex]}
        <button class="sw" class:on={color === name} style="background:{hex}" title={name} aria-label={name} on:click={() => (color = name)} />
      {/each}
    </div>
    <div class="grid">
      {#each icons as name (name)}
        <button class="cell" title={name} aria-label={name} style={color ? `color:${ICON_COLORS[color]}` : ''} on:click={() => pick(color ? `${name}:${color}` : name)}>
          <svg viewBox="0 0 24 24"><path d={LINE_ICONS[name]} /></svg>
        </button>
      {/each}
      {#if !icons.length}<span class="none-found">no icon called that</span>{/if}
    </div>
  {:else}
    <div class="grid">
      {#if typed}<button class="cell emoji" title="Use {typed}" on:click={() => typed && pick(typed)}>{typed}</button>{/if}
      {#each emoji as [e, words] (e)}
        <button class="cell emoji" title={words} aria-label={words} on:click={() => pick(e)}>{e}</button>
      {/each}
      {#if !emoji.length && !typed}<span class="none-found">nothing found; paste an emoji</span>{/if}
    </div>
  {/if}
</div>

<style>
  .picker {
    position: fixed;
    z-index: 60;
    width: 272px;
    padding: 8px;
    border-radius: 10px;
    border: 1px solid var(--bg2);
    background: var(--bg1);
    box-shadow: 0 14px 40px -10px rgba(0, 0, 0, 0.7);
    font-size: 12px;
    color: var(--t2);
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 6px;
  }
  .tabs {
    display: flex;
    gap: 2px;
  }
  .tabs button,
  .rm {
    padding: 3px 8px;
    border-radius: 6px;
    color: var(--t1);
  }
  .tabs button.on {
    color: var(--t2);
    background: color-mix(in srgb, var(--bg2) 70%, transparent);
  }
  .rm:hover {
    color: var(--hl1);
  }
  .q {
    width: 100%;
    box-sizing: border-box;
    padding: 5px 8px;
    border-radius: 6px;
    border: 1px solid var(--bg2);
    background: color-mix(in srgb, var(--bg2) 20%, var(--bg1));
    color: var(--t2);
    font: inherit;
    outline: none;
  }
  .q:focus {
    border-color: var(--hl1);
  }
  .colors {
    display: flex;
    gap: 5px;
    margin: 7px 2px 2px;
  }
  .sw {
    width: 15px;
    height: 15px;
    border-radius: 50%;
    border: 2px solid transparent;
    outline: 1px solid transparent;
  }
  .sw.none {
    background: var(--t2);
  }
  .sw.on {
    border-color: var(--bg1);
    outline-color: var(--t2);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(8, 1fr);
    gap: 2px;
    max-height: 200px;
    overflow: auto;
    margin-top: 6px;
  }
  .cell {
    aspect-ratio: 1;
    display: grid;
    place-items: center;
    border-radius: 6px;
    color: var(--t2);
  }
  .cell:hover,
  .cell:focus-visible {
    background: color-mix(in srgb, var(--bg2) 70%, transparent);
  }
  .cell svg {
    width: 17px;
    height: 17px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .cell.emoji {
    font-size: 17px;
    line-height: 1;
  }
  .none-found {
    grid-column: 1 / -1;
    padding: 8px 4px;
    color: var(--t1);
  }
</style>
