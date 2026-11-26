/**
 * Checks for src/zoned-date.ts, the Date that /mcp's tools read local time
 * with. Run it on a UTC clock, like a Worker's:
 *
 *   TZ=UTC node test/zoned-date.test.mjs
 */

import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

let fail = 0;
const check = (name, ok, info = '') => {
  if (!ok) fail++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : String(info));
};

if (new Date(0).getTimezoneOffset() !== 0) {
  console.log('run this with TZ=UTC, like a Worker');
  process.exit(1);
}

const here = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'zoned-date-'));
const out = join(dir, 'zoned-date.mjs');
await build({ entryPoints: [join(here, '..', 'src', 'zoned-date.ts')], outfile: out, bundle: true, format: 'esm', platform: 'neutral', logLevel: 'warning' });
const { ZonedDate: Z, setZone, currentZone } = await import(pathToFileURL(out).href);
rmSync(dir, { recursive: true, force: true });

const iso = (d) => d.toISOString();

/* India: +5:30, no daylight saving */
check('a known zone is taken', setZone('Asia/Kolkata') === 'Asia/Kolkata' && currentZone() === 'Asia/Kolkata');
check('local parts make the right instant', iso(new Z(2026, 10, 27, 9, 0)) === '2026-11-27T03:30:00.000Z', iso(new Z(2026, 10, 27, 9, 0)));
check('a date-time with no zone is local', iso(new Z('2026-11-27T09:00')) === '2026-11-27T03:30:00.000Z', iso(new Z('2026-11-27T09:00')));
check('so is one with a space and seconds', iso(new Z('2026-11-27 23:59:59')) === '2026-11-27T18:29:59.000Z', iso(new Z('2026-11-27 23:59:59')));
check('a date alone stays UTC, as the language says', iso(new Z('2026-11-27')) === '2026-11-27T00:00:00.000Z');
check('a time with Z stays as it is', iso(new Z('2026-11-27T09:00:00Z')) === '2026-11-27T09:00:00.000Z');

const late = new Z(Date.UTC(2026, 10, 26, 20, 0)); // 01:30 on the 27th in India
check('getters read the local day', late.getFullYear() === 2026 && late.getMonth() === 10 && late.getDate() === 27, [late.getFullYear(), late.getMonth(), late.getDate()]);
check('getters read the local time', late.getHours() === 1 && late.getMinutes() === 30 && late.getSeconds() === 0, [late.getHours(), late.getMinutes()]);
check('getDay is the local weekday', late.getDay() === 5, late.getDay());
check('getTimezoneOffset is -330', late.getTimezoneOffset() === -330, late.getTimezoneOffset());
check('toLocaleDateString uses the zone', late.toLocaleDateString('en-US', { weekday: 'long' }) === 'Friday', late.toLocaleDateString('en-US', { weekday: 'long' }));
check('an explicit timeZone still wins', late.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }) === 'Thursday');

const midnight = new Z(late.getTime());
midnight.setHours(0, 0, 0, 0);
check('setHours is local', iso(midnight) === '2026-11-26T18:30:00.000Z', iso(midnight));
const moved = new Z(2026, 10, 27, 9, 0);
moved.setDate(moved.getDate() + 5);
check('setDate keeps the local time', iso(moved) === '2026-12-02T03:30:00.000Z', iso(moved));

check('a day past the month rolls over', new Z(2026, 0, 32).getMonth() === 1 && new Z(2026, 0, 32).getDate() === 1);
check('day 0 is the last day of the month before', new Z(2026, 2, 0).getDate() === 28);
check('two arguments mean the first of the month', iso(new Z(2026, 10)) === '2026-10-31T18:30:00.000Z', iso(new Z(2026, 10)));
check('it is still a Date', new Z() instanceof Date && Math.abs(new Z().getTime() - Date.now()) < 1000);
check('copying keeps the instant', new Z(late).getTime() === late.getTime());
check('Date.now is untouched', Math.abs(Z.now() - Date.now()) < 1000);
check('parse reads local date-times', Z.parse('2026-11-27T09:00') === Date.UTC(2026, 10, 27, 3, 30));
check('an invalid date stays invalid', Number.isNaN(new Z('nonsense').getTime()) && Number.isNaN(new Z(NaN).getHours()));
check('JSON is still UTC', JSON.stringify(new Z(2026, 10, 27, 9)) === '"2026-11-27T03:30:00.000Z"');

/* New York: daylight saving starts 8 March 2026 and ends 1 November 2026 */
setZone('America/New_York');
check('summer time is UTC-4', iso(new Z(2026, 2, 8, 12)) === '2026-03-08T16:00:00.000Z', iso(new Z(2026, 2, 8, 12)));
check('before the switch it is UTC-5', iso(new Z(2026, 2, 8, 1, 30)) === '2026-03-08T06:30:00.000Z', iso(new Z(2026, 2, 8, 1, 30)));
check('after it ends it is UTC-5 again', iso(new Z(2026, 10, 1, 12)) === '2026-11-01T17:00:00.000Z', iso(new Z(2026, 10, 1, 12)));
check('the offset follows the date', new Z(2026, 6, 1).getTimezoneOffset() === 240 && new Z(2026, 0, 1).getTimezoneOffset() === 300);

/* Bad names */
check('an unknown zone means UTC', setZone('Not/AZone') === 'UTC' && iso(new Z(2026, 10, 27, 9)) === '2026-11-27T09:00:00.000Z');

console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
process.exit(fail ? 1 : 0);
