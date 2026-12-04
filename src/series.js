import { local } from './tz.js';

const QUARTER = 900000;
const HALF_HOUR = 1800000;

function byStart(list, key) {
  const map = new Map();
  for (const item of list || []) {
    const t = Date.parse(item?.[key]);
    if (Number.isFinite(t)) map.set(t, item);
  }
  return map;
}

// Everything the three charts need, one value per quarter. solar is what the plan counts on (the Solcast estimate
// times the solar factor from the helper), solcast the estimate itself. The band stays the range Solcast gives.
export function buildSeries(plan, priceAttrs, solarToday, solarTomorrow, hours, tz) {
  const quarters = hours ? plan.quarters.slice(0, Math.max(1, Math.round(hours * 4))) : plan.quarters;
  const prices = byStart([...(priceAttrs?.raw_today || []), ...(priceAttrs?.raw_tomorrow || [])], 'start');
  const sun = byStart([...(solarToday || []), ...(solarTomorrow || [])], 'period_start');
  const s = { t: [], price: [], stand: [], soc: [], solar: [], solcast: [], solarLo: [], solarHi: [], chargeLimit: [] };
  const factor = plan.solarFactor ?? 1;
  const days = [];
  const limitPerDay = new Map();
  for (const q of quarters) {
    const p = prices.get(q.t);
    const price = typeof p?.value === 'number' ? p.value : null;
    const z = sun.get(Math.floor(q.t / HALF_HOUR) * HALF_HOUR);
    const day = local(q.t, tz).date;
    s.t.push(q.t);
    s.price.push(price);
    s.stand.push(q.stand);
    s.soc.push(q.soc);
    s.solcast.push(z?.pv_estimate ?? 0);
    s.solar.push((z?.pv_estimate ?? 0) * factor);
    s.solarLo.push(z?.pv_estimate10 ?? z?.pv_estimate ?? 0);
    s.solarHi.push(z?.pv_estimate90 ?? z?.pv_estimate ?? 0);
    days.push(day);
    if (q.stand === 'laden' && price !== null) limitPerDay.set(day, Math.max(limitPerDay.get(day) ?? -Infinity, price));
  }
  s.chargeLimit = days.map((d) => limitPerDay.get(d) ?? null);
  return s;
}

// The end of the run of quarters with the same stand as quarter i (epoch ms).
export function blockEnd(series, i) {
  let j = i;
  while (j + 1 < series.stand.length && series.stand[j + 1] === series.stand[i]) j++;
  return series.t[j] + QUARTER;
}

// The charge of now from the battery sensor, so "now" is really now. The rest stays the expectation of the plan.
// An unknown or impossible value leaves the plan as it is.
export function withLiveSoc(series, state) {
  const v = Number.parseFloat(state);
  if (!Number.isFinite(v) || v < 0 || v > 100) return series;
  return { ...series, soc: [Math.round(v), ...series.soc.slice(1)] };
}
