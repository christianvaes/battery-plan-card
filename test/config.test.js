import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configForm, checkConfig } from '../src/config.js';

const names = (schema) => schema.flatMap((s) => (s.schema ? names(s.schema) : [s.name]));

test('the visual editor offers every option, with a label in both languages', () => {
  for (const lang of ['en', 'nl']) {
    const form = configForm(lang);
    const all = names(form.schema);
    assert.deepEqual(all.sort(), ['battery_soc', 'helper', 'hours', 'solar_today', 'solar_tomorrow', 'title']);
    for (const n of all) assert.ok(form.computeLabel({ name: n }), `${lang}.${n}`);
  }
});

test('the editor picks entities of the right kind', () => {
  const flat = (schema) => schema.flatMap((s) => (s.schema ? flat(s.schema) : [s]));
  const by = Object.fromEntries(flat(configForm('en').schema).map((s) => [s.name, s.selector]));
  assert.deepEqual(by.helper, { entity: { domain: 'input_text' } });
  assert.deepEqual(by.battery_soc, { entity: { domain: 'sensor' } });
  assert.equal(by.hours.number.min, 1);
});

test('a wrong hours value is refused', () => {
  assert.throws(() => checkConfig({ hours: 0 }));
  assert.throws(() => checkConfig({ hours: 'x' }));
  assert.doesNotThrow(() => checkConfig({}));
  // `hours:` without a value in YAML, or a cleared field in the editor
  assert.doesNotThrow(() => checkConfig({ hours: null }));
  assert.doesNotThrow(() => checkConfig({ hours: '' }));
  assert.doesNotThrow(() => checkConfig({ hours: 12 }));
});
