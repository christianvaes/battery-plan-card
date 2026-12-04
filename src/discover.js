import { parsePlan } from './plan.js';
import { local } from './tz.js';

export const DEFAULT_HELPER = 'input_text.accu_verwachting';

// The text helper: the one from the card config, then the default name, then any input_text with a plan.
export function findHelper(states, override) {
  if (override && states[override]) return override;
  if (states[DEFAULT_HELPER]) return DEFAULT_HELPER;
  const found = Object.keys(states).find((id) => id.startsWith('input_text.') && parsePlan(states[id].state));
  return found || null;
}

// The Solcast sensors with a detailed forecast. The date of the first period says whether it is today or tomorrow.
export function findSolar(states, tz, now, overrides = {}) {
  const today = local(now, tz).date;
  const tomorrow = local(now + 86400000, tz).date;
  const out = { today: null, tomorrow: null };
  for (const [id, s] of Object.entries(states)) {
    const first = s.attributes?.detailedForecast?.[0]?.period_start;
    if (!first) continue;
    const date = local(Date.parse(first), tz).date;
    if (date === today && !out.today) out.today = id;
    else if (date === tomorrow && !out.tomorrow) out.tomorrow = id;
  }
  if (overrides.today) out.today = overrides.today;
  if (overrides.tomorrow) out.tomorrow = overrides.tomorrow;
  return out;
}
