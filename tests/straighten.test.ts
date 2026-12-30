import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { LngLat } from '@/features/map/followCamera';
import { Straightener } from '@/features/walk/straighten';
import { WalkTrace, type RawPoint, type Stroke } from '@/features/walk/trace';
import { at } from './helpers';

const [LNG0, LAT0] = at(0, 0);
const [LNG1, LAT1] = at(1, 1);
const metres = ([lng, lat]: LngLat) => [(lng - LNG0) / (LNG1 - LNG0), (lat - LAT0) / (LAT1 - LAT0)];

/** A walk with GPS drift that wanders slowly from side to side, as it does between buildings. */
function drifting(path: [number, number][], seed: number, drift = 2.5, memoryS = 10): RawPoint[] {
  let s = seed * 77;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const bell = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const keep = Math.exp(-2 / memoryS);
  let [ex, ey, t] = [0, 0, 1_000_000];
  return path.slice(1).flatMap(([x1, y1], k) => {
    const [x0, y0] = path[k];
    const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / 2.8);
    return Array.from({ length: n }, (_, i) => {
      ex = keep * ex + Math.sqrt(1 - keep * keep) * drift * bell();
      ey = keep * ey + Math.sqrt(1 - keep * keep) * drift * bell();
      const [lng, lat] = at(x0 + ((x1 - x0) * i) / n + ex + bell() * 0.8, y0 + ((y1 - y0) * i) / n + ey + bell() * 0.8);
      return { t: (t += 2000), lng, lat, accuracy: 6 };
    });
  });
}
const raw = (points: RawPoint[]) => {
  const trace = new WalkTrace();
  return points.map((p) => trace.add(p)).filter((s): s is Stroke => s !== null);
};
const straight = (strokes: Stroke[]) => {
  const line = new Straightener();
  return [...strokes.flatMap((s) => line.add(s)), ...line.flush()];
};
/** How much the trail swings around the true direction (east), in degrees. */
const swing = (strokes: Stroke[]) => {
  const turns = strokes.filter((s) => s.from).map((s) => {
    const [a, b] = [metres(s.from!), metres(s.to)];
    return (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  });
  return Math.sqrt(turns.reduce((sum, d) => sum + d * d, 0) / turns.length);
};
const seeds = Array.from({ length: 15 }, (_, i) => i + 1);
const average = (f: (seed: number) => number) => seeds.reduce((sum, seed) => sum + f(seed), 0) / seeds.length;
const closest = (strokes: Stroke[], x: number, y: number) =>
  Math.min(...strokes.map((s) => metres(s.to)).map(([a, b]) => Math.hypot(a - x, b - y)));

test('a straight street comes out much straighter, and its length closer to the truth', () => {
  const street = (seed: number) => raw(drifting([[0, 0], [400, 0]], seed));
  const [before, after] = [average((q) => swing(street(q))), average((q) => swing(straight(street(q))))];
  assert.ok(after < before / 2.5, `${before.toFixed(1)}° to ${after.toFixed(1)}°`);
  const length = average((q) => straight(street(q)).reduce((sum, s) => sum + s.metres, 0));
  assert.ok(Math.abs(length - 400) < 10, `${length.toFixed(0)} m`);
});

test('street corners and dead ends keep their shape', () => {
  for (const [path, x, y] of [[[[0, 0], [100, 0], [100, 100]], 100, 0], [[[0, 0], [100, 0], [0, 0]], 100, 0]] as [[number, number][], number, number][]) {
    const [before, after] = [average((q) => closest(raw(drifting(path, q)), x, y)), average((q) => closest(straight(raw(drifting(path, q))), x, y))];
    assert.ok(after < before + 2, `${before.toFixed(1)} m to ${after.toFixed(1)} m`);
  }
});

test('both ends of a walk stay where the player was', () => {
  const strokes = raw(drifting([[0, 0], [200, 0]], 1));
  const done = straight(strokes);
  assert.deepEqual(done[0].to, strokes[0].to);
  assert.deepEqual(done.at(-1)!.to, strokes.at(-1)!.to);
});

test('a broken trail stays broken', () => {
  const a = raw(drifting([[0, 0], [80, 0]], 1));
  const b = raw(drifting([[300, 0], [380, 0]], 2));
  assert.equal(straight([...a, ...b]).filter((s) => !s.from).length, 2);
});

test('the tail always runs from the final trail to the player', () => {
  const line = new Straightener();
  let last: LngLat | null = null;
  for (const s of raw(drifting([[0, 0], [150, 0]], 3))) {
    for (const done of line.add(s)) last = done.to;
    const tail = line.tail();
    if (last) assert.deepEqual(tail[0], last);
    assert.deepEqual(tail.at(-1), s.to);
  }
});
