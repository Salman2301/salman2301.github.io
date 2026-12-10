// The notes sidebar driven by real input (CDP Input.dispatchMouseEvent /
// dispatchKeyEvent), not synthetic DOM events: range selection, Cmd-click,
// Shift+arrows, dragging notes to reorder and nest (one or a selection),
// resizing the sidebar, the row menu, the icon popover and the confirm
// before a bulk delete. Run after `vite build` with `vite preview` on 4317:
//   cat browser-header.mjs browser-notes-real-input.mjs > /tmp/x.mjs && node /tmp/x.mjs <outdir>
await send('Page.navigate', { url: 'http://localhost:4317/' });
await sleep(2500);
const t = Date.now();
const note = (id, title, order, extra = {}) => ({ id, body: `# ${title}\n\ntext`, createdAt: t, updatedAt: t - order * 1000, order, ...extra });
const seed = [note('n0', 'One', 0), note('na', 'A', 1), note('nb', 'B', 2), note('nc', 'C', 3), note('nd', 'D', 4), note('ne', 'E', 5)];
await ev(`localStorage.setItem('s2301:notes:list', ${JSON.stringify(JSON.stringify(seed))})`);
await send('Page.reload');
await sleep(2500);
const runCmd = async (line) => { await ev(`(() => { const i = document.querySelector('.input-line input'); i.focus(); i.value = ${JSON.stringify(line)}; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); })()`); await sleep(1200); };
const stored = () => ev(`JSON.parse(localStorage.getItem('s2301:notes:list'))`);
const byTitle = async (title) => (await stored()).find((n) => n.body.startsWith(`# ${title}\n`));

// Real input. Modifiers: 1 Alt, 2 Ctrl, 4 Meta, 8 Shift.
const META = 4, SHIFT = 8;
const mouse = (type, x, y, o = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, modifiers: 0, ...o });
const move = (x, y, o = {}) => mouse('mouseMoved', x, y, { button: 'none', buttons: 0, ...o });
async function clickAt(x, y, modifiers = 0, o = {}) {
  await move(x, y, { modifiers });
  await mouse('mousePressed', x, y, { modifiers, ...o });
  await mouse('mouseReleased', x, y, { modifiers, ...o });
  await sleep(150);
}
async function dragFrom(from, to, steps = 12) {
  await move(from.x, from.y);
  await mouse('mousePressed', from.x, from.y);
  for (let i = 1; i <= steps; i++) {
    await mouse('mouseMoved', from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps);
    await sleep(25);
  }
  await sleep(80);
  await mouse('mouseReleased', to.x, to.y);
  await sleep(400);
}
const KEYS = { ArrowDown: 40, ArrowUp: 38, ArrowRight: 39, ArrowLeft: 37, Escape: 27, ' ': 32, Enter: 13, Delete: 46, a: 65 };
async function press(key, modifiers = 0) {
  const code = key === ' ' ? 'Space' : key.length === 1 ? `Key${key.toUpperCase()}` : key;
  const base = { key, code, windowsVirtualKeyCode: KEYS[key], modifiers };
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
  if (key.length === 1) await send('Input.dispatchKeyEvent', { type: 'char', text: key, ...base });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  await sleep(150);
}

/** The box of a sidebar row (its label) in the pages tree. */
const row = (title, where = 0.5) =>
  ev(`(() => { const l = [...document.querySelectorAll('.notes .side .tree.pages [data-slot="tree-label"]')].find((x) => x.querySelector('.t').textContent.trim() === ${JSON.stringify(title)}); if (!l) return null; l.scrollIntoView({ block: 'nearest' }); const r = l.getBoundingClientRect(); const t = l.querySelector('.t').getBoundingClientRect(); return { x: t.left + Math.min(20, t.width / 2), y: r.top + r.height * ${where}, left: r.left, top: r.top, h: r.height }; })()`);
const box = async (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; })()`);
const selectedTitles = () => ev(`[...document.querySelectorAll('.notes .side .tree.pages [data-slot="tree-label"][data-selected] .t')].map((x) => x.textContent.trim())`);
const topTitles = () => ev(`[...document.querySelectorAll('.notes .side .tree.pages > [data-slot="tree-item"] > [data-slot="tree-label"] .t')].map((x) => x.textContent.trim())`);
const clickRow = async (title, mods = 0) => { const r = await row(title); await clickAt(r.x, r.y, mods); };
const sideWidth = () => ev(`Math.round(document.querySelector('.notes .split-side')?.getBoundingClientRect().width ?? 0)`);

await runCmd('open notes');
check('the sidebar is docked in a UI SDK Resizable', !!(await ev(`!!document.querySelector('.notes [data-slot="resizable"] .split-side .side')`)));

// ---- selection
await clickRow('A');
check('a plain click opens the note', (await ev(`document.querySelector('.notes .bar .title').textContent.trim()`)) === 'A');
await clickRow('C', SHIFT);
let sel = await selectedTitles();
check('click A, Shift-click C selects A, B, C', JSON.stringify(sel) === JSON.stringify(['A', 'B', 'C']), JSON.stringify(sel));
check('the bulk toolbar shows', (await ev(`document.querySelector('.notes .bulk .c')?.textContent.trim()`)) === '3 selected');
await shot('real-range', { x: 0, y: 0, width: 760, height: 420 });
await clickRow('B', META);
sel = await selectedTitles();
check('Cmd-click toggles B off', JSON.stringify(sel) === JSON.stringify(['A', 'C']), JSON.stringify(sel));
await clickRow('B', META);
check('Cmd-click toggles B back on', JSON.stringify(await selectedTitles()) === JSON.stringify(['A', 'B', 'C']));
await clickRow('E', SHIFT);
check('Shift-click again extends from the same anchor', JSON.stringify(await selectedTitles()) === JSON.stringify(['A', 'B', 'C', 'D', 'E']), JSON.stringify(await selectedTitles()));
await press('Escape');
check('Escape clears the selection', (await selectedTitles()).length === 0 && !(await ev(`!!document.querySelector('.notes .bulk')`)));

await clickRow('B');
await press('ArrowDown', SHIFT);
sel = await selectedTitles();
check('Shift+ArrowDown extends from the focused row', JSON.stringify(sel) === JSON.stringify(['B', 'C']), JSON.stringify(sel));
await press('ArrowDown', SHIFT);
check('Shift+ArrowDown again extends further', JSON.stringify(await selectedTitles()) === JSON.stringify(['B', 'C', 'D']), JSON.stringify(await selectedTitles()));
await press('ArrowUp', SHIFT);
check('Shift+ArrowUp shrinks it back', JSON.stringify(await selectedTitles()) === JSON.stringify(['B', 'C']), JSON.stringify(await selectedTitles()));
await press(' ');
check('Space toggles the focused row', JSON.stringify(await selectedTitles()) === JSON.stringify(['B']), JSON.stringify(await selectedTitles()));
await press('a', META);
check('Cmd+A selects every visible row', (await selectedTitles()).length === 6, JSON.stringify(await selectedTitles()));
await press('Escape');

// ---- the box
const boxOf = async (title) => { const r = await row(title); return { x: r.left + 9, y: r.top + r.h / 2 }; };
let b = await boxOf('D');
await clickAt(b.x, b.y);
check('the checkbox toggles a row', JSON.stringify(await selectedTitles()) === JSON.stringify(['D']));
await press('Escape');

// ---- drag to reorder: E between One and A
let from = await row('E');
let onto = await row('One', 0.85);
await dragFrom(from, onto);
check('dragging E between One and A reorders it', JSON.stringify(await topTitles()) === JSON.stringify(['One', 'E', 'A', 'B', 'C', 'D']), JSON.stringify(await topTitles()));
let s = await stored();
const ord = (id) => s.find((n) => n.id === id).order;
check('the stored order changed', ord('n0') < ord('ne') && ord('ne') < ord('na'), JSON.stringify(s.map((n) => [n.id, n.order])));
check('the drop did not open the dragged note', (await ev(`document.querySelector('.notes .bar .title').textContent.trim()`)) === 'B');

// ---- drag onto the middle of a note: D inside B
from = await row('D');
onto = await row('B', 0.5);
await dragFrom(from, onto);
check('dragging D onto the middle of B nests it', (await byTitle('D'))?.parentId === 'nb', JSON.stringify(await byTitle('D')));
check('B opens to show it', (await ev(`[...document.querySelectorAll('.notes .side .tree.pages [data-slot="tree-label"]')].some((l) => l.textContent.includes('D') && l.dataset.level === '2')`)) === true);

// ---- drag a selection of two: One and C into A
await clickRow('One', META);
await clickRow('C', META);
check('two rows selected for the drag', JSON.stringify(await selectedTitles()) === JSON.stringify(['One', 'C']), JSON.stringify(await selectedTitles()));
from = await row('C');
onto = await row('A', 0.5);
await dragFrom(from, onto);
s = await stored();
check('dragging a selection of two moves both', s.find((n) => n.id === 'n0').parentId === 'na' && s.find((n) => n.id === 'nc').parentId === 'na', JSON.stringify(s.map((n) => [n.id, n.parentId ?? '-'])));
await press('Escape');
await shot('real-dragged', { x: 0, y: 0, width: 760, height: 420 });

// ---- resize the sidebar by its edge
const w0 = await sideWidth();
check('the sidebar starts at 248px', Math.abs(w0 - 248) <= 2, String(w0));
let h = await box('.notes [data-slot="resizable-handle"]');
await dragFrom({ x: h.x, y: h.y }, { x: h.x + 100, y: h.y }, 8);
const w1 = await sideWidth();
check('dragging the edge widens the sidebar', Math.abs(w1 - (w0 + 100)) <= 4, `${w0} -> ${w1}`);
await sleep(600);
await send('Page.reload');
await sleep(3000);
if (!(await ev(`!!document.querySelector('.notes')`))) await runCmd('open notes');
await sleep(500);
const w2 = await sideWidth();
check('the width persists after a reload', Math.abs(w2 - w1) <= 2, `${w1} after reload ${w2}`);
h = await box('.notes [data-slot="resizable-handle"]');
await dragFrom({ x: h.x, y: h.y }, { x: h.x + 600, y: h.y }, 8);
check('it stops at 480px', Math.abs((await sideWidth()) - 480) <= 2, String(await sideWidth()));
h = await box('.notes [data-slot="resizable-handle"]');
await clickAt(h.x, h.y, 0, { clickCount: 1 });
await mouse('mousePressed', h.x, h.y, { clickCount: 2 });
await mouse('mouseReleased', h.x, h.y, { clickCount: 2 });
await sleep(500);
check('a double-click on the edge resets it to 248px', Math.abs((await sideWidth()) - 248) <= 2, String(await sideWidth()));
await ev(`document.querySelector('.notes [data-slot="resizable-handle"]').focus()`);
await press('ArrowRight');
await press('ArrowRight');
await sleep(300);
check('the arrow keys on the edge resize it', (await sideWidth()) > 250, String(await sideWidth()));

// ---- right-click menu, Pin
let r = await row('B');
await move(r.x, r.y);
await mouse('mousePressed', r.x, r.y, { button: 'right', buttons: 2 });
await mouse('mouseReleased', r.x, r.y, { button: 'right', buttons: 0 });
await sleep(400);
check('right-click opens the row menu', !!(await ev(`!!document.querySelector('.notes [data-slot="menu-content"][data-open]')`)));
await shot('real-menu', { x: 0, y: 0, width: 760, height: 420 });
const pin = await ev(`(() => { const i = [...document.querySelectorAll('.notes [data-slot="menu-content"][data-open] [data-slot="menu-item"]')].find((x) => x.textContent.trim().startsWith('Pin')); const r = i?.getBoundingClientRect(); return r && { x: r.left + 20, y: r.top + r.height / 2 }; })()`);
if (pin) await clickAt(pin.x, pin.y);
await sleep(300);
check('"Pin" in the menu pins the note', (await byTitle('B'))?.pinned === true, JSON.stringify(await byTitle('B')));
check('the menu closes', !(await ev(`!!document.querySelector('.notes [data-slot="menu-content"][data-open]')`)));

// ---- the icon popover
r = await row('E');
await clickAt(r.left + 30 + 2, r.y); // the icon button sits after the box and the twisty
let opened = await ev(`!!document.querySelector('.notes .pop-icon[data-open]')`);
if (!opened) {
  const ico = await ev(`(() => { const l = [...document.querySelectorAll('.notes .side .tree.pages [data-slot="tree-label"]')].find((x) => x.querySelector('.t').textContent.trim() === 'E'); const r = l.querySelector('.ico').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await clickAt(ico.x, ico.y);
  opened = await ev(`!!document.querySelector('.notes .pop-icon[data-open]')`);
}
check('the icon button opens the icon popover', opened);
await shot('real-icon', { x: 0, y: 0, width: 760, height: 520 });
const star = await box('.notes .pop-icon[data-open] .cell[aria-label="star"]');
if (star) await clickAt(star.x, star.y);
await sleep(300);
check('picking an icon sets it', (await byTitle('E'))?.icon === 'star', JSON.stringify(await byTitle('E')));
check('the popover closes', !(await ev(`!!document.querySelector('.notes .pop-icon[data-open]')`)));

// ---- bulk delete asks first
await clickRow('E', META);
const bTitle = (await ev(`[...document.querySelectorAll('.notes .side .tree.pages [data-slot="tree-label"] .t')].map((x) => x.textContent.trim())`)).find((x) => x === 'B');
await clickRow(bTitle, META);
check('two selected to delete', (await ev(`document.querySelector('.notes .bulk .c')?.textContent.trim()`)) === '2 selected');
let del = await box('.notes .bulk [aria-label="Delete"]');
await clickAt(del.x, del.y);
await sleep(300);
check('Delete asks in a dialog', !!(await ev(`!!document.querySelector('.notes [data-slot="alert-dialog-content"][data-open]')`)) && !!(await byTitle('E')));
await shot('real-confirm');
const cancel = await box('.notes [data-slot="alert-dialog-content"][data-open] .dlg-btn:not(.danger)');
await clickAt(cancel.x, cancel.y);
await sleep(300);
check('Cancel keeps the notes', !!(await byTitle('E')) && !!(await byTitle('B')) && !(await ev(`!!document.querySelector('.notes [data-slot="alert-dialog-content"][data-open]')`)));
del = await box('.notes .bulk [aria-label="Delete"]');
await clickAt(del.x, del.y);
await sleep(300);
const yes = await box('.notes [data-slot="alert-dialog-content"][data-open] .dlg-btn.danger');
await clickAt(yes.x, yes.y);
await sleep(500);
check('confirming deletes both', !(await byTitle('E')) && !(await byTitle('B')), JSON.stringify((await stored()).map((n) => n.id)));

// ---- a fresh list of ten (so Recent shows): the row menu's "…", focus, anchors, drops, the edge
{
  const t2 = Date.now();
  const n2 = (id, title, order, ago, extra = {}) => ({ id, body: `# ${title}\n\ntext`, createdAt: t2, updatedAt: t2 - ago * 1000, order, ...extra });
  const seed2 = [n2('t', 'T', 0, 50), n2('p', 'P', 1, 50), n2('p1', 'P1', 0, 50, { parentId: 'p' }), n2('p2', 'P2', 1, 50, { parentId: 'p' }), n2('a', 'A', 2, 50), n2('b', 'B', 3, 50), n2('c', 'C', 4, 50), n2('d', 'D', 5, 50), n2('x', 'X', 6, 2), n2('y', 'Y', 7, 1)];
  await ev(`localStorage.setItem('s2301:notes:list', ${JSON.stringify(JSON.stringify(seed2))})`);
  await send('Page.reload');
  await sleep(3000);
  if (!(await ev(`!!document.querySelector('.notes')`))) await runCmd('open notes');
  await sleep(500);
}
const menuOpen = () => ev(`!!document.querySelector('.notes [data-slot="menu-content"][data-open]')`);
const menuItem = (txt) => ev(`(() => { const i = [...document.querySelectorAll('.notes [data-slot="menu-content"][data-open] [data-slot="menu-item"]')].find((x) => x.textContent.trim().startsWith(${JSON.stringify(txt)})); const r = i?.getBoundingClientRect(); return r && { x: r.left + 20, y: r.top + r.height / 2 }; })()`);

// the "…" button opens the same menu, and its actions run (it sits by the list's edge)
r = await row('B');
await move(r.x, r.y);
await sleep(150);
const moreBtn = await ev(`(() => { const l = [...document.querySelectorAll('.notes .side .tree.pages [data-slot="tree-label"]')].find((x) => x.querySelector('.t').textContent.trim() === 'B'); const b = l.querySelector('.more').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
await clickAt(moreBtn.x, moreBtn.y);
check('the "…" button opens the row menu', await menuOpen());
const pinItem = await menuItem('Pin');
if (pinItem) await clickAt(pinItem.x, pinItem.y);
await sleep(500);
check('"Pin" from the "…" menu pins the note', (await byTitle('B'))?.pinned === true, JSON.stringify(await byTitle('B')));
check('and the menu closes', !(await menuOpen()));

// Esc on the right-click menu puts focus back on the row
r = await row('C');
await move(r.x, r.y);
await mouse('mousePressed', r.x, r.y, { button: 'right', buttons: 2 });
await mouse('mouseReleased', r.x, r.y, { button: 'right', buttons: 0 });
await sleep(400);
await press('Escape');
await sleep(300);
check('Esc on the row menu returns focus to its row', (await ev(`document.activeElement?.dataset?.row`)) === 'pages:c', await ev(`document.activeElement?.outerHTML.slice(0, 80)`));

// a plain arrow moves the anchor: click A, ↓ to C... Shift+↓ selects from there, not from A
await clickRow('A');
await press('ArrowDown');
await press('ArrowDown', SHIFT);
sel = await selectedTitles();
check('Shift+↓ after a plain ↓ starts from the focused row', JSON.stringify(sel) === JSON.stringify(['C', 'D']), JSON.stringify(sel));
await press('Escape');

// hovering a row doesn't move what's in it
const titleX = () => ev(`(() => { const l = [...document.querySelectorAll('.notes .side .tree.pages [data-slot="tree-label"]')].find((x) => x.querySelector('.t').textContent.trim() === 'D'); return Math.round(l.querySelector('.t').getBoundingClientRect().left); })()`);
await move(700, 700);
await sleep(150);
const x0 = await titleX();
r = await row('D');
await move(r.x, r.y);
await sleep(150);
check('hovering a row does not shift its title', x0 === (await titleX()), `${x0} -> ${await titleX()}`);

// dragging two notes that also show in Recent keeps their tree order (X above Y)
await clickRow('X', META);
await clickRow('Y', META);
from = await row('Y');
onto = await row('T', 0.5);
await dragFrom(from, onto);
await sleep(400);
s = await stored();
const xs = s.find((n) => n.id === 'x'), ys = s.find((n) => n.id === 'y');
check('a multi-drag keeps the notes in tree order', xs.parentId === 't' && ys.parentId === 't' && xs.order < ys.order, JSON.stringify([xs.parentId, xs.order, ys.parentId, ys.order]));
await press('Escape');

// the bottom edge of an open page with sub-pages drops above its first sub-page
const pTw = await ev(`(() => { const l = [...document.querySelectorAll('.notes .side .tree.pages [data-slot="tree-label"]')].find((x) => x.querySelector('.t').textContent.trim() === 'P'); const r = l.querySelector('[data-slot="tree-indicator"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
await clickAt(pTw.x, pTw.y);
await sleep(300);
from = await row('A');
onto = await row('P', 0.88);
await dragFrom(from, onto);
await sleep(400);
s = await stored();
const kidsOfP = s.filter((n) => n.parentId === 'p').sort((m, k) => m.order - k.order).map((n) => n.id);
check('a drop on the bottom edge of an open page puts the note first under it', JSON.stringify(kidsOfP) === JSON.stringify(['a', 'p1', 'p2']), JSON.stringify(kidsOfP));

// the edge: a click focuses it; a window resize keeps its px and saves nothing
const savedWidth = () => ev(`JSON.stringify(localStorage).match(/sidebarWidth\\\\?"?:\\s*(\\d+)/)?.[1] ?? 'none'`);
const wBefore = await sideWidth();
const savedBefore = await savedWidth();
h = await box('.notes [data-slot="resizable-handle"]');
await clickAt(h.x, h.y);
check('a click on the edge focuses it', (await ev(`document.activeElement?.dataset?.slot`)) === 'resizable-handle', await ev(`document.activeElement?.outerHTML.slice(0, 80)`));
await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 800, deviceScaleFactor: 1, mobile: false });
await sleep(1200);
const wSmall = await sideWidth();
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await sleep(1200);
check('a window resize keeps the list width in px', Math.abs(wSmall - wBefore) <= 2 && Math.abs((await sideWidth()) - wBefore) <= 2, `${wBefore} -> ${wSmall} -> ${await sideWidth()}`);
check('and saves no new width', (await savedWidth()) === savedBefore, `${savedBefore} -> ${await savedWidth()}`);

check('no errors in the console', !logs.some((l) => /EXC|console.error/.test(l)), logs.join('\n'));
console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
done(fail ? 1 : 0);
