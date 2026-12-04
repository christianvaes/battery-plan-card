import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePlan } from '../src/plan.js';
import { SAMPLES } from '../dev/samples.js';

// dev/samples.js holds helper texts written by the automation itself (rendered from its test fixtures).
for (const [name, s] of Object.entries(SAMPLES)) {
  test(`the automation output '${name}' fits the helper and parses`, () => {
    assert.ok([...s.helper].length <= 255);
    const plan = parsePlan(s.helper);
    assert.ok(plan, 'parses');
    assert.equal(plan.priceEntity, 'sensor.dynamisch_nordpool');
    const ahead = [...s.raw_today, ...s.raw_tomorrow].filter((q) => Date.parse(q.end) > Date.parse(s.now));
    assert.equal(plan.quarters.length, ahead.length, 'one quarter per price still to come');
    assert.deepEqual(plan.quarters.map((q) => q.t), ahead.map((q) => Date.parse(q.start)));
  });
}
