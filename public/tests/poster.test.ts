import test from 'node:test';
import assert from 'node:assert/strict';
import { isBrokenImage, isFailed } from '../src/domain/poster.ts';

test('image that failed before hydration is detected as broken', () => {
  assert.equal(isBrokenImage({ complete: true, naturalWidth: 0 }), true);
});

test('loading or loaded images are not treated as broken', () => {
  assert.equal(isBrokenImage({ complete: false, naturalWidth: 0 }), false);
  assert.equal(isBrokenImage({ complete: true, naturalWidth: 720 }), false);
  assert.equal(isBrokenImage(null), false);
  assert.equal(isBrokenImage(undefined), false);
});

test('failure is bound to the source: a changed source is not failed', () => {
  assert.equal(isFailed('/static/uploads/a.jpg', '/static/uploads/a.jpg'), true);
  assert.equal(isFailed('/static/uploads/a.jpg', '/static/uploads/b.jpg'), false);
  assert.equal(isFailed(null, '/static/uploads/b.jpg'), false);
  assert.equal(isFailed('/static/uploads/a.jpg', null), false);
});
