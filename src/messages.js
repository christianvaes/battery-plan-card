import { findHelper } from './discover.js';
import { parsePlan } from './plan.js';

export const WAIT = 30 * 60000;

// Which message replaces the charts, or null when the plan can be drawn.
export function pickMessage(hass, config, now) {
  const helper = findHelper(hass.states, config?.helper);
  if (!helper) return 'msg_no_helper';
  const s = hass.states[helper];
  if (Number(s.attributes?.max ?? 0) < 255) return 'msg_too_short';
  const plan = parsePlan(s.state);
  if (!plan && /^\d+\|/.test(s.state) && !s.state.startsWith('2|')) return 'msg_old_format'; // another format version
  if (!plan) return now - Date.parse(s.last_changed) > WAIT ? 'msg_check' : 'msg_waiting';
  if (!hass.states[plan.priceEntity]) return 'msg_no_price';
  return null;
}

// The automation writes every quarter. A plan 30 minutes old or more is outdated.
export function isStale(plan, now) {
  return now - plan.start >= WAIT;
}
