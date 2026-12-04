// The plan the automation writes into the text helper, format version 1:
//   1|<start, iso with time zone>|<price sensor>|<one character per quarter>
// Character = U+4E00 + stand * 101 + charge (0-100). The order of STANDS must match the automation.
export const STANDS = ['laden', 'levert', 'spaart', 'zon', 'zon_net', 'apparaat', 'leeg'];

const BASE = 19968;
const QUARTER = 900000;

export function parsePlan(state) {
  if (typeof state !== 'string') return null;
  const parts = state.split('|');
  if (parts.length < 4 || parts[0] !== '1') return null;
  const [, iso, priceEntity] = parts;
  const chars = Array.from(parts.slice(3).join('|'));
  const start = Date.parse(iso);
  if (!Number.isFinite(start) || !priceEntity || chars.length === 0) return null;
  const quarters = [];
  for (const [i, c] of chars.entries()) {
    const code = c.codePointAt(0) - BASE;
    const stand = Math.floor(code / 101);
    if (code < 0 || stand >= STANDS.length) return null;
    quarters.push({ t: start + i * QUARTER, stand: STANDS[stand], soc: code % 101 });
  }
  return { start, priceEntity, quarters };
}

// The plan from the quarter we are in now: quarters that are over are dropped.
export function currentPlan(plan, now) {
  const quarters = plan.quarters.filter((q) => q.t + QUARTER > now);
  return { ...plan, start: quarters.length ? quarters[0].t : plan.start, quarters };
}
