import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STANDS, parsePlan, planHeader, currentPlan } from '../src/plan.js';

const ch = (stand, soc) => String.fromCodePoint(19968 + STANDS.indexOf(stand) * 101 + soc);
const helper = (start, q, extra = '|z=0.8|m=100') => `2|s=${start}|p=sensor.dynamisch_nordpool${extra}|q=${q}`;

test('stands are in the order the automation writes them', () => {
  assert.deepEqual(STANDS, ['laden', 'levert', 'spaart', 'zon', 'zon_net', 'apparaat', 'leeg']);
});

test('decodes one character per quarter into stand and charge', () => {
  const p = parsePlan(helper('2026-12-04T19:15:00+01:00', '一佨偝'));
  assert.equal(p.priceEntity, 'sensor.dynamisch_nordpool');
  assert.equal(p.solarFactor, 0.8);
  assert.equal(p.socMax, 100);
  assert.equal(p.start, Date.parse('2026-12-04T19:15:00+01:00'));
  assert.deepEqual(p.quarters.map((q) => [q.stand, q.soc]), [['laden', 0], ['zon', 57], ['apparaat', 100]]);
});

test('decodes the last stand, leeg at 0', () => {
  const p = parsePlan(helper('2026-12-04T19:15:00+01:00', String.fromCodePoint(19968 + 606)));
  assert.deepEqual(p.quarters.map((q) => [q.stand, q.soc]), [['leeg', 0]]);
});

test('rejects another version, an empty state and a broken format', () => {
  assert.equal(parsePlan('1|2026-12-04T19:15:00+01:00|sensor.x|一'), null, 'format 1');
  assert.equal(parsePlan('3|s=2026-12-04T19:15:00+01:00|p=sensor.x|q=一'), null);
  assert.equal(parsePlan(''), null);
  assert.equal(parsePlan('2|x'), null);
  assert.equal(parsePlan('2|s=not a date|p=sensor.x|q=一'), null);
  assert.equal(parsePlan('2|s=2026-12-04T19:15:00+01:00|q=一'), null, 'no price sensor');
  assert.equal(parsePlan(helper('2026-12-04T19:15:00+01:00', '')), null);
  assert.equal(parsePlan(helper('2026-12-04T19:15:00+01:00', 'abc')), null);
  assert.equal(parsePlan(undefined), null);
});

test('fields it does not know are skipped, a missing or odd z and m get their default', () => {
  const p = parsePlan(helper('2026-12-04T19:15:00+01:00', '一', '|x=later'));
  assert.equal(p.quarters.length, 1);
  assert.equal(p.solarFactor, 1);
  assert.equal(p.socMax, 100);
  const odd = parsePlan(helper('2026-12-04T19:15:00+01:00', '一', '|z=abc|m=0'));
  assert.deepEqual([odd.solarFactor, odd.socMax], [1, 100]);
  assert.equal(parsePlan(helper('2026-12-04T19:15:00+01:00', '一', '|z=0.8|m=90')).socMax, 90);
});

test('the header without the quarters', () => {
  assert.deepEqual(planHeader(helper('2026-12-04T19:15:00+01:00', '一')),
    { s: '2026-12-04T19:15:00+01:00', p: 'sensor.dynamisch_nordpool', z: '0.8', m: '100' });
  assert.equal(planHeader('1|x|sensor.x|一'), null);
});

test('quarters run on epoch time across the end of summer time', () => {
  const p = parsePlan(helper('2026-10-25T01:45:00+02:00', ch('spaart', 50).repeat(8)));
  assert.equal(p.quarters.length, 8);
  assert.equal(p.quarters[5].t, Date.parse('2026-10-25T02:00:00+01:00'));
  p.quarters.forEach((q, i) => assert.equal(q.t, p.start + i * 900000));
});

test('currentPlan drops quarters that are over, so the first one is now', () => {
  const p = parsePlan(helper('2026-12-04T19:15:00+01:00', `${ch('levert', 80)}${ch('levert', 78)}${ch('spaart', 78)}`));
  const now = Date.parse('2026-12-04T19:31:00+01:00');
  const c = currentPlan(p, now);
  assert.equal(c.quarters.length, 2);
  assert.equal(c.quarters[0].t, Date.parse('2026-12-04T19:30:00+01:00'));
  assert.equal(c.start, c.quarters[0].t);
  assert.equal(currentPlan(p, Date.parse('2026-12-04T19:20:00+01:00')).quarters.length, 3);
});
