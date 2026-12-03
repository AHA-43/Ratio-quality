import { strict as assert } from 'node:assert';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { coverSrcRect, imageSize } from './features/image-size.ts';

const uri = (f: string, t: string) => `data:${t};base64,${readFileSync(new URL(f, import.meta.url)).toString('base64')}`;
test('image size is read from JPEG and PNG headers', () => {
  const jpg = imageSize(uri('../tests/fixture-small.jpg', 'image/jpeg')); assert.ok(jpg && jpg.w > 10 && jpg.h > 10, JSON.stringify(jpg));
  const png = imageSize(uri('../public/icon-192.png', 'image/png')); assert.deepEqual(png, { w: 192, h: 192 });
  assert.equal(imageSize('data:text/plain;base64,aGVsbG8='), null); assert.equal(imageSize('nope'), null);
});
test('cover crop keeps the frame ratio without stretching', () => {
  // wide photo into a square frame: crop the sides equally
  assert.deepEqual(coverSrcRect(2000, 1000, 100, 100), { l: 25000, r: 25000, t: 0, b: 0 });
  // portrait photo into a wide frame: crop top and bottom
  assert.deepEqual(coverSrcRect(1000, 2000, 200, 100), { l: 0, r: 0, t: 37500, b: 37500 });
  // already the same ratio: nothing is cropped
  assert.deepEqual(coverSrcRect(400, 300, 4, 3), { l: 0, r: 0, t: 0, b: 0 });
});
