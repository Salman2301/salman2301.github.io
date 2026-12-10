// The notes sidebar driven by real input (CDP Input.dispatchMouseEvent /
// dispatchKeyEvent), not synthetic DOM events: range selection, Cmd-click,
// Shift+arrows, dragging notes to reorder and nest (one or a selection),
// resizing the sidebar, the row menu, the icon popover, the confirm
// before a bulk delete, and the right-click menus (a row, a selection, the
// empty list, a section header) with rename, duplicate, copy link, move to
// page, move out, expand all, and a search that keeps a hidden selection. Run after `vite build` with `vite preview` on 4317:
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
const KEYS = { ArrowDown: 40, ArrowUp: 38, ArrowRight: 39, ArrowLeft: 37, Escape: 27, ' ': 32, Enter: 13, Delete: 46, Backspace: 8, F2: 113, F10: 121, a: 65 };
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

// ---- right-click menus: a row, several selected rows, the empty list, a section header
{
  const t3 = Date.now();
  const n3 = (id, title, order, ago, extra = {}) => ({ id, body: `# ${title}\n\ntext`, createdAt: t3, updatedAt: t3 - ago * 1000, order, ...extra });
  const seed3 = [
    n3('r', 'Root', 0, 90), n3('r1', 'Child one', 0, 90, { parentId: 'r' }), n3('r2', 'Child two', 1, 90, { parentId: 'r' }), n3('r2a', 'Grand', 0, 90, { parentId: 'r2' }),
    n3('m', 'Mover', 1, 90), n3('k', 'Keeper', 2, 90), n3('q', 'Quick', 3, 90), n3('s1', 'Sun', 4, 90), n3('s2', 'Moon', 5, 90), n3('s3', 'Star', 6, 90),
    n3('lt', 'A very long title that goes on and on past sixty characters so it must end with an ellipsis', 7, 1),
  ];
  await ev(`localStorage.setItem('s2301:notes:list', ${JSON.stringify(JSON.stringify(seed3))})`);
  await send('Page.reload');
  await sleep(3000);
  if (!(await ev(`!!document.querySelector('.notes')`))) await runCmd('open notes');
  await sleep(500);
  await ev(`(() => { window.__copied = null; navigator.clipboard.writeText = async (t) => { window.__copied = t; }; })()`);
}
const rightClick = async (x, y) => {
  await move(x, y);
  await mouse('mousePressed', x, y, { button: 'right', buttons: 2 });
  await mouse('mouseReleased', x, y, { button: 'right', buttons: 0 });
  await sleep(450);
};
const rowMenuAt = async (title) => { const p = await row(title); await rightClick(p.x, p.y); return p; };
const menuTexts = () => ev(`[...document.querySelectorAll('.notes [data-slot="menu-content"][data-open] :is([data-slot="menu-item"], [data-slot="menu-trigger"])')].map((x) => [...x.childNodes].filter((c) => !(c.dataset && /icon|shortcut/.test(c.dataset.slot ?? ''))).map((c) => c.textContent).join('').trim())`);
const pick = async (txt) => { const p = await menuItem(txt); if (!p) return false; await clickAt(p.x, p.y); await sleep(350); return true; };
const visibleTitles = () => ev(`[...document.querySelectorAll('.notes .side .tree.pages [data-slot="tree-label"] .t')].map((x) => x.textContent.trim())`);
const insertText = (text) => send('Input.insertText', { text });

// the row menu opens at the pointer, with icons, groups and shortcut hints
let p0 = await rowMenuAt('Mover');
const p0Menu = async () => { await rowMenuAt('Mover'); };
let items = await menuTexts();
const rect = await ev(`(() => { const r = document.querySelector('.notes [data-slot="menu-content"][data-open]').getBoundingClientRect(); return { x: r.left, y: r.top }; })()`);
check('right-click opens the row menu at the pointer', Math.abs(rect.x - p0.x) <= 12 && Math.abs(rect.y - p0.y) <= 12, JSON.stringify([rect, p0]));
const want = ['Open', 'Open in new pane', 'New sub-page', 'Rename', 'Duplicate', 'Change icon…', 'Copy link', 'Export .md', 'Pin', 'Move to page…', 'Move to space', 'Archive', 'Delete…'];
check('the row menu lists every action', JSON.stringify(items) === JSON.stringify(want), JSON.stringify(items));
check('each item has an icon', (await ev(`(() => { const m = document.querySelector('.notes [data-slot="menu-content"][data-open]'); return [...m.querySelectorAll(':scope > [data-slot="menu-item"], :scope > [data-slot="menu-trigger"]')].every((i) => i.querySelector('.mi svg path')); })()`)) === true);
check('shortcut hints show on the right', (await ev(`[...document.querySelectorAll('.notes [data-slot="menu-content"][data-open] [data-slot="menu-shortcut"]')].length`)) >= 5);
check('separators split it into groups', (await ev(`document.querySelectorAll('.notes [data-slot="menu-content"][data-open] > [data-slot="menu-separator"]').length`)) >= 4);
check('Delete… is red', (await ev(`getComputedStyle([...document.querySelectorAll('.notes [data-slot="menu-content"][data-open] [data-slot="menu-item"]')].find((x) => x.textContent.includes('Delete')) ).color`)) === 'rgb(248, 113, 113)');
check('a menu opened by the pointer highlights nothing yet', (await ev(`document.querySelectorAll('.notes [data-slot="menu-content"][data-open] [data-highlighted]').length`)) === 0);
await shot('build-row-menu', { x: 0, y: 0, width: 760, height: 800 });
await press('Escape');
await sleep(300);

// a long menu by a row halfway down the window: whole, moved up to fit, not cut short
{
  const r = await row('Root');
  await rightClick(r.x, 500);
  const m = await ev(`(() => { const m = document.querySelector('.notes [data-slot="menu-content"][data-open]'); const r = m.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, sh: m.scrollHeight, ch: m.clientHeight }; })()`);
  check('a right-click low in the window shows the whole menu', m.sh <= m.ch + 1 && m.top >= 0 && m.bottom <= 800, JSON.stringify(m));
  await press('Escape');
  await sleep(300);
}

// Shift+F10 on a focused row: the menu opens below or above the row, never over it, and its first item has focus
{
  const r = await row('Star');
  await clickAt(r.x, r.y);
  await press('F10', SHIFT);
  await sleep(700);
  const m = await ev(`(() => { const m = document.querySelector('.notes [data-slot="menu-content"][data-open]'); const r = m.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, sh: m.scrollHeight, ch: m.clientHeight, hl: m.querySelector('[data-highlighted]')?.textContent.trim() ?? '' }; })()`);
  const side = await ev(`document.querySelector('.notes .side').getBoundingClientRect().right`);
  check('Shift+F10 opens the row menu without covering the row', m.bottom <= r.top + 1 || m.top >= r.top + r.h - 1 || m.left >= side - 4, JSON.stringify([m, r]));
  check('whole, with the first item focused', m.sh <= m.ch + 1 && m.hl.startsWith('Open'), JSON.stringify(m));
  await press('Escape');
  await sleep(300);
  check('Esc puts focus back on that row', (await ev(`document.activeElement?.dataset?.row`)) === 'pages:s3', await ev(`document.activeElement?.outerHTML.slice(0, 80)`));
}
await p0Menu();

// Rename: the title turns into a field; Enter saves it as the note's first line
await pick('Rename');
await sleep(200);
check('Rename puts a field in the row, focused', (await ev(`document.activeElement?.matches('.notes .side input.rename')`)) === true, await ev(`document.activeElement?.outerHTML.slice(0, 80)`));
await insertText('Moved and renamed');
await shot('build-rename', { x: 0, y: 0, width: 760, height: 420 });
await press('Enter');
await sleep(400);
check('Enter saves the new title as the first line', (await stored()).find((n) => n.id === 'm')?.body.split('\n')[0] === '# Moved and renamed', JSON.stringify((await stored()).find((n) => n.id === 'm')));
check('and focus is back on the row', (await ev(`document.activeElement?.dataset?.row`)) === 'pages:m');
// Esc cancels a rename
await rowMenuAt('Moved and renamed');
await pick('Rename');
await sleep(200);
await insertText('Not this');
await press('Escape');
await sleep(300);
check('Esc cancels a rename', (await stored()).find((n) => n.id === 'm')?.body.startsWith('# Moved and renamed\n'));
// F2 renames from the keyboard
await press('F2');
await sleep(250);
check('F2 starts a rename too', (await ev(`document.activeElement?.matches('.notes .side input.rename')`)) === true);
await press('Escape');

// Duplicate: a copy right after it, same parent
await rowMenuAt('Keeper');
await pick('Duplicate');
await sleep(300);
let s3 = await stored();
const dup = s3.find((n) => n.body.startsWith('# Keeper (copy)\n'));
check('Duplicate makes "Keeper (copy)" with the same text', !!dup && dup.body.endsWith('text') && !dup.parentId, JSON.stringify(dup));
let vt = await visibleTitles();
check('the copy sits right after the original', vt.indexOf('Keeper (copy)') === vt.indexOf('Keeper') + 1, JSON.stringify(vt));

// Copy link: the mention form, and a toast
await rowMenuAt('Quick');
await pick('Copy link');
await sleep(300);
check('Copy link writes @[Quick](note:q)', (await ev(`window.__copied`)) === '@[Quick](note:q)', await ev(`window.__copied`));
check('and says so in a toast', /Link copied/.test(await ev(`document.querySelector('.toasts')?.textContent ?? ''`)));

// Move to page: a searchable list without the note and its sub-pages
await rowMenuAt('Root');
await pick('Move to page…');
await sleep(300);
let opts = await ev(`[...document.querySelectorAll('.notes .pop-move[data-open] .move-opt .t')].map((x) => x.textContent.trim())`);
check('Move to page lists pages, not the note or its sub-pages', opts[0] === 'Top level' && !opts.some((o) => ['Root', 'Child one', 'Child two', 'Grand'].includes(o)) && opts.includes('Quick'), JSON.stringify(opts));
check('its search field has focus', (await ev(`document.activeElement?.matches('.notes .pop-move input')`)) === true);
await shot('build-move-page', { x: 0, y: 0, width: 760, height: 620 });
await press('Escape');
await sleep(300);
await rowMenuAt('Quick');
await pick('Move to page…');
await sleep(300);
await insertText('roo');
await sleep(200);
await press('Enter');
await sleep(500);
check('picking Root moves Quick under it', (await stored()).find((n) => n.id === 'q')?.parentId === 'r', JSON.stringify((await stored()).find((n) => n.id === 'q')));

// Move out: one level up, right after its parent
await rowMenuAt('Quick');
items = await menuTexts();
check('a sub-page offers Move out', items.includes('Move out'), JSON.stringify(items));
await pick('Move out');
await sleep(400);
check('Move out puts it after its parent', !(await stored()).find((n) => n.id === 'q')?.parentId && (await topTitles()).indexOf('Quick') === (await topTitles()).indexOf('Root') + 1, JSON.stringify(await topTitles()));

// Expand all / collapse all sub-pages, at every depth
await rowMenuAt('Root');
await pick('Expand all sub-pages');
await sleep(400);
vt = await visibleTitles();
check('Expand all sub-pages opens every level', vt.includes('Child one') && vt.includes('Grand'), JSON.stringify(vt));
await rowMenuAt('Root');
await pick('Collapse all sub-pages');
await sleep(400);
vt = await visibleTitles();
check('Collapse all sub-pages closes them', !vt.includes('Child one') && !vt.includes('Grand'), JSON.stringify(vt));

// several selected: the menu says how many and acts on all of them
await clickRow('Sun');
await clickRow('Star', SHIFT);
check('three selected', (await selectedTitles()).length === 3, JSON.stringify(await selectedTitles()));
await rowMenuAt('Moon');
items = await menuTexts();
check('the menu starts with "3 notes"', (await ev(`document.querySelector('.notes [data-slot="menu-content"][data-open] .ml')?.textContent.trim()`)) === '3 notes');
check('and has only actions for many', !items.includes('Open in new pane') && !items.includes('Rename') && !items.includes('Duplicate') && items.includes('Group into new page…') && items.includes('Archive 3') && items.includes('Delete 3…'), JSON.stringify(items));
await shot('build-multi-menu', { x: 0, y: 0, width: 760, height: 800 });
await pick('Archive 3');
await sleep(400);
s3 = await stored();
check('Archive 3 archives all three', ['s1', 's2', 's3'].every((id) => !!s3.find((n) => n.id === id).archived), JSON.stringify(s3.map((n) => [n.id, !!n.archived])));

// a right-click outside the selection selects just that row (Finder)
await clickRow('Keeper', META);
await clickRow('Quick', META);
await rowMenuAt('Root');
check('right-click outside the selection selects just that row', JSON.stringify(await selectedTitles()) === JSON.stringify(['Root']), JSON.stringify(await selectedTitles()));
await press('Escape');
await sleep(200);
await press('Escape');
await sleep(200);
check('Esc closes the menu, then clears the selection', (await selectedTitles()).length === 0 && !(await menuOpen()));

// the empty list below the rows
const below = await ev(`(() => { const l = document.querySelector('.notes .side .list').getBoundingClientRect(); return { x: l.left + l.width / 2, y: l.bottom - 20 }; })()`);
await rightClick(below.x, below.y);
items = await menuTexts();
check('right-click on the empty list opens its menu', JSON.stringify(items) === JSON.stringify(['New page', 'Import .md…', 'Expand all', 'Collapse all', 'Show archived (3)', 'Select all']), JSON.stringify(items));
await shot('build-empty-menu', { x: 0, y: 0, width: 760, height: 800 });
const before = (await stored()).length;
await pick('New page');
await sleep(600);
check('New page from it makes a note', (await stored()).length === before + 1);

// a section header
const pagesHead = await box('.notes .side .sec-head[data-sec="pages"] .sec-label');
await rightClick(pagesHead.x, pagesHead.y);
items = await menuTexts();
check('right-click on a section header opens its menu', JSON.stringify(items) === JSON.stringify(['Collapse section', 'New page', 'Expand all sub-pages', 'Collapse all sub-pages']), JSON.stringify(items));
await shot('build-section-menu', { x: 0, y: 0, width: 760, height: 520 });
await pick('Collapse section');
await sleep(400);
check('Collapse section closes Pages', !(await ev(`!!document.querySelector('.notes .side .tree.pages')`)));
await rightClick(pagesHead.x, pagesHead.y);
await pick('Expand section');
await sleep(400);
check('Expand section opens it again', !!(await ev(`!!document.querySelector('.notes .side .tree.pages')`)));

// a search keeps a selection it hides
await clickRow('Keeper', META);
await clickRow('Quick', META);
const searchBox = await box('.notes .side .search input');
await clickAt(searchBox.x, searchBox.y);
await insertText('keep');
await sleep(400);
check('a search keeps the hidden selection', (await ev(`document.querySelector('.notes .bulk .c')?.textContent.trim()`)) === '2 selected', await ev(`document.querySelector('.notes .bulk')?.textContent`));
check('and says how many it hides', /1 hidden by search/.test(await ev(`document.querySelector('.notes .bulk .ch')?.textContent ?? ''`)), await ev(`document.querySelector('.notes .bulk')?.textContent`));
await shot('build-search-hidden', { x: 0, y: 0, width: 760, height: 800 });
const clearX = await box('.notes .side .search-clear');
await clickAt(clearX.x, clearX.y);
await sleep(400);
check('the search is cleared', (await ev(`document.querySelector('.notes .side .search input').value`)) === '');
check('clearing the search shows both still selected', JSON.stringify((await selectedTitles()).sort()) === JSON.stringify(['Keeper', 'Quick']), JSON.stringify(await selectedTitles()));
await ev(`document.querySelector('.notes .side .search input').focus()`);
await press('Escape');
await sleep(300);
check('Esc in the empty search field clears the selection', (await selectedTitles()).length === 0 && !(await ev(`!!document.querySelector('.notes .bulk')`)), JSON.stringify(await selectedTitles()));
await clickRow('Keeper', META);
await clickRow('Quick', META);

// Esc after a popover closed still clears the selection
const groupBtn = await box('.notes .bulk [aria-label="Group"]');
await clickAt(groupBtn.x, groupBtn.y);
await sleep(300);
check('the Group popover opens', !!(await ev(`!!document.querySelector('.notes .pop-group[data-open]')`)));
check('and leaves the selection count in view', await ev(`(() => { const p = document.querySelector('.notes .pop-group[data-open]').getBoundingClientRect(); const c = document.querySelector('.notes .bulk .c').getBoundingClientRect(); return p.bottom <= c.top || p.top >= c.bottom || p.right <= c.left || p.left >= c.right; })()`));
await press('Escape');
await sleep(300);
check('Esc closes it', !(await ev(`!!document.querySelector('.notes .pop-group[data-open]')`)));
await press('Escape');
await sleep(300);
check('a second Esc clears the selection', (await selectedTitles()).length === 0 && !(await ev(`!!document.querySelector('.notes .bulk')`)));

// focus comes back to the row after the delete dialog
await rowMenuAt('Keeper (copy)');
await pick('Delete…');
await sleep(400);
check('Delete… asks first', !!(await ev(`!!document.querySelector('.notes [data-slot="alert-dialog-content"][data-open]')`)));
await press('Escape');
await sleep(500);
check('after the dialog, focus is back on the row', (await ev(`document.activeElement?.dataset?.row`)) === `pages:${dup.id}`, await ev(`document.activeElement?.outerHTML.slice(0, 80)`));

// a right-click while the icon popover is open closes it and opens the menu
const icoE = await ev(`(() => { const l = [...document.querySelectorAll('.notes .side .tree.pages [data-slot="tree-label"]')].find((x) => x.querySelector('.t').textContent.trim() === 'Keeper'); const r = l.querySelector('.ico').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
await clickAt(icoE.x, icoE.y);
await sleep(300);
check('the icon popover is open', !!(await ev(`!!document.querySelector('.notes .pop-icon[data-open]')`)));
await rowMenuAt('Root');
check('right-click then closes it and opens the menu', !(await ev(`!!document.querySelector('.notes .pop-icon[data-open]')`)) && (await menuOpen()));
await press('Escape');
await sleep(300);

// Open in new pane: a second notes pane on that note
await rowMenuAt('Mover'.replace('Mover', 'Moved and renamed'));
await pick('Open in new pane');
await sleep(1200);
check('Open in new pane opens a second notes pane on it', (await ev(`document.querySelectorAll('.notes').length`)) === 2 && (await ev(`[...document.querySelectorAll('.notes .bar .title')].map((x) => x.textContent.trim()).includes('Moved and renamed')`)), await ev(`[...document.querySelectorAll('.notes .bar .title')].map((x) => x.textContent.trim()).join('|')`));

check('no errors in the console', !logs.some((l) => /EXC|console.error/.test(l)), logs.join('\n'));
console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
done(fail ? 1 : 0);
