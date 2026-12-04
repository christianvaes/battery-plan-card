import { hhmm, local } from './tz.js';

const QUARTER = 900000;
const GAP = 6; // quarters: an hour label closer than 1.5 hours to now, midnight or the end is dropped

// Labels under the price chart: 'now' at 0, 'tomorrow' at midnight, whole hours every 3 hours
// (every 6 when narrow), and at the end '24:00' (or the end time when the series is cut).
export function axisLabels(t, tz, narrow) {
  if (!t.length) return [];
  const step = narrow ? 6 : 3;
  const end = t[t.length - 1] + QUARTER;
  const fixed = [{ i: 0, text: 'now' }];
  const hours = [];
  for (let i = 1; i < t.length; i++) {
    const l = local(t[i], tz);
    if (l.minute !== 0) continue;
    if (l.hour === 0 && !fixed.some((x) => x.text === 'tomorrow')) fixed.push({ i, text: 'tomorrow' });
    else if (l.hour !== 0 && l.hour % step === 0) hours.push({ i, text: hhmm(t[i], tz) });
  }
  const last = { i: t.length, text: local(end, tz).hour === 0 && local(end, tz).minute === 0 ? '24:00' : hhmm(end, tz) };
  fixed.push(last);
  const kept = hours.filter((h) => fixed.every((f) => Math.abs(f.i - h.i) >= GAP));
  return [...fixed, ...kept].sort((a, b) => a.i - b.i);
}
