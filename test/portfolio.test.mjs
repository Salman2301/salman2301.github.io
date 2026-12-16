// node test/portfolio.test.mjs — checks the data behind the book, projects and blog commands.
import { BOOK, BOOK_PEEK, POSTS, PROJECTS, findByKey, postUrl } from '../src/lib/core/portfolio.ts';

let fail = 0;
const check = (n, ok, info = '') => { if (!ok) fail++; console.log(ok ? 'ok  ' : 'FAIL', n, ok ? '' : String(info)); };

check('book links to Gumroad at $4.99', BOOK.buyUrl === 'https://salman2301.gumroad.com/l/the-crab-inside-you' && BOOK.price === '$4.99');
check('book peek is a short excerpt', BOOK_PEEK.join(' ').split(/\s+/).length < 80, BOOK_PEEK.length);
check('vibeboard is the first project and links its repo', PROJECTS[0].id === 'vibeboard' && PROJECTS[0].url === 'https://github.com/Salman2301/vibeboard');
check('every link is https', [...PROJECTS.map((p) => p.url), BOOK.buyUrl, BOOK.pageUrl].every((u) => u.startsWith('https://')));
check('ids and slugs are unique', new Set(PROJECTS.map((p) => p.id)).size === PROJECTS.length && new Set(POSTS.map((p) => p.slug)).size === POSTS.length);
check('posts are newest first', POSTS.every((p, i) => i === 0 || POSTS[i - 1].date >= p.date));
check('postUrl points at salman2301.com/blog', postUrl('vibeboard') === 'https://salman2301.com/blog/vibeboard');

const id = (p) => p.id;
check('findByKey matches exactly, ignoring case', findByKey(PROJECTS, id, 'Wix-Apps')?.id === 'wix-apps');
check('the Wix apps open their section of the projects page', findByKey(PROJECTS, id, 'wix')?.url === 'https://salman2301.com/projects#wix-apps');
check('CrossFitOS and hookflock are not listed', !PROJECTS.some((p) => /crossfit|hookflock/i.test(p.id + p.name + p.tagline + p.url)));
check('findByKey accepts a unique prefix', findByKey(PROJECTS, id, 'vibe')?.id === 'vibeboard');
check('findByKey rejects an empty query', findByKey(PROJECTS, id, '  ') === undefined);
check('findByKey rejects an unknown name', findByKey(PROJECTS, id, 'nope') === undefined);
const items = [{ id: 'abc' }, { id: 'abd' }];
check('findByKey rejects an ambiguous prefix', findByKey(items, id, 'ab') === undefined);

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('all passed');
