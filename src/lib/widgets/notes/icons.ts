/**
 * Note icons. A note's `icon` is either an emoji ("🧠") or one of the line
 * icons below, written `name` or `name:colour` ("folder:blue").
 */

/** 24×24 line icons, drawn with a 1.8 stroke and no fill. */
export const LINE_ICONS: Record<string, string> = {
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5',
  text: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5M19 19v2H6',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z',
  code: 'M8 6l-6 6 6 6M16 6l6 6-6 6',
  terminal: 'M4 5h16v14H4zM8 10l2 2-2 2M12 15h4',
  check: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 12l3 3 5-6',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  briefcase: 'M5 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7.5M18 14a6 6 0 0 1 4 7',
  calendar: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M8 3v4M16 3v4',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01',
  rocket: 'M5 15c-1.5 1.5-2 5-2 5s3.5-.5 5-2M9 15l-3-3c1-4 4-8 10-9 1 0 2 1 2 2-1 6-5 9-9 10zM14 10h.01',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  money: 'M3 6h18v12H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 9v.01M18 15v.01',
  cart: 'M3 4h2l2.4 11h10.2L20 7H6.2M9 20h.01M17 20h.01',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z',
  phone: 'M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM11 18h2',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18',
  link: 'M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1',
  image: 'M4 4h16v16H4zM4 16l5-5 4 4 2-2 5 5M15 9h.01',
  video: 'M3 6h13v12H3zM16 10l5-3v10l-5-3',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3zM20 16a3 3 0 1 1-3-3 3 3 0 0 1 3 3z',
  pen: 'M4 20l4-1 11-11-3-3L5 16zM14 6l3 3',
  brain: 'M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 3 3h0a3 3 0 0 0 3-3V7a3 3 0 0 0-3-3zM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-3 3 3 3 0 0 1-3-3',
  layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
  database: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  server: 'M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01',
  bug: 'M8 9a4 4 0 0 1 8 0v6a4 4 0 0 1-8 0zM12 9v10M4 13h4M16 13h4M5 7l3 2M19 7l-3 2M5 19l3-2M19 19l-3-2',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  key: 'M8 15a4 4 0 1 1 3-6.7L21 8v4h-3v3h-3l-1.3-1.3A4 4 0 0 1 8 15z',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 14H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 3.1V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.1a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  dumbbell: 'M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12',
  leaf: 'M5 19c0-9 6-14 15-14 0 9-5 15-14 15zM5 19l7-7',
  coffee: 'M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h2a2 2 0 0 1 0 4h-2M8 3v2M12 3v2',
  plane: 'M10 14l-7-3 2-2 7 1 5-6a2 2 0 0 1 3 3l-6 5 1 7-2 2-3-7',
  archive: 'M3 4h18v4H3zM5 8v11h14V8M10 12h4',
  pin: 'M12 17v4M8 3h8l-1 6 3 4H6l3-4z',
  hash: 'M5 9h14M5 15h14M10 3L8 21M16 3l-2 18',
};

export const ICON_NAMES = Object.keys(LINE_ICONS);

/** Colours for line icons. Missing means the text colour. */
export const ICON_COLORS: Record<string, string> = {
  gray: '#9ca3af',
  red: '#f87171',
  orange: '#fb923c',
  yellow: '#facc15',
  green: '#4ade80',
  teal: '#2dd4bf',
  blue: '#60a5fa',
  purple: '#a78bfa',
  pink: '#f472b6',
};

/** A handful of emoji to pick from, with words to search them by. Any other emoji can be typed. */
export const EMOJI: [string, string][] = [
  ['📝', 'note memo write'], ['📄', 'page doc'], ['📁', 'folder'], ['📂', 'folder open'], ['📚', 'books library learn'], ['📖', 'book read'],
  ['⭐', 'star favourite'], ['🔥', 'fire hot urgent'], ['✅', 'done check task'], ['📌', 'pin'], ['🎯', 'goal target'], ['🚀', 'launch rocket ship'],
  ['💡', 'idea bulb'], ['🧠', 'brain think learn'], ['🧪', 'test experiment lab'], ['🛠️', 'tools build fix'], ['⚙️', 'settings gear'], ['🐛', 'bug'],
  ['💻', 'laptop code computer'], ['🖥️', 'desktop server'], ['📱', 'phone mobile app'], ['🌐', 'web globe site'], ['🔗', 'link'], ['🔒', 'lock security'],
  ['🗂️', 'index cards organise'], ['🗃️', 'archive box database'], ['📊', 'chart stats report'], ['📈', 'growth chart up'], ['💰', 'money finance'], ['🧾', 'receipt invoice bill'],
  ['💼', 'work job business'], ['🏢', 'office company'], ['🤝', 'deal partner client'], ['👥', 'people team'], ['👤', 'person user'], ['🎤', 'interview talk mic'],
  ['📅', 'calendar date plan'], ['⏰', 'alarm time reminder'], ['🗓️', 'schedule week'], ['📣', 'marketing announce'], ['✉️', 'mail email'], ['💬', 'chat message'],
  ['🎨', 'design art'], ['🎬', 'video film'], ['🎵', 'music'], ['📷', 'photo camera'], ['✍️', 'writing'], ['🗺️', 'map plan architecture'],
  ['🏋️', 'gym fitness workout'], ['🩺', 'health doctor'], ['🍎', 'food health'], ['☕', 'coffee break'], ['🏠', 'home personal'], ['✈️', 'travel trip'],
  ['🌱', 'grow start'], ['🌙', 'night'], ['☀️', 'day morning'], ['🎉', 'celebrate'], ['❤️', 'love heart'], ['🧩', 'puzzle problem leetcode'],
  ['♟️', 'chess strategy'], ['🦀', 'crab'], ['🕌', 'mosque faith'], ['📦', 'package product'], ['🛒', 'shop store'], ['🧭', 'compass direction'],
];

export interface ParsedIcon {
  kind: 'line' | 'emoji';
  value: string;
  color?: string;
}

/** Read a note's icon; undefined when it has none or the name is unknown. */
export function parseIcon(icon: string | undefined): ParsedIcon | undefined {
  const v = icon?.trim();
  if (!v) return undefined;
  const [name, color] = v.split(':');
  if (LINE_ICONS[name]) return { kind: 'line', value: name, color: color && ICON_COLORS[color] ? ICON_COLORS[color] : undefined };
  if (/^[a-z-]+(:[a-z]+)?$/.test(v)) return undefined; // an unknown icon name
  return { kind: 'emoji', value: [...v].slice(0, 4).join('') };
}

/** Check an icon written by hand or by an agent: the cleaned value, or an error. */
export function normalizeIcon(input: string): { icon?: string; error?: string } {
  const v = input.trim();
  if (!v) return {};
  const [name, color] = v.toLowerCase().split(':');
  if (LINE_ICONS[name]) {
    if (color && !ICON_COLORS[color]) return { error: `unknown colour "${color}". Colours: ${Object.keys(ICON_COLORS).join(', ')}` };
    return { icon: color ? `${name}:${color}` : name };
  }
  if (/^[a-z-]+(:[a-z]+)?$/i.test(v)) return { error: `unknown icon "${name}". Icons: ${ICON_NAMES.join(', ')}; or an emoji` };
  return { icon: [...v].slice(0, 4).join('') };
}
