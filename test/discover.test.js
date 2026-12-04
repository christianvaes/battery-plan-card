import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_HELPER, findHelper, findSolar } from '../src/discover.js';

const PLAN = '2|s=2026-12-04T19:15:00+01:00|p=sensor.dynamisch_nordpool|z=0.8|m=100|q=一佨';
const st = (entity_id, state, attributes = {}) => ({ [entity_id]: { entity_id, state, attributes } });

test('the default helper is input_text.accu_verwachting', () => {
  assert.equal(DEFAULT_HELPER, 'input_text.accu_verwachting');
});

test('an override that exists wins', () => {
  const states = { ...st('input_text.eigen', PLAN), ...st(DEFAULT_HELPER, PLAN) };
  assert.equal(findHelper(states, 'input_text.eigen'), 'input_text.eigen');
});

test('an override that does not exist falls back to the default helper', () => {
  const states = { ...st(DEFAULT_HELPER, '') };
  assert.equal(findHelper(states, 'input_text.bestaat_niet'), DEFAULT_HELPER);
});

test('the default helper counts even without a plan yet', () => {
  assert.equal(findHelper({ ...st('input_text.ander', PLAN), ...st(DEFAULT_HELPER, '') }), DEFAULT_HELPER);
});

test('without the default helper, another input_text with a valid plan is found', () => {
  const states = { ...st('input_text.iets', 'hallo'), ...st('input_text.plan', PLAN), ...st('sensor.x', PLAN) };
  assert.equal(findHelper(states), 'input_text.plan');
});

test('no helper at all gives null', () => {
  assert.equal(findHelper({ ...st('input_text.iets', 'hallo') }), null);
});

const forecast = (day) => ({
  detailedForecast: [{ period_start: `${day}T00:00:00+01:00`, pv_estimate: 0, pv_estimate10: 0, pv_estimate90: 0 }],
});
const NOW = Date.parse('2026-12-04T19:15:00+01:00');

test('Solcast with English names is assigned to today and tomorrow', () => {
  const states = {
    ...st('sensor.solcast_pv_forecast_forecast_tomorrow', '3', forecast('2026-12-05')),
    ...st('sensor.solcast_pv_forecast_forecast_today', '2', forecast('2026-12-04')),
    ...st('sensor.solcast_pv_forecast_forecast_remaining_today', '0'),
  };
  assert.deepEqual(findSolar(states, 'Europe/Amsterdam', NOW), {
    today: 'sensor.solcast_pv_forecast_forecast_today',
    tomorrow: 'sensor.solcast_pv_forecast_forecast_tomorrow',
  });
});

test('Solcast with Dutch names is assigned too', () => {
  const states = {
    ...st('sensor.solcast_pv_forecast_voorspelling_vandaag', '2', forecast('2026-12-04')),
    ...st('sensor.solcast_pv_forecast_voorspelling_morgen', '3', forecast('2026-12-05')),
  };
  assert.deepEqual(findSolar(states, 'Europe/Amsterdam', NOW), {
    today: 'sensor.solcast_pv_forecast_voorspelling_vandaag',
    tomorrow: 'sensor.solcast_pv_forecast_voorspelling_morgen',
  });
});

test('the day follows the HA time zone, not the browser', () => {
  const tz = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    // 00:30 in Amsterdam is still the previous day in New York
    const now = Date.parse('2026-12-05T00:30:00+01:00');
    const states = {
      ...st('sensor.solcast_pv_forecast_voorspelling_vandaag', '2', forecast('2026-12-05')),
      ...st('sensor.solcast_pv_forecast_voorspelling_morgen', '3', forecast('2026-12-06')),
    };
    assert.deepEqual(findSolar(states, 'Europe/Amsterdam', now), {
      today: 'sensor.solcast_pv_forecast_voorspelling_vandaag',
      tomorrow: 'sensor.solcast_pv_forecast_voorspelling_morgen',
    });
  } finally {
    if (tz === undefined) delete process.env.TZ;
    else process.env.TZ = tz;
  }
});

test('overrides for the sun sensors win', () => {
  const states = {
    ...st('sensor.solcast_pv_forecast_forecast_today', '2', forecast('2026-12-04')),
    ...st('sensor.andere', '2', forecast('2026-12-04')),
  };
  assert.equal(findSolar(states, 'Europe/Amsterdam', NOW, { today: 'sensor.andere' }).today, 'sensor.andere');
});

test('without Solcast both are null', () => {
  assert.deepEqual(findSolar({ ...st('sensor.x', '1') }, 'Europe/Amsterdam', NOW), { today: null, tomorrow: null });
});
