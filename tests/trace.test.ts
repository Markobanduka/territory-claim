import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Square } from '@/features/walk/paint';
import { at, paint, walk } from './helpers';

const fresh = () => new Map<string, Square>();

test('standing still for ten minutes paints one circle, not a blob', () => {
  const still = walk([0, 0], [{ to: [0.1, 0], speed: 0.0001 }]).slice(0, 1);
  const jitter = walk([0, 0], Array.from({ length: 300 }, (_, i) => ({ to: [i % 2 ? 0.1 : 0, 0] as [number, number], speed: 0.05 })), { noise: 4, accuracy: 8 });
  const { added, metres } = paint(fresh(), [...still, ...jitter]);
  assert.ok(added < 700, `painted ${added.toFixed(0)} m²`);
  assert.ok(metres < 40, `counted ${metres.toFixed(0)} m`);
});

test('readings less accurate than 25 m are ignored', () => {
  assert.equal(paint(fresh(), walk([0, 0], [{ to: [200, 0], speed: 1.4 }], { accuracy: 40 })).added, 0);
});

test('driving is not painted, and walking afterwards is', () => {
  const drive = walk([0, 0], [{ to: [2000, 0], speed: 14 }]);
  const car = paint(fresh(), drive);
  assert.ok(car.added < 700, `painted ${car.added.toFixed(0)} m² from a car`);
  assert.ok(car.driving);
  const stroll = walk([2000, 0], [{ to: [2300, 0], speed: 1.4 }], { t0: drive.at(-1)!.t + 2000 });
  const both = paint(fresh(), [...drive, ...stroll]);
  assert.equal(both.driving, false);
  assert.ok(both.added > 5000 && both.added < 7000, `${both.added.toFixed(0)} m²`);
});

test('running is painted', () => {
  const { added } = paint(fresh(), walk([0, 0], [{ to: [1000, 0], speed: 4.5 }]));
  assert.ok(added > 19_000, `${added.toFixed(0)} m²`);
});

test('a short tunnel is joined, a long gap is not', () => {
  const before = walk([0, 0], [{ to: [100, 0], speed: 1.4 }]);
  const end = before.at(-1)!.t;
  const short = walk([150, 0], [{ to: [250, 0], speed: 1.4 }], { t0: end + 40_000 });
  const long = walk([400, 0], [{ to: [500, 0], speed: 1.4 }], { t0: end + 600_000 });
  assert.ok(paint(fresh(), [...before, ...short]).added > 250 * 20 - 150);
  const split = paint(fresh(), [...before, ...long]).added;
  assert.ok(split < 2 * (100 * 20 + 320) + 50, `${split.toFixed(0)} m²`);
});

test('a pause at a bench does not break the trail', () => {
  const before = walk([0, 0], [{ to: [100, 0], speed: 1.4 }]);
  const after = walk([104, 0], [{ to: [200, 0], speed: 1.4 }], { t0: before.at(-1)!.t + 900_000 });
  assert.ok(paint(fresh(), [...before, ...after]).metres > 190);
});

test('one wild GPS jump paints nothing far away', () => {
  const points = walk([0, 0], [{ to: [200, 0], speed: 1.4 }]);
  const [lng, lat] = at(70, 400);
  points[25] = { ...points[25], lng, lat };
  const { added } = paint(fresh(), points);
  assert.ok(added < 200 * 20 + 800, `${added.toFixed(0)} m²`);
});

test('ordinary GPS wobble keeps distance and area honest', () => {
  const { added, metres } = paint(fresh(), walk([0, 0], [{ to: [1000, 0], speed: 1.4 }], { noise: 5, accuracy: 8 }));
  assert.ok(metres > 950 && metres < 1150, `${metres.toFixed(0)} m`);
  assert.ok(added > 19_000 && added < 23_500, `${added.toFixed(0)} m²`);
});
