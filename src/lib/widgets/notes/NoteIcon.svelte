<script lang="ts">
  import { LINE_ICONS, parseIcon } from './icons';

  /** The note's icon (emoji, or a line icon name like "folder:blue"). */
  export let icon: string | undefined = undefined;
  /** Shown when the note has no icon of its own. */
  export let fallback = 'file';
  export let size = 14;

  $: parsed = parseIcon(icon) ?? { kind: 'line' as const, value: fallback, color: undefined };
</script>

{#if parsed.kind === 'emoji'}
  <span class="ni emoji" style="--s:{size}px" aria-hidden="true">{parsed.value}</span>
{:else}
  <svg class="ni" class:dim={!icon} style="--s:{size}px;{parsed.color ? `color:${parsed.color}` : ''}" viewBox="0 0 24 24" aria-hidden="true">
    <path d={LINE_ICONS[parsed.value] ?? LINE_ICONS.file} />
  </svg>
{/if}

<style>
  .ni {
    width: var(--s);
    height: var(--s);
    flex: 0 0 var(--s);
  }
  svg.ni {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  svg.ni.dim {
    opacity: 0.6;
  }
  .emoji {
    display: inline-grid;
    place-items: center;
    font-size: calc(var(--s) - 1px);
    line-height: 1;
  }
</style>
