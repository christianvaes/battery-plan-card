// A selection made with a finger (or pen) stays until a tap on the info line or 8 seconds.
// With a mouse the selection follows the pointer and returns to now when it leaves the chart.
export function isTouch(native) {
  if (!native) return false;
  if (String(native.type).startsWith('touch')) return true;
  return native.pointerType === 'touch' || native.pointerType === 'pen';
}
