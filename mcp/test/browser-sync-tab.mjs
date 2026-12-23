// A sync pull loads the other device's copy, which carries the tab that was
// open there. This browser must stay on the tab it was showing, by hand
// ("sync pull") and on its own (auto sync when the page gets focus again),
// also on a tab opened here that the copy does not have yet.
// Run after `vite build` with `vite preview` on 4317:
//   cat browser-header.mjs browser-sync-tab.mjs > /tmp/x.mjs && node /tmp/x.mjs <outdir>
await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('ws', { create: true });` });
await send('Page.navigate', { url: 'http://localhost:4317/' });
await sleep(3000);

const runCmd = async (line) => { await ev(`(() => { const i = document.querySelector('.input-line input'); i.focus(); i.value = ${JSON.stringify(line)}; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); })()`); await sleep(800); };
const FILE = `(async () => (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('ws')).getFileHandle('salman2301-workspace.json')))()`;
const readWs = () => ev(`${FILE}.then(async (fh) => (await fh.getFile()).text())`);
const writeWs = (text) => ev(`${FILE}.then(async (fh) => { const w = await fh.createWritable(); await w.write(${JSON.stringify(text)}); await w.close(); return 'ok'; })`);
const local = () => ev(`localStorage.getItem('s2301:workspace:v1')`).then((t) => JSON.parse(t));

await runCmd('tab new second');
await sleep(500);
const before = await local();
check('two tabs, the new one open', before.tabs.length === 2 && before.tabs[1].id === before.active, JSON.stringify(before.tabs));
const second = before.active, first = before.tabs[0].id;

await runCmd('sync folder');
await sleep(2000);
const doc = JSON.parse((await readWs()) ?? '{}');
check('the folder has this workspace', doc.data?.['workspace:v1']?.active === second);

// "Another device" was on the first tab, and added a task.
const w = doc.data['workspace:v1'];
const firstData = w.tabs.find((t) => t.id === first).data;
w.tabs = w.tabs.map((t) => (t.id === first ? { id: t.id, name: t.name } : t.id === second ? { id: t.id, name: t.name, data: { root: w.root, template: w.template, focused: w.focused, maximized: w.maximized } } : t));
Object.assign(w, firstData, { active: first });
doc.data['tasks:list'] = [...(doc.data['tasks:list'] ?? []), { id: 'x1', no: 99, text: 'From elsewhere', done: false, pomodoros: 0, projectId: 'inbox', createdAt: Date.now() }];
await writeWs(JSON.stringify(doc));

await runCmd('sync pull');
await sleep(3000);
const after = await local();
check('the pulled data is here', (await ev(`localStorage.getItem('s2301:tasks:list')`))?.includes('From elsewhere'));
check('this browser stays on its tab', after.active === second, `active ${after.active}, wanted ${second}`);
check('both tabs are still there, with their layouts', after.tabs.length === 2 && !!after.tabs.find((t) => t.id === first)?.data && !after.tabs.find((t) => t.id === second)?.data && !!after.root);

// Auto sync: a tab opened here since the last sync, then the other device writes again.
await runCmd('tab new third');
await sleep(500);
const third = (await local()).active;
const doc2 = JSON.parse((await readWs()) ?? '{}');
check('the copy does not have the new tab yet', !doc2.data['workspace:v1'].tabs.some((t) => t.id === third));
doc2.data['tasks:list'].push({ id: 'x2', no: 100, text: 'Second change', done: false, pomodoros: 0, projectId: 'inbox', createdAt: Date.now() });
await writeWs(JSON.stringify(doc2));
await sleep(5500); // auto sync checks at most every 5s
await ev(`window.dispatchEvent(new Event('focus'))`);
await sleep(4000);
const after2 = await local();
check('auto sync loaded the change', (await ev(`localStorage.getItem('s2301:tasks:list')`))?.includes('Second change'));
check('auto sync stays on the tab opened here', after2.active === third && after2.tabs.length === 3, `active ${after2.active}, wanted ${third}; ${after2.tabs.length} tabs`);
console.log(logs.join('\n'));
console.log(fail ? `${fail} FAILED` : 'ALL PASSED');
done(fail ? 1 : 0);
