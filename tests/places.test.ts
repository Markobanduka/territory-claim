import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PbfWriter } from 'pbf';

import { alike, articleFor, describe, shorten } from '@/features/places/describe';
import { distanceTo, gemShapes, inReach, placesAlong, toFind, type Place } from '@/features/places/places';
import { readPlaces } from '@/features/places/readTile';
import { at } from './helpers';

type Feature = { id: number; tags: Record<string, string>; type: 1 | 3; points: [number, number][] };
/** A map tile in the real format, with just what a test needs. */
function tile(layers: Record<string, Feature[]>) {
  const zigzag = (n: number) => (n << 1) ^ (n >> 31);
  const out = new PbfWriter();
  for (const [name, features] of Object.entries(layers)) {
    const words = [...new Set(features.flatMap((f) => Object.entries(f.tags).flat()))];
    out.writeMessage(3, (_, pbf) => {
      pbf.writeVarintField(15, 2);
      pbf.writeStringField(1, name);
      for (const f of features) {
        pbf.writeMessage(2, (_f, p) => {
          p.writeVarintField(1, f.id);
          p.writePackedVarint(2, Object.entries(f.tags).flat().map((w) => words.indexOf(w)));
          p.writeVarintField(3, f.type);
          const geometry: number[] = [];
          let [x, y] = [0, 0];
          f.points.forEach(([px, py], i) => {
            if (i === 0) geometry.push(9);
            if (i === 1) geometry.push(((f.points.length - 1) << 3) | 2);
            geometry.push(zigzag(px - x), zigzag(py - y));
            [x, y] = [px, py];
          });
          if (f.type === 3) geometry.push(15);
          p.writePackedVarint(4, geometry);
        }, undefined);
      }
      for (const w of words) pbf.writeStringField(3, w);
      for (const w of words) pbf.writeMessage(4, (v: string, p) => p.writeStringField(1, v), w);
      pbf.writeVarintField(5, 4096);
    }, undefined);
  }
  return new Uint8Array(out.finish()).buffer as ArrayBuffer;
}
const spot = (id: number, cls: string, subclass: string, name: string, point: [number, number], more = {}): Feature =>
  ({ id, type: 1, points: [point], tags: { class: cls, subclass, ...(name && { name }), ...more } });
const read = (poi: Feature[], landcover: Feature[] = []) => readPlaces(tile({ poi, landcover }), 8850, 5830);

test('finds named landmarks and leaves out shops, parking and private galleries', () => {
  const found = read([
    spot(1, 'museum', 'museum', 'City Museum', [100, 100]),
    spot(2, 'art_gallery', 'artwork', 'The Dragon', [900, 100]),
    spot(3, 'place_of_worship', 'christian', 'St. Nicholas', [1700, 100]),
    spot(4, 'library', 'books', 'A Bookshop', [2500, 100]),
    spot(5, 'art_gallery', 'gallery', 'Private Gallery', [100, 900]),
    spot(6, 'parking', 'parking', 'Garage', [900, 900]),
    spot(7, 'art_gallery', 'artwork', '', [1700, 900]),
    spot(8, 'museum', 'museum', 'Over the Edge', [4100, 900]), // the next tile has it
  ]);
  assert.deepEqual(found.map((p) => [p.id, p.kind]), [['1', 'museum'], ['2', 'artwork'], ['3', 'worship']]);
});

test('uses the English name when there is one, and Latin letters otherwise', () => {
  const [a, b, c] = read([
    spot(1, 'museum', 'museum', 'Mestni muzej', [100, 100], { name_en: 'City Museum' }),
    spot(2, 'museum', 'museum', 'Музеј', [900, 100], { 'name:latin': 'Muzej', name_en: 'Музеј' }),
    spot(3, 'museum', 'museum', 'Muzej', [1700, 100]),
  ]);
  assert.deepEqual([a.name, b.name, c.name], ['City Museum', 'Muzej', 'Muzej']);
});

test('a museum mapped twice pays once', () => {
  const found = read([
    spot(1, 'attraction', 'attraction', 'Old Castle', [100, 100]),
    spot(2, 'castle', 'castle', 'Old Castle', [150, 100]),
    spot(3, 'castle', 'castle', 'Old Castle', [3000, 100]), // same name, but far away
  ]);
  assert.deepEqual(found.map((p) => p.id), ['2', '3']);
});

test('a park counts anywhere inside it', () => {
  const [park, plain] = read(
    [spot(1, 'park', 'park', 'Big Park', [1000, 1000]), spot(2, 'park', 'park', 'No Outline', [3500, 3500])],
    [{ id: 9, type: 3, points: [[200, 200], [2000, 200], [2000, 2000], [200, 2000]], tags: { class: 'grass', subclass: 'park' } }]);
  assert.equal(park.edge?.length, 5);
  assert.equal(plain.edge, undefined);
  const [lng, lat] = park.at;
  const across = 180 / 8192 / 4096; // one tile unit, in degrees
  assert.equal(distanceTo(park, [lng + 900 * across, lat]), 0, 'far from the middle, still inside');
  const outside = distanceTo(park, [lng + 1100 * across, lat]);
  assert.ok(outside > 20 && outside < 50, `${outside}`);
  assert.ok(!inReach(park, [lng + 1500 * across, lat]));
});

test('an empty tile has no places', () => {
  assert.deepEqual(readPlaces(new ArrayBuffer(0), 1, 1), []);
  assert.deepEqual(read([]), []);
});

const place = (id: string, east: number, north: number, more: Partial<Place> = {}): Place =>
  ({ id, name: id, kind: 'artwork', at: at(east, north), ...more });

test('a walk collects what it passes, even halfway along a straight street', () => {
  const all = [place('beside', 300, 25), place('across the block', 300, 60), place('end', 610, 0), place('gap', 900, 0), place('later', 1500, 0)];
  let looks = 0;
  const nearby = () => { looks++; return all; };
  // Two walks with a car ride between them: what the car passed doesn't count.
  const found = placesAlong([[at(0, 0), at(600, 0)], [at(1490, 0)]], nearby);
  assert.deepEqual(found.map((p) => p.id), ['beside', 'end', 'later']);
  assert.ok(looks < 6, `${looks} looks`);
  assert.deepEqual(placesAlong([], nearby), []);
});

test('collected gems fade on the map but stay', () => {
  const [a, b] = [place('a', 0, 0), place('b', 9, 9)];
  const icons = gemShapes([a, b], [toFind(a, 1)]).features.map((f) => f.properties!.icon);
  assert.deepEqual(icons, ['gem-found', 'gem']);
  assert.deepEqual(gemShapes([a, b], [], 'b').features.map((f) => f.properties!.picked), [false, true]);
});

test('matches an article only by name and place together', () => {
  const article = (pageid: number, title: string, east: number) => ({ pageid, title, lon: at(east, 0)[0], lat: at(east, 0)[1] });
  const bridge = place('x', 0, 0, { name: 'Dragon Bridge' });
  assert.equal(articleFor(bridge, [article(1, 'Triple Bridge', 5), article(2, 'Dragon Bridge (Ljubljana)', 40)])?.pageid, 2);
  assert.equal(articleFor(bridge, [article(2, 'Dragon Bridge', 400)]), null, 'another bridge far away');
  assert.equal(alike('Café Müller', 'Cafe Muller'), 1);
  assert.equal(alike('Музеј', 'Museum'), 0);
});

test('shortens to whole sentences', () => {
  assert.equal(shorten('The Bridge (Slovene: Most (old)) is a bridge.'), 'The Bridge is a bridge.');
  const long = shorten(`${'The church was built for the people of the town by a well known architect. '}It holds the relics of St. Nicholas and ${'very '.repeat(60)}old things.`);
  assert.equal(long, 'The church was built for the people of the town by a well known architect.');
  assert.equal(shorten('The Church is a church. It was built in the old town by the river (Slovene: cerkev sv.'), 'The Church is a church. It was built in the old town by the river.');
  assert.equal(shorten('The Church (Slovene: cerkev sv.'), '', 'nothing worth reading is left');
  const endless = shorten('word '.repeat(100));
  assert.ok(endless.length <= 280 && endless.endsWith('word…'));
});

test('asks Wikipedia about the area, never about the player', async () => {
  const real = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    asked.push(url);
    assert.deepEqual(init.headers, { 'Api-User-Agent': 'WalkingGame/1.0' });
    const [lng, lat] = at(0, 0);
    return new Response(JSON.stringify(url.includes('geosearch')
      ? { query: { geosearch: [{ pageid: 7, title: 'City Museum', lon: lng, lat }] } }
      : { query: { pages: { 7: { pageid: 7, extract: 'A museum.' } } } }));
  }) as typeof fetch;
  try {
    const stories = await describe([place('m', 0, 0, { name: 'City Museum' }), place('n', 0, 0, { name: 'Unknown' })], [14.123456789, 46.123456789]);
    assert.deepEqual([...stories], [['m', { about: 'A museum.', page: 7 }]]);
    assert.equal(asked.length, 2);
    assert.match(asked[0], /gscoord=46\.1235%7C14\.1235&/);
  } finally {
    globalThis.fetch = real;
  }
});
