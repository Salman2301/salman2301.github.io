/**
 * The portfolio pieces the terminal points at: the e-book, projects and blog
 * posts. They live on salman2301.com (the Salman2301/portfolio repo); these
 * are the short versions plus the links. Kept free of imports so it can be
 * tested with plain node.
 */

export const SITE_URL = 'https://salman2301.com';

export const BOOK = {
  title: 'The Crab Inside You',
  subtitle: 'Why you end up where you started, again',
  author: 'Salman',
  price: '$4.99',
  pages: 247,
  formats: 'PDF + EPUB',
  buyUrl: 'https://salman2301.gumroad.com/l/the-crab-inside-you',
  pageUrl: `${SITE_URL}/book`,
  cover: '/book/the-crab-inside-you.jpg',
  blurb:
    'A crab in an open bucket could climb out at any moment, yet the others pull it back every time. This book is about the crab inside you, and how to finally climb out.',
} as const;

/** The opening of the book's Introduction, for `book peek`. The full sneak peek is on the book page. */
export const BOOK_PEEK: string[] = [
  'Introduction',
  '',
  'Do you end up where you started… again?',
  'This is a book about how and why it keeps happening to you.',
  'And maybe you’ll find something new this time, and try again.',
  'So, let’s get started.',
];

export interface PortfolioProject {
  id: string;
  name: string;
  tagline: string;
  url: string;
}

export const PROJECTS: PortfolioProject[] = [
  {
    id: 'vibeboard',
    name: 'vibeboard',
    tagline: 'every screen of your app on one board, tied to git; comments become agent tasks',
    url: 'https://github.com/Salman2301/vibeboard',
  },
  {
    id: 'wix-apps',
    name: 'Wix apps',
    tagline: 'nine small apps on the Wix App Market: printing, site search, sheet tables and more',
    url: `${SITE_URL}/projects#wix-apps`,
  },
  {
    id: 'terminal',
    name: 'this terminal',
    tagline: 'a terminal portfolio that doubles as a tiling workspace',
    url: 'https://github.com/Salman2301/salman2301.github.io',
  },
  { id: 'local-ffmpeg', name: 'local-ffmpeg', tagline: 'convert video in the browser with wasm ffmpeg', url: 'https://local-ffmpeg.vercel.app' },
];

export interface PortfolioPost {
  slug: string;
  title: string;
  date: string;
}

export const POSTS: PortfolioPost[] = [
  { slug: 'first-eval-by-hand', title: 'How I built my first eval by hand', date: '2026-12-17' },
  { slug: 'helix-ai', title: 'How Helix AI won an Honorable Mention in Google’s Chrome Built-in AI Challenge', date: '2026-12-17' },
  { slug: 'vibeboard', title: 'Vibeboard: every screen of your app on one board', date: '2026-12-17' },
];

export const postUrl = (slug: string): string => `${SITE_URL}/blog/${slug}`;

/** Finds a project or post by id/slug, case-insensitive, accepting a unique prefix ("vibe" → vibeboard). */
export function findByKey<T>(items: T[], key: (item: T) => string, query: string): T | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  const exact = items.find((i) => key(i).toLowerCase() === q);
  if (exact) return exact;
  const prefixed = items.filter((i) => key(i).toLowerCase().startsWith(q));
  return prefixed.length === 1 ? prefixed[0] : undefined;
}
