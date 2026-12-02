// Highlights (==text==) and comments on notes: the selection toolbar's
// highlight and comment buttons, the comments panel, underlines in the
// editor, resolve, and <mark> in the reading view. Run after `vite build`
// with `vite preview` on 4317:
//   cat browser-header.mjs browser-notes-comments.mjs > /tmp/x.mjs && node /tmp/x.mjs <outdir>
await send('Page.navigate', { url: 'http://localhost:4317/' });
await sleep(2500);
const t = Date.now();
const seed = [{ id: 'a', body: '# Plan\n\nShip the release on friday.\n\nThen write the ==launch post== for everyone.', createdAt: t, updatedAt: t, order: 0 }];
await ev(`localStorage.setItem('s2301:notes:list', ${JSON.stringify(JSON.stringify(seed))})`);
await send('Page.reload');
await sleep(2500);
const runCmd = async (line) => { await ev(`(() => { const i = document.querySelector('.input-line input'); i.focus(); i.value = ${JSON.stringify(line)}; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); })()`); await sleep(900); };
const stored = () => ev(`JSON.parse(localStorage.getItem('s2301:notes:list'))`);
const view = `(() => { const c = document.querySelector('.notes .cm-content'); return (c.cmTile ?? c.cmView).view; })()`;
const select = (text) => ev(`(() => { const v = ${view}; const d = v.state.doc.toString(); const i = d.indexOf(${JSON.stringify(text)}); v.focus(); v.dispatch({ selection: { anchor: i, head: i + ${text.length} } }); return i; })()`);
const tool = (label) => ev(`(() => { const b = [...document.querySelectorAll('.cm-sel-toolbar button')].find((x) => x.textContent.includes(${JSON.stringify(label)})); if (!b) return false; b.click(); return true; })()`);

await runCmd('open notes');
await sleep(800);
check('live preview shows a highlight without its == marks', (await ev(`document.querySelector('.notes .cm-lp-hl')?.textContent`)) === 'launch post' && !(await ev(`document.querySelector('.notes .cm-content').textContent.includes('==')`)));

// highlight from the toolbar
await select('the release'); await sleep(200);
check('the selection toolbar has highlight and comment', (await ev(`[...document.querySelectorAll('.cm-sel-toolbar button')].map((b) => b.textContent).join()`))?.includes('comment'));
await tool('highlight'); await sleep(600);
check('highlight wraps the selection in ==', (await ev(`${view}.state.doc.toString()`)).includes('Ship ==the release== on'));
await tool('highlight'); await sleep(600);
check('highlight again takes the == away', (await ev(`${view}.state.doc.toString()`)).includes('Ship the release on'));

// a comment from the toolbar
await select('on friday'); await sleep(200);
await tool('comment'); await sleep(400);
check('comment opens the panel with the passage', (await ev(`document.querySelector('.notes .comments .compose .c-quote')?.textContent`)) === 'on friday');
await ev(`(() => { const a = document.querySelector('.notes .comments textarea'); a.value = 'Is friday too soon?'; a.dispatchEvent(new Event('input', { bubbles: true })); a.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, ctrlKey: true, bubbles: true, cancelable: true })); })()`);
await sleep(700);
let list = await stored();
const c = list[0].comments?.[0];
check('Mod+Enter saves the comment on the note', c?.quote === 'on friday' && c.text === 'Is friday too soon?', JSON.stringify(list[0].comments));
check('the passage is underlined in the editor', (await ev(`document.querySelector('.notes .cm-comment')?.textContent`)) === 'on friday');
check('the bar counts open comments', (await ev(`document.querySelector('.notes .bar .count')?.textContent`)) === '1');

// a second comment becomes the selected one; clicking the first underline selects the first again
await select('write the'); await sleep(200);
await tool('comment'); await sleep(400);
await ev(`(() => { const a = document.querySelector('.notes .comments .compose textarea'); a.value = 'who writes it?'; a.dispatchEvent(new Event('input', { bubbles: true })); a.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, ctrlKey: true, bubbles: true, cancelable: true })); })()`);
await sleep(600);
check('a second comment is the selected one', (await ev(`document.querySelector('.notes .c-card.active .c-text')?.textContent`)) === 'who writes it?');
await ev(`[...document.querySelectorAll('.notes .cm-comment')].find((x) => x.textContent === 'on friday').dispatchEvent(new MouseEvent('click', { bubbles: true }))`); await sleep(300);
check('clicking an underline selects its comment', (await ev(`document.querySelector('.notes .c-card.active .c-text')?.textContent`)) === 'Is friday too soon?');
await ev(`[...document.querySelectorAll('.notes .c-card')].find((x) => x.textContent.includes('who writes it?')).querySelector('.danger').click()`); await sleep(400);
check('delete removes a comment', (await stored())[0].comments.length === 1);
await ev(`document.activeElement?.blur()`); await sleep(300);
await shot('notes-comments');

// editing the passage away detaches it
await ev(`(() => { const v = ${view}; const d = v.state.doc.toString(); const i = d.indexOf('friday'); v.dispatch({ changes: { from: i, to: i + 6, insert: 'monday' } }); })()`); await sleep(700);
check('editing the passage away marks the comment detached', (await ev(`document.querySelector('.notes .c-card .c-quote')?.classList.contains('detached')`)) === true && !(await ev(`!!document.querySelector('.notes .cm-comment')`)));
await ev(`(() => { const v = ${view}; const d = v.state.doc.toString(); const i = d.indexOf('monday'); v.dispatch({ changes: { from: i, to: i + 6, insert: 'friday' } }); })()`); await sleep(700);

// resolve
await ev(`[...document.querySelectorAll('.notes .c-card button')].find((b) => b.textContent === 'resolve').click()`); await sleep(500);
list = await stored();
check('resolve keeps it on the note, resolved', list[0].comments?.[0]?.resolved > 0);
check('a resolved comment leaves the text and the list', !(await ev(`!!document.querySelector('.notes .cm-comment')`)) && !(await ev(`!!document.querySelector('.notes .c-list .c-card')`)));
await ev(`[...document.querySelectorAll('.notes .c-head button')].find((b) => b.textContent.startsWith('resolved')).click()`); await sleep(300);
check('resolved comments can be shown again', (await ev(`document.querySelectorAll('.notes .c-list .c-card.resolved').length`)) === 1);

// reading view
await ev(`[...document.querySelectorAll('.notes .modes button')].find((b) => b.textContent === 'read').click()`); await sleep(500);
check('the reading view shows the highlight as <mark>', (await ev(`document.querySelector('.notes article.md mark')?.textContent`)) === 'launch post');

check('no errors in the console', !logs.some((l) => /EXC|console.error/.test(l)), logs.join('\n'));
console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
done(fail ? 1 : 0);
