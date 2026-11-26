/**
 * Bundles the site's task and note tools for /mcp: the same code the local MCP
 * server in mcp/ runs. As there, the browser-only modules are swapped for the
 * stand-ins in mcp/ (storage, notify, workspace, ui). On top of that, Date is
 * swapped for src/zoned-date.ts, because a Worker's clock is UTC and the
 * tools read dates in local time.
 *
 * Wrangler runs this before `wrangler dev` and `wrangler deploy` (build.command
 * in wrangler.jsonc). It writes src/site-tools.js, which is gitignored; its
 * types are in src/site-tools.d.ts.
 */
import { build } from 'esbuild';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const WORKER = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = join(WORKER, '..');
const MCP = join(ROOT, 'mcp');
const LIB = join(ROOT, 'src', 'lib') + sep;
const ZONED = join(WORKER, 'src', 'zoned-date.ts');

const standIns = {
  name: 'stand-ins',
  setup(b) {
    const from = (args) => args.importer.startsWith(LIB);
    b.onResolve({ filter: /(^|\/)storage$/ }, (a) => (from(a) ? { path: join(MCP, 'storage.ts') } : undefined));
    b.onResolve({ filter: /(^|\/)(notify|workspace|ui)$/ }, (a) => (from(a) ? { path: join(MCP, 'stubs.ts') } : undefined));
  },
};

const entry = [
  `export { DATA_TOOLS, trashBin } from ${JSON.stringify(join(ROOT, 'src', 'lib', 'core', 'agent-tools.ts'))};`,
  `export { changed, dump, hydrate } from ${JSON.stringify(join(MCP, 'storage.ts'))};`,
  `export { setZone } from ${JSON.stringify(ZONED)};`,
].join('\n');

await build({
  stdin: { contents: entry, resolveDir: WORKER, sourcefile: 'site-tools.ts', loader: 'ts' },
  outfile: join(WORKER, 'src', 'site-tools.js'),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  inject: [ZONED],
  plugins: [standIns],
  legalComments: 'none',
  banner: { js: '// Built by scripts/build-tools.mjs from the site code. Do not edit.' },
  logLevel: 'warning',
});
