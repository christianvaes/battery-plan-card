import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickMessage, isStale } from '../src/messages.js';

const NOW = Date.parse('2026-12-04T19:20:00+01:00');
const PLAN = '2|s=2026-12-04T19:15:00+01:00|p=sensor.dynamisch_nordpool|z=0.8|m=100|q=一佨';
const helper = (state, max = 255, changedMinAgo = 5) => ({
  entity_id: 'input_text.accu_verwachting', state, attributes: { max },
  last_changed: new Date(NOW - changedMinAgo * 60000).toISOString(),
});
const hass = (states) => ({ states });
const price = { 'sensor.dynamisch_nordpool': { state: '0.25', attributes: { raw_today: [] } } };

test('no helper', () => {
  assert.equal(pickMessage(hass({ ...price }), {}, NOW), 'msg_no_helper');
});

test('helper too short', () => {
  assert.equal(pickMessage(hass({ 'input_text.accu_verwachting': helper(PLAN, 100), ...price }), {}, NOW), 'msg_too_short');
});

test('empty or unknown helper: wait, and after 30 minutes check', () => {
  assert.equal(pickMessage(hass({ 'input_text.accu_verwachting': helper(''), ...price }), {}, NOW), 'msg_waiting');
  assert.equal(pickMessage(hass({ 'input_text.accu_verwachting': helper('unknown'), ...price }), {}, NOW), 'msg_waiting');
  assert.equal(pickMessage(hass({ 'input_text.accu_verwachting': helper('', 255, 31) }), {}, NOW), 'msg_check');
});

test('a plan in another format version asks to update the card and the automation', () => {
  const old = '1|2026-12-04T19:15:00+01:00|sensor.dynamisch_nordpool|一佨';
  assert.equal(pickMessage(hass({ 'input_text.accu_verwachting': helper(old), ...price }), {}, NOW), 'msg_old_format');
  assert.equal(pickMessage(hass({ 'input_text.accu_verwachting': helper('hallo'), ...price }), {}, NOW), 'msg_waiting');
});

test('price sensor from the helper is missing', () => {
  assert.equal(pickMessage(hass({ 'input_text.accu_verwachting': helper(PLAN) }), {}, NOW), 'msg_no_price');
});

test('all good', () => {
  assert.equal(pickMessage(hass({ 'input_text.accu_verwachting': helper(PLAN), ...price }), {}, NOW), null);
});

test('the helper from the config is used', () => {
  const states = { 'input_text.eigen': { ...helper(PLAN, 100), entity_id: 'input_text.eigen' }, 'input_text.accu_verwachting': helper(PLAN), ...price };
  assert.equal(pickMessage(hass(states), { helper: 'input_text.eigen' }, NOW), 'msg_too_short');
});

test('stale after 30 minutes', () => {
  const start = Date.parse('2026-12-04T19:15:00+01:00');
  assert.equal(isStale({ start }, start + 31 * 60000), true);
  assert.equal(isStale({ start }, start + 20 * 60000), false);
  // the card redraws on quarter boundaries only, so exactly 30 minutes must already count
  assert.equal(isStale({ start }, start + 30 * 60000), true);
});
