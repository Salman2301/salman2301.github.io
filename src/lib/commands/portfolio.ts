import type { CommandDef } from '../core/types';
import { BOOK, BOOK_PEEK, POSTS, PROJECTS, SITE_URL, findByKey, postUrl } from '../core/portfolio';
import LinkList from '../terminal/output/LinkList.svelte';

function open(url: string) {
  window.open(url, '_blank', 'noopener');
}

const commands: CommandDef[] = [
  {
    name: 'book',
    aliases: ['ebook'],
    description: `my e-book, ${BOOK.title}: "book peek" to read its first lines, "book buy" to get it`,
    usage: 'book [peek|buy|open]',
    group: 'general',
    complete: (args) => (args.length <= 1 ? ['peek', 'buy', 'open'] : []),
    run: (ctx) => {
      const sub = (ctx.args[0] ?? '').toLowerCase();
      if (sub === 'peek') {
        BOOK_PEEK.forEach((line, i) => ctx.print(line, i === 0 ? 'accent' : 'normal'));
        ctx.print('');
        ctx.print(`Keep reading the introduction and chapter 1 free: ${BOOK.pageUrl}#sneak-peek`, 'muted');
        return;
      }
      if (sub === 'buy') {
        ctx.print(`opening Gumroad: ${BOOK.buyUrl}`, 'muted');
        return open(BOOK.buyUrl);
      }
      if (sub === 'open') {
        ctx.print(`opening ${BOOK.pageUrl}`, 'muted');
        return open(BOOK.pageUrl);
      }
      if (sub) return ctx.print(`unknown option "${sub}". Try: book, book peek, book buy, book open`, 'error');
      ctx.render(LinkList, {
        title: 'e-book',
        image: BOOK.cover,
        imageAlt: `Cover of ${BOOK.title}`,
        intro: `${BOOK.title}: ${BOOK.subtitle}. By ${BOOK.author}. ${BOOK.blurb}`,
        items: [
          { label: `Buy it for ${BOOK.price}`, note: `${BOOK.pages} pages, ${BOOK.formats}, on Gumroad`, href: BOOK.buyUrl },
          { label: 'Read the free sneak peek', note: 'the introduction and the opening of chapter 1', href: `${BOOK.pageUrl}#sneak-peek` },
        ],
        footer: 'type "book peek" to read the first lines here',
      });
    },
  },
  {
    name: 'projects',
    aliases: ['work'],
    description: 'what I build: vibeboard, CrossFitOS, hookflock and more. "projects vibeboard" opens one',
    usage: 'projects [<name>]',
    group: 'general',
    complete: (args) => (args.length <= 1 ? PROJECTS.map((p) => p.id) : []),
    run: (ctx) => {
      if (ctx.args[0]) {
        const p = findByKey(PROJECTS, (x) => x.id, ctx.args[0]);
        if (!p) return ctx.print(`no project "${ctx.args[0]}". Try: ${PROJECTS.map((x) => x.id).join(', ')}`, 'error');
        ctx.print(`opening ${p.name}: ${p.url}`, 'muted');
        return open(p.url);
      }
      ctx.render(LinkList, {
        title: 'projects',
        items: PROJECTS.map((p) => ({ label: p.name, note: p.tagline, href: p.url })),
        footer: `all projects: ${SITE_URL}/projects`,
        footerHref: `${SITE_URL}/projects`,
      });
    },
  },
  {
    name: 'blog',
    aliases: ['posts'],
    description: 'my blog posts. "blog vibeboard" opens one',
    usage: 'blog [<post>]',
    group: 'general',
    complete: (args) => (args.length <= 1 ? POSTS.map((p) => p.slug) : []),
    run: (ctx) => {
      if (ctx.args[0]) {
        const p = findByKey(POSTS, (x) => x.slug, ctx.args[0]);
        if (!p) return ctx.print(`no post "${ctx.args[0]}". Try: ${POSTS.map((x) => x.slug).join(', ')}`, 'error');
        ctx.print(`opening ${postUrl(p.slug)}`, 'muted');
        return open(postUrl(p.slug));
      }
      ctx.render(LinkList, {
        title: 'blog',
        items: POSTS.map((p) => ({ label: p.title, note: p.date, href: postUrl(p.slug) })),
        footer: `every post, and RSS: ${SITE_URL}/blog`,
        footerHref: `${SITE_URL}/blog`,
      });
    },
  },
];

export default commands;
