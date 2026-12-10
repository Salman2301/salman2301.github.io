<script lang="ts">
  // The content of an icon popover: line icons in colours, or emoji. The
  // popover around it (positioning, Escape, outside clicks) is UI SDK's.
  import { untrack } from 'svelte';
  import { Button } from '@ui-sdk/svelte/button';
  import { Input } from '@ui-sdk/svelte/input';
  import { Radio, RadioGroup } from '@ui-sdk/svelte/radio';
  import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/svelte/tabs';
  import { EMOJI, ICON_COLORS, ICON_NAMES, LINE_ICONS, normalizeIcon, parseIcon } from './icons';

  let { value = undefined, onPick }: { value?: string; onPick: (icon: string) => void } = $props();

  const current = untrack(() => parseIcon(value)); // where the picker starts; it is remade per open
  let tab = $state<string>(current?.kind === 'emoji' ? 'emoji' : 'icons');
  let color = $state(current?.kind === 'line' ? Object.keys(ICON_COLORS).find((k) => ICON_COLORS[k] === current.color) ?? '' : '');
  let query = $state('');

  const q = $derived(query.trim().toLowerCase());
  const icons = $derived(ICON_NAMES.filter((n) => !q || n.includes(q)));
  const emoji = $derived(EMOJI.filter(([e, words]) => !q || words.includes(q) || e === q));
  const typed = $derived(tab === 'emoji' && query.trim() && !/^[a-z\s]+$/i.test(query.trim()) ? normalizeIcon(query).icon : undefined);
  const withColor = (name: string) => (color ? `${name}:${color}` : name);

  function onKey(e: KeyboardEvent) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (typed) onPick(typed);
    else if (tab === 'icons' && icons[0]) onPick(withColor(icons[0]));
    else if (tab === 'emoji' && emoji[0]) onPick(emoji[0][0]);
  }
</script>

<div class="picker">
  <Tabs value={tab} onValueChange={(v) => v && (tab = v)}>
    <div class="head">
      <TabsList class="tabs" aria-label="Icon set">
        <TabsTab value="icons">Icons</TabsTab>
        <TabsTab value="emoji">Emoji</TabsTab>
      </TabsList>
      {#if value}<Button class="rm" onclick={() => onPick('')}>Remove</Button>{/if}
    </div>
    <Input class="q" bind:value={query} placeholder={tab === 'icons' ? 'Search icons' : 'Search, or paste any emoji'} spellcheck="false" aria-label="Search icons" onkeydown={onKey} data-autofocus="" />
    <TabsPanel value="icons">
      <RadioGroup class="colors" aria-label="Colour" value={color || 'text'} onValueChange={(v) => (color = !v || v === 'text' ? '' : String(v))}>
        <Radio class="sw none" value="text" aria-label="Text colour" title="Text colour" />
        {#each Object.entries(ICON_COLORS) as [name, hex] (name)}
          <Radio class="sw" value={name} style="background:{hex}" title={name} aria-label={name} />
        {/each}
      </RadioGroup>
      <div class="grid">
        {#each icons as name (name)}
          <Button class="cell" title={name} aria-label={name} aria-current={current?.kind === 'line' && current.value === name ? 'true' : undefined} style={color ? `color:${ICON_COLORS[color]}` : ''} onclick={() => onPick(withColor(name))}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={LINE_ICONS[name]} /></svg>
          </Button>
        {/each}
        {#if !icons.length}<span class="none-found">no icon called that</span>{/if}
      </div>
    </TabsPanel>
    <TabsPanel value="emoji">
      <div class="grid emoji-grid">
        {#if typed}<Button class="cell emoji" title="Use {typed}" onclick={() => typed && onPick(typed)}>{typed}</Button>{/if}
        {#each emoji as [e, words] (e)}
          <Button class="cell emoji" title={words} aria-label={words} aria-current={current?.kind === 'emoji' && current.value === e ? 'true' : undefined} onclick={() => onPick(e)}>{e}</Button>
        {/each}
        {#if !emoji.length && !typed}<span class="none-found">nothing found; paste an emoji</span>{/if}
      </div>
    </TabsPanel>
  </Tabs>
</div>
