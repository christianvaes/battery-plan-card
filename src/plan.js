// The plan the automation writes into the text helper, format version 2:
//   2|s=<start, iso with time zone>|p=<price sensor>|z=<solar factor>|m=<max charge>|q=<one character per quarter>
// Named fields, so the automation can add one later without a new version: the card skips fields it does not
// know, and a missing z or m gets its default. q is always last. Only a new meaning of the characters needs version 3.
// Character = U+4E00 + stand * 101 + charge (0-100). The order of STANDS must match the automation.
export const STANDS = ['laden', 'levert', 'spaart', 'zon', 'zon_net', 'apparaat', 'leeg'];

const BASE = 19968;
const QUARTER = 900000;

// The fields before q, cheap enough for every hass update: { s, p, z, m }.
export function planHeader(state) {
  if (typeof state !== 'string' || !state.startsWith('2|')) return null;
  const fields = {};
  for (const part of state.split('|').slice(1)) {
    const eq = part.indexOf('=');
    if (eq < 1) continue;
    const key = part.slice(0, eq);
    if (key === 'q') break;
    fields[key] = part.slice(eq + 1);
  }
  return fields;
}

const number = (v, fallback, min, max) => {
  const n = Number.parseFloat(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
};

export function parsePlan(state) {
  const head = planHeader(state);
  const at = state?.indexOf?.('|q=') ?? -1;
  if (!head || at < 0) return null;
  const chars = Array.from(state.slice(at + 3));
  const start = Date.parse(head.s);
  if (!Number.isFinite(start) || !head.p || chars.length === 0) return null;
  const quarters = [];
  for (const [i, c] of chars.entries()) {
    const code = c.codePointAt(0) - BASE;
    const stand = Math.floor(code / 101);
    if (code < 0 || stand >= STANDS.length) return null;
    quarters.push({ t: start + i * QUARTER, stand: STANDS[stand], soc: code % 101 });
  }
  return { start, priceEntity: head.p, solarFactor: number(head.z, 1, 0.01, 1), socMax: number(head.m, 100, 1, 100), quarters };
}

// The plan from the quarter we are in now: quarters that are over are dropped.
export function currentPlan(plan, now) {
  const quarters = plan.quarters.filter((q) => q.t + QUARTER > now);
  return { ...plan, start: quarters.length ? quarters[0].t : plan.start, quarters };
}
