import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chargeWindows, fullAt, emptyAt, saveFor, sunLater, spreadNotes } from '../src/summary.js';

const Q = 900000;
const T0 = Date.parse('2026-12-04T20:00:00+01:00');
// a series as buildSeries makes it: one entry per quarter
const series = (stands, socs, prices) => ({
  t: stands.map((_, i) => T0 + i * Q), stand: stands, soc: socs, price: prices || stands.map(() => 0.25),
});

test('a charge window runs from the first to the last laden quarter close together', () => {
  const s = series(['levert', 'laden', 'spaart', 'laden', 'laden', 'spaart', 'levert'], [50, 54, 54, 58, 62, 62, 60]);
  assert.deepEqual(chargeWindows(s), [{ start: T0 + Q, end: T0 + 5 * Q, soc: 62 }]);
});

test('laden quarters more than an hour apart are separate windows, at most three', () => {
  const stands = ['laden', 'spaart', 'spaart', 'spaart', 'spaart', 'spaart', 'laden'];
  assert.deepEqual(chargeWindows(series(stands, stands.map(() => 50))), [{ start: T0, end: T0 + Q, soc: 50 }, { start: T0 + 6 * Q, end: T0 + 7 * Q, soc: 50 }]);
  const many = Array.from({ length: 40 }, (_, i) => (i % 10 === 0 ? 'laden' : 'spaart'));
  assert.equal(chargeWindows(series(many, many.map(() => 50))).length, 3);
});

test('no laden quarter gives no charge window', () => {
  assert.deepEqual(chargeWindows(series(['levert', 'spaart'], [50, 50])), []);
});

test('full is the first quarter that ends at 100 percent', () => {
  assert.equal(fullAt(series(['zon', 'zon', 'zon', 'levert'], [90, 99, 100, 98])), T0 + 3 * Q);
  assert.equal(fullAt(series(['zon', 'levert'], [80, 79])), null);
});

test('full is the maximum charge the automation uses, also below 100', () => {
  assert.equal(fullAt(series(['zon', 'zon', 'levert'], [85, 90, 89]), 90), T0 + 2 * Q);
  assert.equal(fullAt(series(['zon', 'levert'], [90, 89]), 90), null, 'already full now');
});

test('no "full" when the battery is already full now', () => {
  assert.equal(fullAt(series(['spaart', 'spaart', 'levert'], [100, 100, 98])), null);
});

test('empty is the start of the first leeg quarter', () => {
  assert.equal(emptyAt(series(['levert', 'levert', 'leeg', 'leeg'], [14, 11, 10, 10])), T0 + 2 * Q);
  assert.equal(emptyAt(series(['levert'], [40])), null);
});

test('a spaart quarter saves for the next block it supplies at a higher price', () => {
  const s = series(['spaart', 'spaart', 'levert', 'levert', 'spaart'], [60, 60, 58, 56, 56], [0.22, 0.24, 0.31, 0.38, 0.2]);
  assert.deepEqual(saveFor(s, 0), { start: T0 + 2 * Q, end: T0 + 4 * Q, price: 0.38 });
  assert.equal(saveFor(s, 4), null, 'nothing after it');
  assert.equal(saveFor(s, 2), null, 'not a spaart quarter');
});

test('a supply block that is not more expensive is no reason to save', () => {
  const s = series(['spaart', 'levert'], [60, 58], [0.3, 0.29]);
  assert.equal(saveFor(s, 0), null);
});

const st = (v) => ({ state: String(v) });
test('a spread below the minimum blocks grid charging that day', () => {
  const states = {
    'sensor.dynamisch_spread_indicatie_nom': st(18), 'sensor.dynamisch_spread_indicatie_nom_morgen': st(32.9),
    'input_number.dynamisch_minimale_spread': st(25),
  };
  assert.deepEqual(spreadNotes(states, { today: true, tomorrow: true }), [{ day: 'today', spread: 18, min: 25 }]);
});

test('no note for a day the plan does not show, or without the package sensors', () => {
  const states = {
    'sensor.dynamisch_spread_indicatie_nom': st(10), 'sensor.dynamisch_spread_indicatie_nom_morgen': st(10),
    'input_number.dynamisch_minimale_spread': st(25),
  };
  assert.deepEqual(spreadNotes(states, { today: true, tomorrow: false }), [{ day: 'today', spread: 10, min: 25 }]);
  assert.deepEqual(spreadNotes({}, { today: true, tomorrow: true }), []);
  assert.deepEqual(spreadNotes({ ...states, 'input_number.dynamisch_minimale_spread': st('unknown') }, { today: true, tomorrow: true }), []);
});

test('sun to the grid: the next block in which it charges on sun', () => {
  const s = series(['zon_net', 'zon_net', 'levert', 'zon', 'zon', 'zon_net'], [60, 60, 59, 63, 67, 67]);
  const days = s.t.map(() => '2026-12-04');
  assert.deepEqual(sunLater(s, 0, days), { start: T0 + 3 * Q, end: T0 + 5 * Q });
  assert.equal(sunLater(s, 5, days), null, 'no sun block after it');
  assert.equal(sunLater(s, 3, days), null, 'not a zon_net quarter');
});

test('sun to the grid has no reason from a sun block on another day', () => {
  const s = series(['zon_net', 'levert', 'zon'], [100, 99, 100]);
  assert.equal(sunLater(s, 0, ['2026-12-04', '2026-12-04', '2026-12-05']), null);
});
