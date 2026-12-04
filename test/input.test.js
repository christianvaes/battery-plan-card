import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isTouch } from '../src/input.js';

test('a finger counts as touch, a mouse does not', () => {
  assert.equal(isTouch({ type: 'touchstart' }), true);
  assert.equal(isTouch({ type: 'touchmove' }), true);
  assert.equal(isTouch({ type: 'click', pointerType: 'touch' }), true);
  assert.equal(isTouch({ type: 'click', pointerType: 'pen' }), true);
  assert.equal(isTouch({ type: 'click', pointerType: 'mouse' }), false);
  assert.equal(isTouch({ type: 'mousemove' }), false);
  assert.equal(isTouch(undefined), false);
});
