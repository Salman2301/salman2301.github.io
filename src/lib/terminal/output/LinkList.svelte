<script lang="ts">
  // A titled list of links for terminal output: book, projects, blog.
  export let title: string;
  export let intro = '';
  export let items: { label: string; note?: string; href: string }[] = [];
  export let footer = '';
  export let footerHref = '';
  export let image = '';
  export let imageAlt = '';
</script>

<div class="list">
  <div class="rule"><span>{title}</span></div>
  <div class="body">
    {#if image}<img src={image} alt={imageAlt} width="90" height="144" loading="lazy" />{/if}
    <div>
      {#if intro}<p class="intro">{intro}</p>{/if}
      <ul>
        {#each items as item}
          <li>
            <a href={item.href} target="_blank" rel="noopener noreferrer">{item.label}</a>
            {#if item.note}<span class="note">{item.note}</span>{/if}
          </li>
        {/each}
      </ul>
      {#if footer}
        <p class="foot">
          {#if footerHref}<a href={footerHref} target="_blank" rel="noopener noreferrer">{footer}</a>{:else}{footer}{/if}
        </p>
      {/if}
    </div>
  </div>
</div>

<style>
  .list {
    max-width: 760px;
  }
  .rule {
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--t1);
    text-transform: uppercase;
    letter-spacing: 0.2em;
    font-size: 11px;
    margin: 4px 0 8px;
  }
  .rule::before,
  .rule::after {
    content: '';
    flex: 1;
    border-top: 1px dashed var(--bg2);
  }
  .body {
    display: flex;
    gap: 14px;
    align-items: flex-start;
  }
  img {
    width: 90px;
    height: auto;
    border-radius: 3px;
    flex: 0 0 auto;
  }
  .intro {
    margin-bottom: 6px;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  li {
    line-height: 1.7;
  }
  a {
    color: var(--hl1);
  }
  a:hover {
    text-decoration: underline;
  }
  .note {
    color: var(--t1);
    margin-left: 8px;
  }
  .foot {
    margin-top: 6px;
    color: var(--t1);
  }
</style>
