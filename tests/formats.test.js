import test from 'node:test';
import assert from 'node:assert';
import { inspect, strip, chunk, join } from '../js/formats.js';
const sig = new Uint8Array([137,80,78,71,13,10,26,10]);
const ihdr = (w, h) => chunk('IHDR', new Uint8Array([0,0,w>>8,w&255,0,0,h>>8,h&255,8,6,0,0,0]), true);
const png = (...extra) => join([sig, ihdr(2, 2), ...extra, chunk('IEND', new Uint8Array(), true)]);
test('unsupported and misleading files are judged by content', () => assert.throws(() => inspect(new TextEncoder().encode('GIF89a fake.jpg')), /Unsupported/));
test('corrupt JPEG is rejected', () => assert.throws(() => strip(new Uint8Array([255,216,255,225,9,9])), /truncated/));
test('oversized image is rejected', () => assert.throws(() => inspect(join([sig, ihdr(11000, 11000), chunk('IEND', new Uint8Array(), true)])), /megapixel/));
test('animated PNG is rejected', () => assert.throws(() => inspect(png(chunk('acTL', new Uint8Array(8), true))), /Animated/));
test('text is removed and trailing data dropped', () => {
  const dirty = join([png(chunk('tEXt', new TextEncoder().encode('Comment\0x'), true)), new Uint8Array(5)]);
  assert.deepStrictEqual(strip(dirty), png());
});
