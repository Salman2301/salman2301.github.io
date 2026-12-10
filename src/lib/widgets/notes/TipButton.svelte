<script lang="ts">
  // A toolbar button that shows a shared tooltip: UI SDK's ToolbarButton
  // rendered as a TooltipTrigger, so it keeps the toolbar's arrow keys.
  import type { Snippet } from 'svelte';
  import { ToolbarButton } from '@ui-sdk/svelte/toolbar';
  import { TooltipTrigger, type TooltipController } from '@ui-sdk/svelte/tooltip';

  let { tip, hint, children, ...rest }: { tip: TooltipController<string>; hint: string; children: Snippet; [attr: string]: unknown } = $props();
</script>

<ToolbarButton {...rest}>
  {#snippet render({ props })}
    <TooltipTrigger {...props} controller={tip} payload={hint}>{@render children()}</TooltipTrigger>
  {/snippet}
</ToolbarButton>
