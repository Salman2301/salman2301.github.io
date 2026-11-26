/**
 * A Date that tells local time in one time zone of our choosing.
 *
 * A Worker's clock runs on UTC, but the site's task code reads dates in local
 * time: "today", "tomorrow 09:00", the hour now. scripts/build-tools.mjs
 * injects this class in place of Date into the bundle of that code, so the
 * tools keep working in the user's time zone (TIME_ZONE in wrangler.jsonc).
 *
 * An instant stays the same instant, so stored timestamps are untouched: only
 * reading local parts (getHours, getDate, ...) and building a date from local
 * parts (new Date(y, m, d), "2026-11-27T09:00", setHours) use the zone.
 */

// Here `Date` is still the built-in one: esbuild does not inject into the file it injects.
const Native = Date;

let zone = 'UTC';
let clock = formatFor(zone);
/** Offset of the zone from UTC, in ms, per quarter hour of UTC time. */
const offsets = new Map<number, number>();
const QUARTER = 900_000;

function formatFor(tz: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  });
}

/** Use this IANA time zone from now on. An unknown name means UTC. Returns the zone in use. */
export function setZone(tz: string): string {
  const name = String(tz || 'UTC');
  if (name === zone) return zone;
  try {
    clock = formatFor(name);
    zone = name;
  } catch {
    clock = formatFor('UTC');
    zone = 'UTC';
  }
  offsets.clear();
  return zone;
}

export const currentZone = (): string => zone;

/**
 * How far the zone's clock is ahead of UTC at instant t, in ms. Zones change
 * their offset only on a quarter hour, so one lookup serves the whole quarter.
 */
function offset(t: number): number {
  if (!Number.isFinite(t)) return 0;
  const key = Math.floor(t / QUARTER);
  let off = offsets.get(key);
  if (off === undefined) {
    const at = key * QUARTER;
    const p: Record<string, number> = {};
    for (const part of clock.formatToParts(new Native(at))) if (part.type !== 'literal') p[part.type] = Number(part.value);
    off = Native.UTC(p.year ?? 1970, (p.month ?? 1) - 1, p.day ?? 1, (p.hour ?? 0) % 24, p.minute ?? 0, p.second ?? 0) - at;
    if (offsets.size > 4096) offsets.clear();
    offsets.set(key, off);
  }
  return off;
}

/** The instant at which the zone's clock reads these parts. Parts may overflow, as with Date. */
function instant(y: number, mo: number, d: number, h: number, mi: number, s: number, ms: number): number {
  const asUtc = Native.UTC(y, mo, d, h, mi, s, ms);
  if (!Number.isFinite(asUtc)) return NaN;
  return asUtc - offset(asUtc - offset(asUtc));
}

/** The zone's clock at instant t, as a date whose UTC fields hold the local parts. */
function wall(t: number): Date {
  return new Native(t + offset(t));
}

/** A date and time with no zone, which the language reads as local time. A date alone is UTC. */
const LOCAL = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3})\d*)?)?$/;

function timeOf(args: unknown[]): number {
  if (args.length === 0) return Native.now();
  if (args.length === 1) {
    const v = args[0];
    if (typeof v === 'string') {
      const m = LOCAL.exec(v.trim());
      if (m) return instant(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +(m[6] ?? 0), +(m[7] ?? '0').padEnd(3, '0'));
    }
    return new Native(v as string | number | Date).getTime();
  }
  const n = args.map(Number);
  return instant(n[0]!, n[1]!, n[2] ?? 1, n[3] ?? 0, n[4] ?? 0, n[5] ?? 0, n[6] ?? 0);
}

type Parts = { y?: number; mo?: number; d?: number; h?: number; mi?: number; s?: number; ms?: number };

function setLocal(date: Date, p: Parts): number {
  const w = wall(date.getTime());
  return date.setTime(
    instant(
      p.y ?? w.getUTCFullYear(),
      p.mo ?? w.getUTCMonth(),
      p.d ?? w.getUTCDate(),
      p.h ?? w.getUTCHours(),
      p.mi ?? w.getUTCMinutes(),
      p.s ?? w.getUTCSeconds(),
      p.ms ?? w.getUTCMilliseconds(),
    ),
  );
}

export class ZonedDate extends Native {
  constructor(...args: unknown[]) {
    super(timeOf(args));
  }

  static override parse(text: string): number {
    return timeOf([String(text)]);
  }

  override getFullYear(): number {
    return wall(this.getTime()).getUTCFullYear();
  }
  override getMonth(): number {
    return wall(this.getTime()).getUTCMonth();
  }
  override getDate(): number {
    return wall(this.getTime()).getUTCDate();
  }
  override getDay(): number {
    return wall(this.getTime()).getUTCDay();
  }
  override getHours(): number {
    return wall(this.getTime()).getUTCHours();
  }
  override getMinutes(): number {
    return wall(this.getTime()).getUTCMinutes();
  }
  override getSeconds(): number {
    return wall(this.getTime()).getUTCSeconds();
  }
  override getTimezoneOffset(): number {
    return -offset(this.getTime()) / 60_000;
  }

  override setFullYear(y: number, mo?: number, d?: number): number {
    return setLocal(this, { y, mo, d });
  }
  override setMonth(mo: number, d?: number): number {
    return setLocal(this, { mo, d });
  }
  override setDate(d: number): number {
    return setLocal(this, { d });
  }
  override setHours(h: number, mi?: number, s?: number, ms?: number): number {
    return setLocal(this, { h, mi, s, ms });
  }
  override setMinutes(mi: number, s?: number, ms?: number): number {
    return setLocal(this, { mi, s, ms });
  }
  override setSeconds(s: number, ms?: number): number {
    return setLocal(this, { s, ms });
  }
  override setMilliseconds(ms: number): number {
    return setLocal(this, { ms });
  }

  override toLocaleString(locales?: string | string[], options?: Intl.DateTimeFormatOptions): string {
    return super.toLocaleString(locales, { timeZone: zone, ...options });
  }
  override toLocaleDateString(locales?: string | string[], options?: Intl.DateTimeFormatOptions): string {
    return super.toLocaleDateString(locales, { timeZone: zone, ...options });
  }
  override toLocaleTimeString(locales?: string | string[], options?: Intl.DateTimeFormatOptions): string {
    return super.toLocaleTimeString(locales, { timeZone: zone, ...options });
  }
}

export { ZonedDate as Date };
