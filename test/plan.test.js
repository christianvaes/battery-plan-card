import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STANDS, parsePlan, currentPlan } from '../src/plan.js';

const ch = (stand, soc) => String.fromCodePoint(19968 + STANDS.indexOf(stand) * 101 + soc);

test('stands are in the order the automation writes them', () => {
  assert.deepEqual(STANDS, ['laden', 'levert', 'spaart', 'zon', 'zon_net', 'apparaat', 'leeg']);
});

test('decodes one character per quarter into stand and charge', () => {
  const p = parsePlan('1|2026-12-04T19:15:00+01:00|sensor.dynamisch_nordpool|一佨偝');
  assert.equal(p.priceEntity, 'sensor.dynamisch_nordpool');
  assert.equal(p.start, Date.parse('2026-12-04T19:15:00+01:00'));
  assert.deepEqual(p.quarters.map((q) => [q.stand, q.soc]), [['laden', 0], ['zon', 57], ['apparaat', 100]]);
});

test('decodes the last stand, leeg at 0', () => {
  const p = parsePlan(`1|2026-12-04T19:15:00+01:00|sensor.x|${String.fromCodePoint(19968 + 606)}`);
  assert.deepEqual(p.quarters.map((q) => [q.stand, q.soc]), [['leeg', 0]]);
});

test('rejects another version, an empty state and a broken format', () => {
  assert.equal(parsePlan('2|2026-12-04T19:15:00+01:00|sensor.x|一'), null);
  assert.equal(parsePlan(''), null);
  assert.equal(parsePlan('1|x'), null);
  assert.equal(parsePlan('1|not a date|sensor.x|一'), null);
  assert.equal(parsePlan('1|2026-12-04T19:15:00+01:00|sensor.x|'), null);
  assert.equal(parsePlan('1|2026-12-04T19:15:00+01:00|sensor.x|abc'), null);
  assert.equal(parsePlan(undefined), null);
});

test('quarters run on epoch time across the end of summer time', () => {
  const p = parsePlan(`1|2026-10-25T01:45:00+02:00|sensor.x|${ch('spaart', 50).repeat(8)}`);
  assert.equal(p.quarters.length, 8);
  assert.equal(p.quarters[5].t, Date.parse('2026-10-25T02:00:00+01:00'));
  p.quarters.forEach((q, i) => assert.equal(q.t, p.start + i * 900000));
});

test('currentPlan drops quarters that are over, so the first one is now', () => {
  const p = parsePlan(`1|2026-12-04T19:15:00+01:00|sensor.x|${ch('levert', 80)}${ch('levert', 78)}${ch('spaart', 78)}`);
  const now = Date.parse('2026-12-04T19:31:00+01:00');
  const c = currentPlan(p, now);
  assert.equal(c.quarters.length, 2);
  assert.equal(c.quarters[0].t, Date.parse('2026-12-04T19:30:00+01:00'));
  assert.equal(c.start, c.quarters[0].t);
  assert.equal(currentPlan(p, Date.parse('2026-12-04T19:20:00+01:00')).quarters.length, 3);
});
