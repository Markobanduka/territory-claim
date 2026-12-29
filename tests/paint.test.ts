import assert from 'node:assert/strict';
import { test } from 'node:test';

import { packPaths, paintStroke, pointsFor, toFeature, unpackPaths, type Square } from '@/features/walk/paint';
import { at, paint, total, walk } from './helpers';

const near = (actual: number, expected: number, slack: number) =>
  assert.ok(Math.abs(actual - expected) <= slack, `${actual.toFixed(1)} is not within ${slack} of ${expected}`);

test('a 1 km street is a 20 m wide strip', () => {
  const map = new Map<string, Square>();
  const { changed, addedM2 } = paintStroke({ from: at(0, 0), to: at(1000, 0), metres: 1000 }, () => null);
  changed.forEach((s) => map.set(s.key, s));
  near(addedM2, 1000 * 20 + Math.PI * 100, 30);
  assert.ok(changed.length >= 3, 'crosses several squares');
});

test('walking the same street again earns nothing', () => {
  const map = new Map<string, Square>();
  const street = walk([0, 0], [{ to: [800, 0], speed: 1.4 }]);
  const first = paint(map, street).added;
  const again = paint(map, walk([800, 0], [{ to: [0, 0], speed: 1.4 }])).added;
  assert.ok(first > 15_000);
  near(again, 0, 60); // under one point: the walker really does stop a few metres past the last stroke
  near(paint(map, street).added, 0, 0.5);
});

test('the other side of a wide street adds only the uncovered part', () => {
  const map = new Map<string, Square>();
  paint(map, walk([0, 0], [{ to: [800, 0], speed: 1.4 }]));
  near(paint(map, walk([0, 12], [{ to: [800, 12], speed: 1.4 }])).added, 800 * 12, 250);
});

test('order and duplicates do not change the map', () => {
  const a = walk([0, 0], [{ to: [600, 250], speed: 1.4 }]);
  const b = walk([0, 250], [{ to: [600, 0], speed: 1.4 }]);
  const one = new Map<string, Square>();
  const two = new Map<string, Square>();
  [a, b].forEach((w) => paint(one, w));
  [b, a, b].forEach((w) => paint(two, w));
  near(total(one), total(two), total(one) * 0.0005); // outlines are tidied to 2 cm
});

test('what was added always equals the change in the total', () => {
  const map = new Map<string, Square>();
  let sum = 0;
  for (let i = 0; i < 6; i++) sum += paint(map, walk([i * 40, 0], [{ to: [300 - i * 30, 400], speed: 1.5 }], { noise: 3, seed: i + 1 })).added;
  near(sum, total(map), 0.5);
  assert.equal(pointsFor(1999), 19);
});

test('walking round a block leaves an unpainted hole in the drawing', () => {
  const map = new Map<string, Square>();
  paint(map, walk([40, 40], [{ to: [160, 40], speed: 1.4 }, { to: [160, 160], speed: 1.4 }, { to: [40, 160], speed: 1.4 }, { to: [40, 40], speed: 1.4 }]));
  const rings = [...map.values()].flatMap((s) => toFeature(s).geometry.coordinates);
  const wholeBlock = [...map.values()].length === 1;
  if (wholeBlock) assert.ok(rings.some((polygon) => polygon.length > 1));
  near(total(map), 4 * 120 * 20, 500);
});

test('saved squares come back identical', () => {
  const map = new Map<string, Square>();
  paint(map, walk([0, 0], [{ to: [100, 50], speed: 1.4 }], { noise: 2 }));
  for (const s of map.values()) assert.equal(packPaths(unpackPaths(packPaths(s.paths))), packPaths(s.paths));
});
