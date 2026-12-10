import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

export default {
  // TypeScript (and other lang="...") blocks in components.
  preprocess: vitePreprocess(),
};
