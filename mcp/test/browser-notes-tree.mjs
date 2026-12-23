// Notes as a tree of pages (Notion-style sidebar): sub-pages nest under their
// parent, open and close, nest from the keyboard, show a breadcrumb, and
// images show in live preview. Run after `vite build` with `vite preview` on 4317:
//   cat browser-header.mjs browser-notes-tree.mjs > /tmp/x.mjs && node /tmp/x.mjs <outdir>
await send('Page.navigate', { url: 'http://localhost:4317/' });
await sleep(2500);
const t = Date.now();
const seed = [
  { id: 'a', body: '# Alpha\n\nsee @[Beta](note:b)', createdAt: t, updatedAt: t, order: 0 },
  { id: 'b', body: '# Beta', createdAt: t, updatedAt: t, order: 0, parentId: 'a' },
  { id: 'c', body: '# Gamma\n\n![pic](https://s2301-sync.lucky-unit-af42.workers.dev/f/AAAAAAAAAAAAAAAAAAAAAA/x.png)', createdAt: t, updatedAt: t, order: 1, parentId: 'b' },
  { id: 'd', body: '# Delta', createdAt: t, updatedAt: t, order: 1 },
  { id: 'e', body: '# Echo\n\nsee @[Gamma](note:c)', createdAt: t, updatedAt: t, order: 2 },
  { id: 'x', body: '# Loop one', createdAt: t, updatedAt: t, order: 3, parentId: 'y' },
  { id: 'y', body: '# Loop two', createdAt: t, updatedAt: t, order: 4, parentId: 'x' },
];
await ev(`localStorage.setItem('s2301:notes:list', ${JSON.stringify(JSON.stringify(seed))})`);
await send('Page.reload');
await sleep(2500);
const runCmd = async (line) => { await ev(`(() => { const i = document.querySelector('.input-line input'); i.focus(); i.value = ${JSON.stringify(line)}; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); })()`); await sleep(900); };
const LABELS = `.notes .side .tree.pages [data-slot="tree-label"]`;
const rows = () => ev(`[...document.querySelectorAll('${LABELS}')].map((l) => (l.style.getPropertyValue('--depth') || '0') + ':' + l.querySelector('.t').textContent.trim())`);
const stored = () => ev(`JSON.parse(localStorage.getItem('s2301:notes:list'))`);
const barMenu = async (txt) => { await ev(`document.querySelector('.notes .bar .bar-more').click()`); await sleep(300); await ev(`[...document.querySelectorAll('.notes [data-slot="menu-content"][data-open] [data-slot="menu-item"]')].find((x) => x.textContent.trim().startsWith(${JSON.stringify(txt)})).click()`); await sleep(300); };
const click = (sel) => ev(`document.querySelector(${JSON.stringify(sel)})?.click()`);

await runCmd('open notes');
let r = await rows();
check('top-level pages only, sub-pages closed', JSON.stringify(r) === JSON.stringify(['0:Alpha', '0:Delta', '0:Echo', '0:Loop one', '0:Loop two']), JSON.stringify(r));
check('a page with sub-pages has a toggle', (await ev(`document.querySelectorAll('${LABELS} [data-slot="tree-indicator"]').length`)) >= 1);

await ev(`document.querySelectorAll('${LABELS}')[0].querySelector('[data-slot="tree-indicator"]').click()`); await sleep(300);
r = await rows();
check('opening Alpha shows Beta under it', r.slice(0, 3).join() === '0:Alpha,1:Beta,0:Delta', JSON.stringify(r));

// open Gamma from a link in Echo, with Alpha closed again: its parents open and the breadcrumb shows them
const openRow = (title) => ev(`[...document.querySelectorAll('${LABELS}')].find((x) => x.querySelector('.t').textContent.trim() === ${JSON.stringify(title)}).click()`);
await ev(`document.querySelectorAll('${LABELS}')[0].querySelector('[data-slot="tree-indicator"]').click()`); await sleep(300);
await openRow('Echo'); await sleep(800);
await ev(`document.querySelector('.notes .cm-content .mention[data-id="c"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))`); await sleep(800);
r = await rows();
check('opening a deep page opens the pages above it', r.includes('2:Gamma'), JSON.stringify(r));
check('the breadcrumb shows the path', (await ev(`document.querySelector('.notes .bar .title').textContent.replace(/\\s+/g, ' ').trim()`)) === 'Alpha/Beta/Gamma', await ev(`document.querySelector('.notes .bar .title').textContent`));
await sleep(600);
check('live preview shows the image, not its markdown', (await ev(`!!document.querySelector('.notes .cm-content img.cm-lp-img')`)) === true);
await shot('notes-tree');

// a sub-page from the + button
await ev(`[...document.querySelectorAll('${LABELS}')].find((l) => l.textContent.includes('Delta')).querySelector('.add').click()`); await sleep(500);
let list = await stored();
const kid = list.find((n) => n.parentId === 'd');
check('+ makes a sub-page of that note', !!kid, JSON.stringify(list.map((n) => [n.id, n.parentId])));

// keyboard: Echo under Delta, then back out
const key = (title, k) => ev(`(() => { const b = [...document.querySelectorAll('${LABELS}')].find((x) => x.querySelector('.t').textContent.trim() === ${JSON.stringify(title)}).closest('[role="treeitem"]'); b.focus(); b.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, metaKey: true, ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })); })()`);
await key('Echo', 'ArrowRight'); await sleep(300);
list = await stored();
check('Mod+Shift+→ nests a page under the one above', list.find((n) => n.id === 'e')?.parentId === 'd', JSON.stringify(list.find((n) => n.id === 'e')));
await key('Echo', 'ArrowLeft'); await sleep(300);
list = await stored();
check('Mod+Shift+← moves it back out', !list.find((n) => n.id === 'e')?.parentId);

// a page cannot go under its own sub-page
await key('Alpha', 'ArrowRight'); await sleep(300); // nothing above Alpha: no change
check('the first page cannot nest', !(await stored()).find((n) => n.id === 'a')?.parentId);

// delete a parent: its sub-pages move up
await openRow('Beta'); await sleep(400);
await barMenu('Delete'); await sleep(100);
check('the title bar asks before deleting', !!(await ev(`!!document.querySelector('.notes [data-slot="alert-dialog-content"][data-open]')`)) && (await stored()).some((n) => n.id === 'b'));
await click('.notes [data-slot="alert-dialog-content"][data-open] .dlg-btn.danger'); await sleep(600);
list = await stored();
check('deleting a page moves its sub-pages up a level', !list.some((n) => n.id === 'b') && list.find((n) => n.id === 'c')?.parentId === 'a', JSON.stringify(list.map((n) => [n.id, n.parentId])));

// search is a flat list with the parent named
await ev(`(() => { const i = document.querySelector('.notes .search input'); i.value = 'Gamma'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(300);
check('search lists matches flat, with their parent', (await ev(`[...document.querySelectorAll('.notes .side .tree.flat [data-slot="tree-label"]')].find((b) => b.textContent.includes('Gamma'))?.querySelector('.m').textContent`))?.startsWith('in Alpha'), await ev(`document.querySelector('.notes .side .tree [data-slot="tree-label"]')?.textContent`));

check('no errors in the console', !logs.some((l) => /EXC|console.error/.test(l)), logs.join('\n'));
console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
done(fail ? 1 : 0);
