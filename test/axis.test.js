import { test } from 'node:test';
import assert from 'node:assert/strict';
import { axisLabels } from '../src/axis.js';

const TZ = 'Europe/Amsterdam';
const times = (startIso, n) => Array.from({ length: n }, (_, i) => Date.parse(startIso) + i * 900000);
const spread = (labels) => labels.every((a, k) => labels.slice(k + 1).every((b) => Math.abs(a.i - b.i) >= 6));

test('wide: now, every 3 hours, tomorrow at midnight and 24:00 at the end', () => {
  const t = times('2026-12-04T19:15:00+01:00', 115);
  const l = axisLabels(t, TZ, false);
  assert.deepEqual(l, [
    { i: 0, text: 'now' }, { i: 7, text: '21:00' }, { i: 19, text: 'tomorrow' }, { i: 31, text: '03:00' },
    { i: 43, text: '06:00' }, { i: 55, text: '09:00' }, { i: 67, text: '12:00' }, { i: 79, text: '15:00' },
    { i: 91, text: '18:00' }, { i: 103, text: '21:00' }, { i: 115, text: '24:00' },
  ]);
  assert.ok(spread(l));
});

test('narrow: only multiples of 6 hours', () => {
  const l = axisLabels(times('2026-12-04T19:15:00+01:00', 115), TZ, true);
  const hours = l.filter((x) => /^\d\d:00$/.test(x.text) && x.text !== '24:00').map((x) => x.text);
  assert.deepEqual(hours, ['06:00', '12:00', '18:00']);
  assert.ok(spread(l));
});

test('an hour within 1.5 hours of now, midnight or the end is dropped', () => {
  const l = axisLabels(times('2026-12-04T17:45:00+01:00', 121), TZ, false);
  assert.ok(!l.some((x) => x.i === 1), '18:00 right after now');
  assert.ok(l.some((x) => x.i === 13 && x.text === '21:00'));
  const cut = axisLabels(times('2026-12-04T19:15:00+01:00', 48), TZ, false);
  assert.ok(!cut.some((x) => x.text === '06:00'), '06:00 right before the end');
  assert.ok(spread(l) && spread(cut));
});

test('a start at 23:00 gives no separate 00:00 next to tomorrow', () => {
  const l = axisLabels(times('2026-12-04T23:00:00+01:00', 100), TZ, false);
  assert.ok(!l.some((x) => x.text === '00:00'));
  assert.deepEqual(l.find((x) => x.text === 'tomorrow'), { i: 4, text: 'tomorrow' });
});

test('labels follow the HA time zone, not the browser', () => {
  const tz = process.env.TZ;
  process.env.TZ = 'Asia/Tokyo';
  try {
    const l = axisLabels(times('2026-12-04T19:15:00+01:00', 115), TZ, false);
    assert.deepEqual(l.find((x) => x.text === 'tomorrow'), { i: 19, text: 'tomorrow' });
    assert.ok(l.some((x) => x.i === 7 && x.text === '21:00'));
  } finally {
    if (tz === undefined) delete process.env.TZ;
    else process.env.TZ = tz;
  }
});

test('on the day summer time ends the hours still land on whole hours', () => {
  // 25 October has 100 quarters: 02:00-03:00 happens twice
  const l = axisLabels(times('2026-10-24T22:00:00+02:00', 108), TZ, false);
  assert.ok(l.some((x) => x.text === 'tomorrow' && x.i === 8));
  assert.ok(l.some((x) => x.text === '03:00' && x.i === 8 + 16));
  assert.deepEqual(l.at(-1), { i: 108, text: '24:00' });
});

test('a cut series ends with the time of the end instead of 24:00', () => {
  const l = axisLabels(times('2026-12-04T19:15:00+01:00', 48), TZ, false);
  assert.deepEqual(l.at(-1), { i: 48, text: '07:15' });
});
