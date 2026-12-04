import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STANDS, parsePlan } from '../src/plan.js';
import { buildSeries, blockEnd, withLiveSoc } from '../src/series.js';

const TZ = 'Europe/Amsterdam';
const ch = (stand, soc) => String.fromCodePoint(19968 + STANDS.indexOf(stand) * 101 + soc);
const iso = (ms) => new Date(ms).toISOString();

// 23:00 to 01:00: four quarters today, four tomorrow
const START = Date.parse('2026-12-04T23:00:00+01:00');
const STANDEN = ['laden', 'laden', 'levert', 'levert', 'laden', 'spaart', 'laden', 'levert'];
const plan = parsePlan(`2|s=2026-12-04T23:00:00+01:00|p=sensor.np|q=${STANDEN.map((s, i) => ch(s, 40 + i)).join('')}`);
const quarter = (i, value) => ({ start: iso(START + i * 900000), end: iso(START + (i + 1) * 900000), value });
const today = [0, 1, 2, 3].map((i) => quarter(i, [0.2, 0.25, 0.3, 0.31][i]));
const tomorrow = [4, 5, 6, 7].map((i) => quarter(i, [0.1, 0.12, 0.15, 0.4][i - 4]));

test('price comes from raw_today and after midnight from raw_tomorrow', () => {
  const s = buildSeries(plan, { raw_today: today, raw_tomorrow: tomorrow }, null, null, undefined, TZ);
  assert.deepEqual(s.price, [0.2, 0.25, 0.3, 0.31, 0.1, 0.12, 0.15, 0.4]);
  assert.deepEqual(s.stand, STANDEN);
  assert.deepEqual(s.soc, [40, 41, 42, 43, 44, 45, 46, 47]);
  assert.deepEqual(s.t, plan.quarters.map((q) => q.t));
});

test('without raw_tomorrow the price is null', () => {
  const s = buildSeries(plan, { raw_today: today }, null, null, undefined, TZ);
  assert.deepEqual(s.price.slice(4), [null, null, null, null]);
});

test('without sun everything is 0', () => {
  const s = buildSeries(plan, { raw_today: today, raw_tomorrow: tomorrow }, null, null, undefined, TZ);
  for (const k of ['solar', 'solarLo', 'solarHi']) assert.deepEqual(s[k], new Array(8).fill(0));
});

test('sun is the half hour the quarter falls in, from today and tomorrow', () => {
  const half = (ms, e) => ({ period_start: iso(ms), pv_estimate: e, pv_estimate10: e / 2, pv_estimate90: e * 2 });
  const sToday = [half(START, 1), half(START + 1800000, 2)];
  const sTomorrow = [half(START + 3600000, 3)];
  const s = buildSeries(plan, { raw_today: today, raw_tomorrow: tomorrow }, sToday, sTomorrow, undefined, TZ);
  assert.deepEqual(s.solar, [1, 1, 2, 2, 3, 3, 0, 0]);
  assert.deepEqual(s.solarLo, [0.5, 0.5, 1, 1, 1.5, 1.5, 0, 0]);
  assert.deepEqual(s.solarHi, [2, 2, 4, 4, 6, 6, 0, 0]);
  assert.deepEqual(s.solcast, s.solar, 'without z the plan counts on the full estimate');
});

test('the sun line is what the plan counts on, the band stays the range of Solcast', () => {
  const half = (ms, e) => ({ period_start: iso(ms), pv_estimate: e, pv_estimate10: e / 2, pv_estimate90: e * 2 });
  const s = buildSeries({ ...plan, solarFactor: 0.8 }, { raw_today: today, raw_tomorrow: tomorrow }, [half(START, 1)], [], undefined, TZ);
  assert.deepEqual(s.solar.slice(0, 2), [0.8, 0.8]);
  assert.deepEqual(s.solcast.slice(0, 2), [1, 1]);
  assert.deepEqual(s.solarLo.slice(0, 2), [0.5, 0.5]);
  assert.deepEqual(s.solarHi.slice(0, 2), [2, 2]);
});

test('charge limit per day is the highest price of a laden quarter, null on a day without', () => {
  const s = buildSeries(plan, { raw_today: today, raw_tomorrow: tomorrow }, null, null, undefined, TZ);
  assert.deepEqual(s.chargeLimit, [0.25, 0.25, 0.25, 0.25, 0.15, 0.15, 0.15, 0.15]);
  const noLaden = parsePlan(`2|s=2026-12-04T23:00:00+01:00|p=sensor.np|q=${ch('levert', 1).repeat(4)}${ch('laden', 1)}`);
  const s2 = buildSeries(noLaden, { raw_today: today, raw_tomorrow: tomorrow }, null, null, undefined, TZ);
  assert.deepEqual(s2.chargeLimit, [null, null, null, null, 0.1]);
});

test('hours cuts the series', () => {
  const long = parsePlan(`2|s=2026-12-04T10:00:00+01:00|p=sensor.np|q=${ch('spaart', 50).repeat(56)}`);
  assert.equal(buildSeries(long, {}, null, null, 12, TZ).t.length, 48);
  assert.equal(buildSeries(long, {}, null, null, undefined, TZ).t.length, 56);
});

test('a very small hours value still shows one quarter', () => {
  const long = parsePlan(`2|s=2026-12-04T10:00:00+01:00|p=sensor.np|q=${ch('spaart', 50).repeat(8)}`);
  assert.equal(buildSeries(long, {}, null, null, 0.2, TZ).t.length, 1);
  assert.equal(buildSeries(long, {}, null, null, 1.1, TZ).t.length, 4);
});

test('blockEnd is the end of the run of equal stands', () => {
  const s = buildSeries(plan, { raw_today: today, raw_tomorrow: tomorrow }, null, null, undefined, TZ);
  assert.equal(blockEnd(s, 0), START + 2 * 900000);
  assert.equal(blockEnd(s, 2), START + 4 * 900000);
  assert.equal(blockEnd(s, 7), START + 8 * 900000);
});

test('the charge of now comes from the battery itself when it is known', () => {
  const s = buildSeries(plan, { raw_today: today, raw_tomorrow: tomorrow }, null, null, undefined, TZ);
  assert.deepEqual(withLiveSoc(s, '62.4').soc.slice(0, 2), [62, 41]);
  assert.deepEqual(withLiveSoc(s, 'unavailable').soc.slice(0, 2), [40, 41]);
  assert.deepEqual(withLiveSoc(s, undefined).soc.slice(0, 2), [40, 41]);
  assert.deepEqual(withLiveSoc(s, '140').soc.slice(0, 2), [40, 41]);
  assert.deepEqual(s.soc.slice(0, 1), [40], 'the original series stays as it was');
});
