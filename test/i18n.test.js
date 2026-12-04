import { test } from 'node:test';
import assert from 'node:assert/strict';
import { t, KEYS, TEXT } from '../src/i18n.js';
import { STANDS } from '../src/plan.js';

test('Dutch and English titles', () => {
  assert.equal(t('nl', 'title'), 'Batterijplan');
  assert.equal(t('en', 'title'), 'Battery plan');
});

test('an unknown or regional language falls back sensibly', () => {
  assert.equal(t('de', 'title'), 'Battery plan');
  assert.equal(t('nl-BE', 'title'), 'Batterijplan');
  assert.equal(t(undefined, 'title'), 'Battery plan');
});

test('variables are filled in', () => {
  assert.equal(t('nl', 'msg_too_short', { entity: 'input_text.x' }), 'Zet de maximale lengte van input_text.x op 255');
  assert.equal(t('nl', 'until', { time: '21:00' }), 'tot 21:00');
});

test('both languages have every key, including every stand', () => {
  for (const key of [...KEYS, ...STANDS]) {
    for (const lang of ['en', 'nl']) assert.ok(typeof TEXT[lang][key] === 'string' && TEXT[lang][key], `${lang}.${key}`);
  }
});

test('the Dutch messages are the ones from the design', () => {
  assert.equal(t('nl', 'msg_no_helper', { entity: 'input_text.accu_verwachting' }),
    'Maak de tekst-helper Accu verwachting aan (input_text.accu_verwachting)');
  assert.equal(t('nl', 'msg_waiting', { entity: 'input_text.accu_verwachting' }),
    'Wacht op de automation, hooguit 15 minuten. Werkt alleen met prijzen per kwartier.');
  assert.equal(t('nl', 'msg_no_price', { entity: 'sensor.np' }), 'Prijssensor sensor.np niet gevonden');
});
