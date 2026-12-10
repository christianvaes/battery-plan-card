// What is coming, read from the series of the plan. All times are epoch ms.
const QUARTER = 900000;
const GAP = 4; // laden quarters at most an hour apart belong to the same charge window

// The windows in which it charges from the grid, at most three: laden quarters at most an hour
// apart belong to the same window. soc is the expected charge at the end of the window.
export function chargeWindows(s) {
  const windows = [];
  let last = -Infinity;
  s.stand.forEach((stand, i) => {
    if (stand !== 'laden') return;
    if (i - last <= GAP) Object.assign(windows[windows.length - 1], { end: s.t[i] + QUARTER, soc: s.soc[i] });
    else windows.push({ start: s.t[i], end: s.t[i] + QUARTER, soc: s.soc[i] });
    last = i;
  });
  return windows.slice(0, 3);
}

// The tops of the charge line: per charge moment (laden and zon quarters at most an hour apart) the first
// quarter with its highest charge, when that is at least MIN_RISE points above the charge just before it.
// stand: what brought it there, laden or zon. i: the index of that quarter.
const MIN_RISE = 5;
export function chargeTops(s) {
  const tops = [];
  let start = -1;
  let last = -Infinity;
  const close = (end) => {
    if (start < 0) return;
    let top = start;
    for (let j = start; j <= end; j++) if (s.soc[j] > s.soc[top]) top = j;
    const before = start > 0 ? s.soc[start - 1] : s.soc[0];
    if (s.soc[top] - before >= MIN_RISE) tops.push({ i: top, soc: s.soc[top], stand: s.stand[top] });
  };
  s.stand.forEach((stand, i) => {
    if (stand !== 'laden' && stand !== 'zon') return;
    if (i - last > GAP) {
      close(last);
      start = i;
    }
    last = i;
  });
  close(last);
  return tops;
}

// When the battery is expected to be full: the end of the first quarter that ends at the maximum charge
// the automation uses (m in the helper). Nothing when it is already full now (the first value is the live charge).
export function fullAt(s, max = 100) {
  if (s.soc[0] >= max) return null;
  const i = s.soc.findIndex((v) => v >= max);
  return i < 0 ? null : s.t[i] + QUARTER;
}

// When the battery is expected to be empty: the start of the first leeg quarter. When it is empty now,
// the next time it runs empty after it has had charge again (the info line already says it is empty now).
export function emptyAt(s) {
  let from = 0;
  if (s.stand[0] === 'leeg') {
    from = s.stand.findIndex((st) => st !== 'leeg');
    if (from < 0) return null;
  }
  const i = s.stand.indexOf('leeg', from);
  return i < 0 ? null : s.t[i];
}

// For a spaart quarter: the next block it supplies the house in, if that block has a higher price.
// An approximation: the automation knows the exact quarter it covers, the card only sees the plan.
export function saveFor(s, i) {
  if (s.stand[i] !== 'spaart') return null;
  const from = s.stand.indexOf('levert', i + 1);
  if (from < 0) return null;
  let to = from;
  while (to + 1 < s.stand.length && s.stand[to + 1] === 'levert') to++;
  const prices = s.price.slice(from, to + 1).filter((p) => p !== null);
  const price = prices.length ? Math.max(...prices) : null;
  if (price === null || s.price[i] === null || price <= s.price[i]) return null;
  return { start: s.t[from], end: s.t[to] + QUARTER, price };
}

// For a zon_net quarter: the next block that same day in which it charges on sun. Solar goes to the
// grid now because it fills the battery later that day in cheaper sunny quarters.
// days: the local date of every quarter.
export function sunLater(s, i, days) {
  if (s.stand[i] !== 'zon_net') return null;
  const from = s.stand.indexOf('zon', i + 1);
  if (from < 0 || days[from] !== days[i]) return null;
  let to = from;
  while (to + 1 < s.stand.length && s.stand[to + 1] === 'zon') to++;
  return { start: s.t[from], end: s.t[to] + QUARTER };
}

const SPREAD = { today: 'sensor.dynamisch_spread_indicatie_nom', tomorrow: 'sensor.dynamisch_spread_indicatie_nom_morgen' };
export const CHEAP = 'sensor.dynamisch_goedkoopste_periode';
const CHEAP_ATTR = { today: 'raw_today', tomorrow: 'raw_tomorrow' };
const MIN_SPREAD = 'input_number.dynamisch_minimale_spread';

// Days on which the package will not charge from the grid because the spread is below the minimum, while it
// has cheap quarters still to come that day. Without such quarters it would not charge anyway, so no note.
export function spreadNotes(states, now) {
  const min = Number.parseFloat(states[MIN_SPREAD]?.state);
  if (!Number.isFinite(min)) return [];
  const notes = [];
  for (const day of ['today', 'tomorrow']) {
    const spread = Number.parseFloat(states[SPREAD[day]]?.state);
    const cheap = (states[CHEAP]?.attributes?.[CHEAP_ATTR[day]] || [])
      .some((q) => q?.goedkoop === 'ja' && Date.parse(q.end) > now);
    if (cheap && Number.isFinite(spread) && spread < min) notes.push({ day, spread, min });
  }
  return notes;
}
