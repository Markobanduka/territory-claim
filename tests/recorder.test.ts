import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MemoryStore, type WalkStore } from '@/features/walk/store';
import { Recorder, type ActiveWalk, type Phone } from '@/features/walk/walkRecorder';
import type { Place } from '@/features/places/places';
import { at, walk } from './helpers';
import { sqlite } from './sqlite';

const PLACES: Place[] = [
  { id: 'statue', name: 'The Dragon', kind: 'artwork', at: at(200, 20) },
  { id: 'museum', name: 'City Museum', kind: 'museum', at: at(500, -30), about: 'A museum.', page: 7 },
  { id: 'far', name: 'Far Castle', kind: 'castle', at: at(300, 900) },
];
const ids = (r: Recorder) => r.getState().finds.map((f) => f.id).sort();

/** What stays on the phone when the app dies. */
function phone(stores: Record<string, WalkStore> = { ana: sqlite(), ben: sqlite() }) {
  const disk = { active: null as ActiveWalk | null, running: false, broken: false };
  let id = 0;
  const parts: Phone = {
    startFeed: async () => { if (disk.broken) throw new Error('no GPS'); disk.running = true; },
    stopFeed: async () => { disk.running = false; },
    isFeedRunning: async () => disk.running,
    openStore: (player) => (player === 'guest' ? new MemoryStore() : stores[player]),
    activeWalk: { get: () => disk.active, set: (w) => { disk.active = w; } },
    isGuest: (player) => player === 'guest',
    newId: () => `walk-${++id}`,
    isVisible: () => true,
    placesNear: () => PLACES,
  };
  return { disk, stores, launch: () => new Recorder(parts) };
}
const street = (t0 = Date.now()) => walk([0, 0], [{ to: [600, 0], speed: 1.4 }], { t0 });
const feed = async (r: Recorder, points: ReturnType<typeof street>) => {
  for (let i = 0; i < points.length; i += 3) await r.receive(points.slice(i, i + 3));
};
const near = (a: number, b: number, slack = 1) => assert.ok(Math.abs(a - b) <= slack, `${a} vs ${b}`);

test('a walk is recorded, painted, summed up and kept', async () => {
  const p = phone();
  const r = p.launch();
  await r.open('ana');
  await r.start();
  await feed(r, street());
  assert.equal(r.getState().phase, 'recording');
  await r.stop();
  const { summary, totalM2, totalMetres, phase } = r.getState();
  assert.equal(phase, 'idle');
  assert.ok(summary && summary.points > 115 && summary.metres > 570);
  assert.equal(p.disk.running, false);
  near(totalMetres, summary.metres, 0.01);

  const later = p.launch();
  await later.open('ana');
  near(later.getState().totalM2, totalM2, 0.01);
  near(later.getState().totalMetres, totalMetres, 0.01);
  await later.start();
  await feed(later, street());
  await later.stop();
  assert.equal(later.getState().summary!.points, 0, 'same street again');
  near(later.getState().totalMetres, 2 * totalMetres, 5); // no points, but still walked
});

test('the app dying mid-walk loses nothing', async () => {
  const points = street(Date.now() - 430_000);
  const whole = phone();
  const calm = whole.launch();
  await calm.open('ana'); await calm.start(); await feed(calm, points); await calm.stop();

  const p = phone();
  const first = p.launch();
  await first.open('ana'); await first.start();
  await feed(first, points.slice(0, 120)); // then the app is killed: nothing else is called
  const waking = p.launch(); // Android starts it in the background, nobody has opened it
  await feed(waking, points.slice(120, 200));
  const reopened = p.launch();
  await reopened.open('ana');
  assert.equal(reopened.getState().phase, 'recording', 'carries on by itself');
  await feed(reopened, points.slice(200));
  near(reopened.getState().totalMetres, calm.getState().totalMetres);
  await reopened.stop();
  near(reopened.getState().totalMetres, calm.getState().totalMetres);
  near(reopened.getState().totalM2, calm.getState().totalM2);
  near(reopened.getState().summary!.metres, calm.getState().summary!.metres);
  assert.ok(Math.abs(reopened.getState().summary!.points - calm.getState().summary!.points) <= 1);
});

test('a phone restart offers to resume, and finishing keeps the ground', async () => {
  const p = phone();
  const before = p.launch();
  await before.open('ana'); await before.start(); await feed(before, street(Date.now() - 3_600_000));
  const after = p.launch();
  await after.open('ana');
  assert.equal(after.getState().phase, 'interrupted');
  await after.stop();
  assert.ok(after.getState().totalM2 > 11_000);
  assert.ok(after.getState().summary!.endedAt! < Date.now() - 2_000_000, 'ends at the last reading');

  const again = p.launch();
  await again.open('ana');
  assert.equal(again.getState().phase, 'idle');
});

test('readings that arrive late still count', async () => {
  const p = phone();
  const r = p.launch();
  await r.open('ana'); await r.start();
  const points = street();
  await r.receive(points.slice(0, 100));
  await r.receive(points.slice(300));
  await r.receive(points.slice(100, 300));
  await r.stop();
  const ordered = phone().launch();
  await ordered.open('ana'); await ordered.start(); await ordered.receive(points); await ordered.stop();
  assert.ok(r.getState().totalM2 >= ordered.getState().totalM2 - 1);
});

test('players never see each other’s ground, even when one leaves mid-walk', async () => {
  const p = phone();
  const ana = p.launch();
  await ana.open('ana'); await ana.start(); await feed(ana, street());
  const next = p.launch(); // app restarted, someone else signs in
  await next.open('ben');
  assert.equal(next.getState().totalM2, 0);
  assert.equal(p.disk.running, false);
  await next.open('ana');
  assert.ok(next.getState().totalM2 > 11_000, 'Ana’s walk is painted when she returns');
});

test('guests leave nothing behind', async () => {
  const p = phone();
  const r = p.launch();
  await r.open('guest'); await r.start(); await feed(r, street());
  assert.equal(p.disk.active, null);
  assert.ok(r.getState().totalM2 > 11_000);
  await r.close();
  await r.open('guest');
  assert.equal(r.getState().totalM2, 0);
  assert.equal(p.stores.ana.totalAreaM2(), 0);
});

test('a walk that cannot start leaves no trace', async () => {
  const p = phone();
  p.disk.broken = true;
  const r = p.launch();
  await r.open('ana'); await r.start();
  assert.equal(r.getState().phase, 'idle');
  assert.ok(r.getState().problem);
  assert.equal(p.disk.active, null);
  assert.equal(p.stores.ana.unfinishedWalks().length, 0);
});

test('stopping before any reading saves no empty walk', async () => {
  const r = phone().launch();
  await r.open('ana'); await r.start(); await r.stop();
  assert.equal(r.getState().summary, null);
  assert.equal(r.getState().phase, 'idle');
});

test('today counts only walks started today, including the one in progress', async () => {
  const p = phone();
  p.stores.ana.createWalk('old', Date.now() - 2 * 86_400_000);
  p.stores.ana.saveProgress('old', { metres: 5000, areaM2: 0 }, []);
  p.stores.ana.updateWalk('old', { endedAt: 1, painted: true });
  const r = p.launch();
  await r.open('ana');
  assert.equal(r.metresToday(), 0);
  await r.start(); await feed(r, street());
  near(r.metresToday(), 598, 12);
  near(r.getState().totalMetres, 5000 + r.metresToday(), 0.01);
  await r.stop();
  near(r.metresToday(), 598, 12);
});

test('gems are collected by tapping, and at the end for places walked past', async () => {
  const p = phone();
  const r = p.launch();
  await r.open('ana');
  r.collect(PLACES[0]);
  assert.deepEqual(ids(r), [], 'only while walking');
  await r.start();
  const points = street(Date.now() - 430_000);
  await feed(r, points.slice(0, 80));
  r.collect(PLACES[0]);
  r.collect(PLACES[0]);
  assert.deepEqual(ids(r), ['statue']);
  await feed(r, points.slice(80));
  assert.deepEqual(ids(r), ['statue']);
  await r.stop();
  assert.deepEqual(ids(r), ['museum', 'statue']);
  assert.deepEqual(r.getState().summary!.found.map((f) => [f.name, f.gems]).sort(), [['City Museum', 20], ['The Dragon', 5]]);

  const later = p.launch();
  await later.open('ana');
  assert.deepEqual(ids(later), ['museum', 'statue'], 'kept');
  assert.equal(later.getState().finds.find((f) => f.id === 'museum')!.about, 'A museum.');
  await later.start(); await feed(later, street()); await later.stop();
  assert.deepEqual(later.getState().summary!.found, [], 'each place pays once');
  assert.equal(later.getState().finds.length, 2);
});

test('a walk cut off by a restart still collects what it passed', async () => {
  const p = phone();
  const before = p.launch();
  await before.open('ana'); await before.start(); await feed(before, street(Date.now() - 3_600_000));
  const ben = p.launch(); // someone else signs in first, so Ana's walk is finished without her
  await ben.open('ben');
  assert.deepEqual(ids(ben), []);
  await ben.open('ana');
  assert.deepEqual(ids(ben), ['museum', 'statue']);
});

test('a guest’s gems are gone afterwards', async () => {
  const p = phone();
  const r = p.launch();
  await r.open('guest'); await r.start(); await feed(r, street()); await r.stop();
  assert.equal(r.getState().finds.length, 2);
  await r.close();
  await r.open('guest');
  assert.equal(r.getState().finds.length, 0);
  assert.equal(p.stores.ana.finds().length, 0);
});
