import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { after, before as setup, beforeEach, test } from 'node:test';

import { PGlite } from '@electric-sql/pglite';

import type { createApi as CreateApi } from '@/features/sync/api';
import { syncPlayer } from '@/features/sync/syncPlayer';
import type { SqliteStore } from '@/features/walk/sqliteStore';
import { Recorder, type ActiveWalk } from '@/features/walk/walkRecorder';
import type { Find } from '@/features/places/places';
import { at, walk } from './helpers';
import { sqlite } from './sqlite';

// The real migration on a real Postgres, with stand-ins for what Supabase provides.
const pg = new PGlite();
let createApi: typeof CreateApi;
setup(async () => {
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://db.test'; // read once, when the file loads
  process.env.EXPO_PUBLIC_SUPABASE_KEY = 'publishable';
  ({ createApi } = await import('@/features/sync/api'));
  await pg.exec(`
  create role anon; create role authenticated; create schema auth;
  create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
  grant usage on schema auth, public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on sequences to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
`);
  for (const file of ['20261229000000_sync', '20261230000000_finds']) await pg.exec(readFileSync(`supabase/migrations/${file}.sql`, 'utf8'));
});
after(() => pg.close());

/** Runs SQL the way Supabase's web API would for this player. Null is someone not signed in. */
const as = <T>(player: string | null, sql: string, params: unknown[] = []) =>
  pg.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [player ? JSON.stringify({ sub: player, role: 'authenticated' }) : '']);
    await tx.exec(`set local role ${player ? 'authenticated' : 'anon'}`);
    return (await tx.query<T>(sql, params)).rows;
  });

/** Turns the app's web requests into SQL. `before` can break them or slip something in first. */
let requests: string[] = [];
let before: (path: string) => Promise<void> | void = () => {};
let afterwards: (path: string) => Promise<void> | void = () => {};
globalThis.fetch = (async (input: string, init: RequestInit) => {
  const url = new URL(input);
  const path = url.pathname.replace('/rest/v1/', '');
  requests.push(path);
  await before(path);
  const headers = init.headers as Record<string, string>;
  assert.equal(headers.apikey, 'publishable');
  const player = headers.Authorization.replace('Bearer ', '');
  try {
    let result: unknown;
    if (path.startsWith('rpc/')) {
      const args = JSON.parse(init.body as string) as Record<string, unknown>;
      const names = Object.keys(args);
      const rows = await as<{ r: unknown }>(player, `select public.${path.slice(4)}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')}) as r`,
        names.map((n) => (typeof args[n] === 'object' ? JSON.stringify(args[n]) : args[n])));
      result = rows[0].r;
    } else {
      const q = url.searchParams;
      result = await as(player, `select ${q.get('select')} from public.${path} where user_id = $1 and version > $2 order by version limit ${q.get('limit')}`,
        [q.get('user_id')!.replace('eq.', ''), Number(q.get('version')!.replace('gt.', ''))]);
    }
    await afterwards(path);
    return new Response(JSON.stringify(result));
  } catch (e) {
    if (!(e instanceof Error) || !('code' in e)) throw e;
    return new Response(JSON.stringify({ message: e.message, code: e.code }), { status: 403 });
  }
}) as typeof fetch;

// Finishing a walk waits a moment for the phone's last readings. There are none here.
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = ((task: () => void, ms?: number) => realTimeout(task, ms === 1200 ? 0 : ms)) as typeof setTimeout;

beforeEach(async () => {
  requests = [];
  before = afterwards = () => {};
  await pg.exec('truncate public.walks, public.walk_tracks, public.painted_squares, public.finds');
});

function phone(player: string, store: SqliteStore = sqlite()) {
  let active: ActiveWalk | null = null;
  let id = 0;
  const name = Math.random().toString(36).slice(2);
  const recorder = new Recorder({
    startFeed: async () => {}, stopFeed: async () => {}, isFeedRunning: async () => true, openStore: () => store,
    activeWalk: { get: () => active, set: (w) => { active = w; } },
    isGuest: () => false, newId: () => `${name}-${++id}`, isVisible: () => true, placesNear: () => [],
  });
  return {
    store, recorder,
    async walks(from: [number, number], to: [number, number]) {
      await recorder.open(player);
      await recorder.start();
      await recorder.receive(walk(from, [{ to, speed: 1.4 }], { t0: Date.now() + id * 1e7 }));
      await recorder.stop();
    },
    async sync(signedInAs = player) {
      const result = await syncPlayer(player, store, createApi(async () => signedInAs), () => recorder.isFree(player));
      recorder.refresh();
      return result;
    },
    get m2() { return store.totalAreaM2(); },
    get metres() { return store.totalMetres(); },
  };
}
const near = (a: number, b: number, slack = 1) => assert.ok(Math.abs(a - b) <= slack, `${a} vs ${b}`);
const count = async (table: string) => Number((await pg.query<{ n: number }>(`select count(*) n from public.${table}`)).rows[0].n);

test('a walk goes online, its GPS readings leave the phone, and the map stays', async () => {
  const p = phone('ana');
  await p.walks([0, 0], [600, 0]);
  const [{ id }] = p.store.walksToUpload();
  const { m2, metres } = p;
  const readings = p.store.points(id).length;
  assert.ok(readings > 200);
  assert.deepEqual(await p.sync(), { done: true, merged: true });
  assert.equal(p.store.points(id).length, 0);
  assert.equal(p.store.walksToUpload().length, 0);
  near(p.m2, m2, 0.01);
  near(p.metres, metres, 0.01);
  const [track] = await as<{ n: number }>('ana', 'select jsonb_array_length(readings) n from public.walk_tracks');
  assert.equal(track.n, readings);

  await p.sync(); // settles the versions it just created
  requests = [];
  assert.deepEqual(await p.sync(), { done: true, merged: false });
  assert.deepEqual(requests, ['walks', 'painted_squares', 'finds'], 'nothing is sent twice');
  await p.walks([0, 0], [600, 0]);
  assert.equal(p.recorder.getState().summary!.points, 0, 'the same street still earns nothing');
});

test('a new phone gets the same map, distance and points', async () => {
  const old = phone('ana');
  await old.walks([0, 0], [900, 0]);
  await old.walks([0, 0], [0, 900]);
  await old.sync();
  const fresh = phone('ana');
  await fresh.recorder.open('ana');
  await fresh.sync();
  near(fresh.m2, old.m2, 0.01);
  near(fresh.metres, old.metres, 0.01);
  near(fresh.recorder.getState().totalMetres, old.metres, 0.01);
  assert.equal(fresh.store.squaresToUpload(99).length, 0);
});

test('a lost connection at any moment deletes nothing and repeats safely', async () => {
  const whole = phone('ben');
  await whole.walks([0, 0], [120, 0]);
  await whole.sync();
  const steps = requests.length;
  for (const when of ['before', 'after'] as const) {
    for (let failAt = 1; failAt <= steps; failAt++) {
      await pg.exec(`delete from public.walks where user_id = 'ana'; delete from public.painted_squares where user_id = 'ana'`);
      const p = phone('ana');
      await p.walks([0, 0], [120, 0]);
      const [{ id }] = p.store.walksToUpload();
      const [m2, metres, readings] = [p.m2, p.metres, p.store.points(id).length];
      let n = 0;
      const cut = () => { if (++n === failAt) throw new TypeError('Network request failed'); };
      before = when === 'before' ? cut : () => {};
      afterwards = when === 'after' ? cut : () => {};
      await assert.rejects(p.sync());
      const online = await as<{ n: number }>('ana', 'select jsonb_array_length(readings) n from public.walk_tracks');
      assert.ok(p.store.points(id).length === readings || online[0]?.n === readings, 'readings are always somewhere');
      before = afterwards = () => {};
      assert.equal((await p.sync()).done, true);
      near(p.m2, m2, 0.01);
      near(p.metres, metres, 0.01);
      assert.equal((await as('ana', 'select 1 from public.walks')).length, 1);
    }
  }
});

test('two phones on one account end up with both walks', async () => {
  const [a, b] = [phone('ana'), phone('ana')];
  await a.walks([0, 0], [600, 0]);
  await b.walks([300, -300], [300, 300]); // crosses it, so they share a square
  const alone = a.m2 + b.m2;
  await a.sync();
  await b.sync();
  await a.sync();
  near(a.m2, b.m2, 0.05);
  assert.ok(a.m2 < alone - 300 && a.m2 > alone - 600, `${a.m2} of ${alone}`);
  near(a.metres, b.metres, 0.01);
});

test('another phone uploading at the same moment loses nothing', async () => {
  const [a, b] = [phone('ana'), phone('ana')];
  await a.walks([0, 0], [600, 0]);
  await b.walks([300, -300], [300, 300]);
  let once = false;
  before = async (path) => {
    if (path !== 'rpc/save_squares' || once) return;
    once = true;
    await b.sync();
  };
  assert.equal((await a.sync()).done, true);
  before = () => {};
  await b.sync();
  near(a.m2, b.m2, 0.05);
  assert.ok(a.m2 > 20_000);
});

test('starting a walk during a sync keeps every bit of ground', async () => {
  const [a, b] = [phone('ana'), phone('ana')];
  await b.walks([0, 40], [600, 40]);
  await b.sync();
  await a.recorder.open('ana');
  before = async (path) => { if (path === 'painted_squares' && a.recorder.isFree('ana')) await a.recorder.start(); };
  assert.equal((await a.sync()).done, false, 'steps aside for the walk');
  before = () => {};
  await a.recorder.receive(walk([0, 0], [{ to: [600, 0], speed: 1.4 }], { t0: Date.now() }));
  await a.recorder.stop();
  await a.sync();
  near(a.m2, 2 * b.m2, 60);
});

test('ground painted while its square is being sent is sent next time', async () => {
  const p = phone('ana');
  await p.walks([0, 0], [100, 0]);
  await p.sync();
  await p.walks([0, 0], [150, 0]);
  const [sent] = p.store.squaresToUpload(1);
  p.store.squareUploaded({ ...sent, paths: [] }, sent.version + 1);
  assert.equal(p.store.squaresToUpload(1).length, 1);
});

test('players cannot read, change or upload into each other’s data', async () => {
  const ana = phone('ana');
  await ana.walks([0, 0], [600, 0]);
  await ana.sync();
  for (const table of ['walks', 'walk_tracks', 'painted_squares', 'finds']) {
    assert.equal((await as('ben', `select * from public.${table}`)).length, 0, table);
    await assert.rejects(as(null, `select * from public.${table}`), /permission denied/);
    await assert.rejects(as('ana', `delete from public.${table}`), /permission denied/);
  }
  await as('ben', 'update public.painted_squares set area_m2 = 0');
  await assert.rejects(as('ben', `insert into public.walks (user_id, id, started_at, ended_at, metres, area_m2) values ('ana', 'x', 1, 2, 3, 4)`), /row-level security/);
  await assert.rejects(as(null, `select public.save_squares('ana', '[]')`), /permission denied/);
  const [{ sum }] = await as<{ sum: number }>('ana', 'select sum(area_m2) from public.painted_squares');
  near(sum, ana.m2, 0.01);

  await ana.walks([0, 100], [600, 100]);
  await assert.rejects(ana.sync('ben'), /signed in as someone else/); // the account changed mid-sync
  assert.equal(ana.store.walksToUpload().length, 1);
  assert.equal(await count('walks'), 1);
});

test('walks recorded before sync existed are kept and uploaded', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE walks (id TEXT PRIMARY KEY, started_at INTEGER NOT NULL, ended_at INTEGER, painted INTEGER NOT NULL DEFAULT 0,
      metres REAL NOT NULL DEFAULT 0, area_m2 REAL NOT NULL DEFAULT 0);
    CREATE TABLE walk_points (walk_id TEXT NOT NULL, t INTEGER NOT NULL, lng REAL NOT NULL, lat REAL NOT NULL, accuracy REAL NOT NULL,
      PRIMARY KEY (walk_id, t)) WITHOUT ROWID;
    CREATE TABLE painted_squares (x INTEGER NOT NULL, y INTEGER NOT NULL, paths TEXT NOT NULL, area_m2 REAL NOT NULL, PRIMARY KEY (x, y)) WITHOUT ROWID;
    INSERT INTO walks VALUES ('first', 1000, 9000, 1, 2100, 42444);
    INSERT INTO walk_points VALUES ('first', 1000, 14.5, 46.05, 5), ('first', 3000, 14.5001, 46.05, 5);
    INSERT INTO painted_squares VALUES (35400, 23300, '[[0,0,20000,0,20000,20000,0,20000]]', 40000);
  `);
  sqlite(db); // the first start after the update, and then a second one
  const p = phone('ana', sqlite(db));
  await p.recorder.open('ana');
  near(p.m2, 40_000, 0.01);
  assert.equal((await p.sync()).done, true);
  assert.equal(p.metres, 2100);
  assert.equal(await count('walks'), 1);
  assert.equal(await count('painted_squares'), 1);
  assert.equal(p.store.points('first').length, 0);
});

test('long histories arrive in several pages', async () => {
  await pg.exec(`insert into public.walks (user_id, id, started_at, ended_at, metres, area_m2) select 'ana', 'w' || n, n, n + 1, 10, 5 from generate_series(1, 230) n`);
  const p = phone('ana');
  await p.recorder.open('ana');
  await p.sync();
  assert.equal(p.metres, 2300);
});

const find = (id: string, foundAt = 1000): Find =>
  ({ id, name: `Place ${id}`, kind: 'museum', gems: 20, at: at(0, 0), foundAt, about: 'It’s a museum.', page: 7 });

test('collected places go online and reach a new phone', async () => {
  const p = phone('ana');
  for (let i = 0; i < 30; i++) p.store.addFind(find(String(i), i)); // more than one batch
  await p.recorder.open('ana');
  assert.equal((await p.sync()).done, true);
  assert.equal(p.store.findsToUpload(99).length, 0);
  const fresh = phone('ana');
  await fresh.recorder.open('ana');
  assert.equal((await fresh.sync()).merged, true);
  assert.deepEqual(fresh.recorder.getState().finds, p.store.finds());
  assert.equal(fresh.store.findsToUpload(99).length, 0);
});

test('two phones collecting the same place count it once', async () => {
  const [a, b] = [phone('ana'), phone('ana')];
  await a.recorder.open('ana'); await b.recorder.open('ana');
  a.store.addFind(find('x', 1)); b.store.addFind(find('x', 2)); b.store.addFind(find('y', 3));
  await a.sync(); await b.sync(); await a.sync();
  assert.equal(await count('finds'), 2);
  assert.deepEqual([a.store.finds().length, b.store.finds().length], [2, 2]);
});

test('without the new table online, walks still upload and the places wait', async () => {
  const p = phone('ana');
  await p.walks([0, 0], [120, 0]);
  p.store.addFind(find('x'));
  before = (path) => { if (path.includes('finds')) throw new TypeError('no such table'); };
  await assert.rejects(p.sync());
  assert.equal(p.store.walksToUpload().length, 0);
  assert.equal(p.store.squaresToUpload(9).length, 0);
  assert.equal(p.store.findsToUpload(9).length, 1);
  before = () => {};
  assert.equal((await p.sync()).done, true);
  assert.equal(await count('finds'), 1);
});

test('players cannot see or add to each other’s places', async () => {
  const ana = phone('ana');
  await ana.recorder.open('ana');
  ana.store.addFind(find('x'));
  await assert.rejects(ana.sync('ben'));
  await ana.sync();
  assert.equal((await as('ben', 'select * from public.finds')).length, 0);
  await assert.rejects(as('ben', `insert into public.finds (user_id, id, name, kind, gems, lng, lat, found_at) values ('ana', 'z', 'z', 'museum', 20, 1, 1, 1)`), /row-level security/);
  await assert.rejects(as('ana', 'update public.finds set gems = 100'), /permission denied/);
  await assert.rejects(as(null, `select public.save_finds('ana', '[]')`), /permission denied/);
});
