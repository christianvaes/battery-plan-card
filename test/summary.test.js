import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chargeWindows, chargeTops, fullAt, emptyAt, saveFor, sunLater, spreadNotes } from '../src/summary.js';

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

test('when it is empty now, empty is the next time it runs empty after charging', () => {
  assert.equal(emptyAt(series(['leeg', 'leeg', 'laden', 'levert', 'leeg'], [10, 10, 14, 11, 10])), T0 + 4 * Q);
  assert.equal(emptyAt(series(['leeg', 'leeg'], [10, 10])), null, 'empty all the time: the info line says so');
  assert.equal(emptyAt(series(['leeg', 'laden', 'levert'], [10, 14, 12])), null);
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
const NOW = T0;
// the package's cheap quarters: start/end iso, goedkoop ja or nee
const q = (h, ja) => ({ start: new Date(NOW + h * 3600000).toISOString(), end: new Date(NOW + h * 3600000 + Q).toISOString(), goedkoop: ja ? 'ja' : 'nee' });
const cheap = (today, tomorrow) => ({ 'sensor.dynamisch_goedkoopste_periode': { state: 'Nee', attributes: { raw_today: today, raw_tomorrow: tomorrow } } });
const spreads = (today, tomorrow) => ({
  'sensor.dynamisch_spread_indicatie_nom': st(today), 'sensor.dynamisch_spread_indicatie_nom_morgen': st(tomorrow),
  'input_number.dynamisch_minimale_spread': st(25),
});

test('a spread below the minimum blocks grid charging in cheap quarters still to come', () => {
  const states = { ...spreads(18, 32.9), ...cheap([q(2, true)], [q(8, true)]) };
  assert.deepEqual(spreadNotes(states, NOW), [{ day: 'today', spread: 18, min: 25 }]);
  const pa = { ...spreads(0, 20.8), ...cheap([q(1, false)], [q(7, true)]) };
  assert.deepEqual(spreadNotes(pa, NOW), [{ day: 'tomorrow', spread: 20.8, min: 25 }]);
});

test('no note without cheap quarters to come: it would not charge anyway', () => {
  assert.deepEqual(spreadNotes({ ...spreads(0, 20), ...cheap([q(1, false)], []) }, NOW), [], 'no cheap quarters (X is 0)');
  assert.deepEqual(spreadNotes({ ...spreads(10, 30), ...cheap([q(-2, true)], []) }, NOW), [], 'the cheap quarters are over');
  assert.deepEqual(spreadNotes(spreads(10, 10), NOW), [], 'without the package sensor');
  assert.deepEqual(spreadNotes({ ...spreads(10, 10), ...cheap([q(2, true)], []), 'input_number.dynamisch_minimale_spread': st('unknown') }, NOW), []);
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

test('a dot on the top of each charge moment, grid and sun together, in the colour of what brought it there', () => {
  // grid 10 -> 50, an hour of spaart, sun 50 -> 80: one moment, top on the sun
  const s = series(['laden', 'laden', 'spaart', 'spaart', 'zon', 'zon', 'levert'], [30, 50, 50, 50, 65, 80, 78]);
  assert.deepEqual(chargeTops(s), [{ i: 5, soc: 80, stand: 'zon' }]);
});

test('the top is the first quarter it reaches its highest charge, as "full" in the summary', () => {
  const s = series(['levert', 'zon', 'zon', 'zon', 'zon'], [60, 80, 100, 100, 100]);
  assert.deepEqual(chargeTops(s), [{ i: 2, soc: 100, stand: 'zon' }]);
});

test('no dot for a rise of less than 5 points, separate moments more than an hour apart', () => {
  const stands = ['laden', 'levert', 'levert', 'levert', 'levert', 'levert', 'zon', 'levert'];
  assert.deepEqual(chargeTops(series(stands, [12, 11, 10, 9, 8, 7, 9, 8])), [], 'grid +2 and sun +2');
  // the first moment starts now, so it rises from the charge of now: nothing to see. The sun later adds 15 points
  assert.deepEqual(chargeTops(series(stands, [30, 29, 28, 27, 26, 25, 40, 39])), [{ i: 6, soc: 40, stand: 'zon' }]);
});
