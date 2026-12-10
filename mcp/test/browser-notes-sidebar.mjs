// The notes sidebar: sections (pinned, recent, pages, task notes), icons,
// and selecting many notes to act on them at once. Run after `vite build`
// with `vite preview` on 4317:
//   cat browser-header.mjs browser-notes-sidebar.mjs > /tmp/x.mjs && node /tmp/x.mjs <outdir>
await send('Page.navigate', { url: 'http://localhost:4317/' });
await sleep(2500);
const t = Date.now();
const note = (id, title, extra = {}) => ({ id, body: `# ${title}\n\ntext`, createdAt: t, updatedAt: t - Number(id.slice(1)) * 1000, ...extra });
const seed = [
  note('n1', 'Round 2 prep', { pinned: true, order: 0, icon: 'star:yellow' }),
  note('n2', 'TODO', { order: 1 }),
  note('n3', 'SD 1 · Prior authorization', { order: 2 }),
  note('n4', 'SD 2 · Benefits verification', { order: 3 }),
  note('n5', 'SD 3 · Clinical scribe', { order: 4 }),
  note('n6', 'SD 4 · Patient intake', { order: 5 }),
  note('n7', 'LeetCode', { order: 6, icon: '🧩' }),
  note('n8', 'Neovim notes', { order: 7 }),
  note('n9', 'Codebase maps', { order: 8 }),
  note('n10', 'Reply to Aseel', { order: 9 }),
];
const tasks = [{ id: 't1', no: 1, text: 'Reply to Aseel', done: false, pomodoros: 0, projectId: 'inbox', createdAt: t, noteId: 'n10' }];
await ev(`localStorage.setItem('s2301:notes:list', ${JSON.stringify(JSON.stringify(seed))}); localStorage.setItem('s2301:tasks:list', ${JSON.stringify(JSON.stringify(tasks))})`);
await send('Page.reload');
await sleep(2500);
const runCmd = async (line) => { await ev(`(() => { const i = document.querySelector('.input-line input'); i.focus(); i.value = ${JSON.stringify(line)}; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); })()`); await sleep(900); };
const stored = () => ev(`JSON.parse(localStorage.getItem('s2301:notes:list'))`);
const sections = () => ev(`[...document.querySelectorAll('.notes .side .sec .sec-label')].map((s) => s.textContent.trim())`);
const pageRow = (title) => `[...document.querySelectorAll('.notes .side .tree.pages [data-slot="tree-label"]')].find((x) => x.querySelector('.t').textContent.trim() === ${JSON.stringify(title)})`;
const pageItem = (title) => `${pageRow(title)}.closest('[role="treeitem"]')`;
const bulkBtn = (label) => `document.querySelector('.notes .bulk [aria-label="${label}"]')`;
const clickRow = (title, mods = {}) => ev(`${pageRow(title)}.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: ${!!mods.meta}, ctrlKey: ${!!mods.meta}, shiftKey: ${!!mods.shift} }))`);
const TOP = `.notes .side .tree.pages [data-slot="tree-label"] .t`; // every row of the pages tree, in order
const selectedCount = () => ev(`document.querySelector('.notes .bulk .c')?.textContent.trim() ?? ''`);

await runCmd('open notes');
check('sections: pinned, recent, pages, task notes', JSON.stringify(await sections()) === JSON.stringify(['Pinned', 'Recent', 'Pages', 'Task notes']), JSON.stringify(await sections()));
check('task notes fold away by default', (await ev(`!![...document.querySelectorAll('.notes .side [data-slot="tree-label"] .t')].find((x) => x.textContent.includes('Reply to Aseel'))`)) === false);
check('the task note is not in the page tree', !(await ev(`${pageRow('Reply to Aseel')}`)));
check('a line icon shows in its colour', (await ev(`getComputedStyle(${pageRow('Round 2 prep')}.querySelector('.ico svg')).color`)) === 'rgb(250, 204, 21)');
check('an emoji icon shows', (await ev(`${pageRow('LeetCode')}.querySelector('.ico .emoji')?.textContent`)) === '🧩');

// select: Mod+click, then Shift+click for a range
await clickRow('SD 1 · Prior authorization', { meta: true }); await sleep(150);
check('Mod+click selects one', (await selectedCount()) === '1 selected', await selectedCount());
await clickRow('SD 3 · Clinical scribe', { shift: true }); await sleep(150);
check('Shift+click selects the range', (await selectedCount()) === '3 selected', await selectedCount());
check('selected rows are marked', (await ev(`document.querySelectorAll('.notes .side .tree.pages [data-slot="tree-label"][data-selected]').length`)) === 3);
await shot('sidebar-selected', { x: 0, y: 0, width: 760, height: 520 });

// icon for all three
await ev(`${bulkBtn('Icon')}.click()`); await sleep(250);
check('the icon picker opens', !!(await ev(`!!document.querySelector('.picker')`)));
await ev(`[...document.querySelectorAll('.picker .sw')].find((b) => b.title === 'blue').click()`); await sleep(100);
await ev(`[...document.querySelectorAll('.picker .cell')].find((b) => b.title === 'layers').click()`); await sleep(400);
let s = await stored();
check('the icon goes on every selected note', ['n3', 'n4', 'n5'].every((id) => s.find((n) => n.id === id).icon === 'layers:blue') && !s.find((n) => n.id === 'n6').icon, JSON.stringify(s.map((n) => n.icon)));

// group them under a new page
await ev(`${bulkBtn('Group')}.click()`); await sleep(300);
await ev(`(() => { const i = document.querySelector('.notes .pop-group[data-open] input'); i.value = 'System design'; i.dispatchEvent(new Event('input', { bubbles: true })); i.form.requestSubmit(); })()`); await sleep(600);
s = await stored();
const group = s.find((n) => n.body.startsWith('# System design'));
check('grouping makes a page with them under it', !!group && ['n3', 'n4', 'n5'].every((id) => s.find((n) => n.id === id).parentId === group.id), JSON.stringify(group));
check('the group page takes their place in the list', (await ev(`[...document.querySelectorAll(${JSON.stringify(TOP)})].map((x) => x.textContent.trim()).join('|')`)).startsWith('Round 2 prep|TODO|System design|SD 1'), await ev(`[...document.querySelectorAll(${JSON.stringify(TOP)})].map((x) => x.textContent.trim()).join('|')`));
check('the selection clears afterwards', (await selectedCount()) === '');
await shot('sidebar-grouped', { x: 0, y: 0, width: 760, height: 520 });

// Space toggles from the keyboard, Escape clears
await ev(`(() => { const b = ${pageItem('Neovim notes')}; b.focus(); b.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })); })()`); await sleep(150);
await ev(`(() => { const b = ${pageItem('Neovim notes')}; b.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true, cancelable: true })); })()`); await sleep(150);
check('Space and Shift+↓ select from the keyboard', (await selectedCount()) === '2 selected', await selectedCount());

// pin both, then archive them
await ev(`${bulkBtn('Pin')}.click()`); await sleep(400);
s = await stored();
check('pin pins all of them', s.find((n) => n.id === 'n8').pinned && s.find((n) => n.id === 'n9').pinned);
await ev(`${bulkBtn('Archive')}.click()`); await sleep(400);
s = await stored();
check('archive archives all of them', !!s.find((n) => n.id === 'n8').archived && !!s.find((n) => n.id === 'n9').archived);

// delete asks first
await clickRow('TODO', { meta: true }); await sleep(100);
await ev(`${bulkBtn('Delete')}.click()`); await sleep(300);
check('delete asks to confirm', (await ev(`document.querySelector('.notes [data-slot="alert-dialog-content"][data-open] .dlg-title')?.textContent.trim()`)) === 'Delete “TODO”?' && (await stored()).some((n) => n.id === 'n2'), await ev(`document.querySelector('.notes [data-slot="alert-dialog-content"]')?.textContent`));
await ev(`document.querySelector('.notes [data-slot="alert-dialog-content"][data-open] .dlg-btn.danger').click()`); await sleep(400);
check('and then deletes', !(await stored()).some((n) => n.id === 'n2'));

// the title bar icon
await ev(`document.querySelector('.notes .title-ico').click()`); await sleep(250);
check('the icon by the title opens the picker', !!(await ev(`!!document.querySelector('.picker')`)));
await ev(`document.querySelector('.picker [data-slot="tabs-tab"]:nth-child(2)').click()`); await sleep(150);
await ev(`(() => { const i = document.querySelector('.picker .q'); i.value = 'rocket'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(100);
await ev(`document.querySelector('.picker .cell.emoji').click()`); await sleep(400);
const open = await ev(`document.querySelector('.notes .title').textContent.trim()`);
check('an emoji from search sets the icon of the open note', (await stored()).find((n) => titleOf(n) === open)?.icon === '🚀', open);
function titleOf(n) { return n.body.split('\n')[0].replace(/^#+\s*/, ''); }

check('no errors in the console', !logs.length, logs.join(' | '));
done(fail ? 1 : (console.log('\nALL PASSED'), 0));
