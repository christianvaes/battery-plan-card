import { SAMPLES } from './samples.js';

const HELPER = 'input_text.accu_verwachting';
const PRICE = 'sensor.dynamisch_nordpool';

// A fake hass object for the dev page. variant: ok | no_helper | too_short | waiting | check | no_price | stale |
// no_sun | negative | low_spread | morning. Returns { hass, now }. The dev page fixes Date.now to `now`.
export function makeHass(sample, { variant = 'ok', dark = false, language = 'nl', timeFormat = 'language', numberFormat = 'language' } = {}) {
  const s = SAMPLES[sample];
  let now = Date.parse(s.now) + 3 * 60000;
  const updated = new Date(now - 3 * 60000).toISOString();
  // the battery a little ahead of the plan's first quarter, as it is in practice
  const liveSoc = ((s.helper.codePointAt(s.helper.indexOf('|q=') + 3) - 19968) % 101) + 1;
  const rawToday = s.raw_today;
  let rawTomorrow = s.raw_tomorrow;
  if (variant === 'negative') {
    rawTomorrow = rawTomorrow.map((q, i) => ({ ...q, value: i > 50 && i < 58 ? -0.04 : q.value }));
  }
  // the package's cheap quarters: the quarters in which the plan charges from the grid
  const head = s.helper.slice(0, s.helper.indexOf('|q='));
  const start = Date.parse(head.split('|').find((f) => f.startsWith('s=')).slice(2));
  const laden = new Set([...s.helper.slice(s.helper.indexOf('|q=') + 3)]
    .map((c, i) => [Math.floor((c.codePointAt(0) - 19968) / 101), start + i * 900000]).filter(([st]) => st === 0).map(([, t]) => t));
  const cheapList = (list) => list.map((q) => ({ ...q, goedkoop: laden.has(Date.parse(q.start)) ? 'ja' : 'nee' }));
  const states = {
    'sensor.dynamisch_goedkoopste_periode': { state: 'Nee', attributes: { raw_today: cheapList(rawToday), raw_tomorrow: cheapList(rawTomorrow) } },
    [HELPER]: { entity_id: HELPER, state: s.helper, attributes: { max: 255, friendly_name: 'Accu verwachting' }, last_changed: updated, last_updated: updated },
    [PRICE]: { entity_id: PRICE, state: '0.25', attributes: { raw_today: rawToday, raw_tomorrow: rawTomorrow }, last_updated: updated },
    'sensor.zendure_2400_ac_laadpercentage': { entity_id: 'sensor.zendure_2400_ac_laadpercentage', state: String(liveSoc), attributes: {}, last_updated: updated },
    'sensor.dynamisch_spread_indicatie_nom': { state: variant === 'low_spread' ? '18' : '31' },
    'sensor.dynamisch_spread_indicatie_nom_morgen': { state: '33' },
    'input_number.dynamisch_minimale_spread': { state: '25' },
    'sensor.solcast_pv_forecast_forecast_today': {
      entity_id: 'sensor.solcast_pv_forecast_forecast_today', state: '3', attributes: { detailedForecast: s.solar_today }, last_updated: updated },
    'sensor.solcast_pv_forecast_forecast_tomorrow': {
      entity_id: 'sensor.solcast_pv_forecast_forecast_tomorrow', state: '3', attributes: { detailedForecast: s.solar_tomorrow }, last_updated: updated },
  };
  if (variant === 'no_helper') delete states[HELPER];
  if (variant === 'too_short') states[HELPER].attributes.max = 100;
  if (variant === 'waiting') states[HELPER].state = '';
  if (variant === 'check') {
    states[HELPER].state = '';
    states[HELPER].last_changed = new Date(now - 45 * 60000).toISOString();
  }
  if (variant === 'no_price') delete states[PRICE];
  if (variant === 'stale') now += 50 * 60000;
  if (variant === 'morning') states[PRICE].attributes.raw_tomorrow = [];
  if (variant === 'no_sun') {
    delete states['sensor.solcast_pv_forecast_forecast_today'];
    delete states['sensor.solcast_pv_forecast_forecast_tomorrow'];
  }
  const hass = {
    states,
    language,
    locale: { language, number_format: numberFormat, time_format: timeFormat },
    themes: { darkMode: dark },
    config: { time_zone: 'Europe/Amsterdam' },
  };
  return { hass, now };
}
