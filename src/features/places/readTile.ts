import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';

import { metresBetween, type LngLat } from '@/features/map/followCamera';
import { inside, kindFromMap, kindInfo, type Place } from './places';

export const PLACE_ZOOM = 14; // the most detailed map tiles there are; about 1.7 km wide in Europe
const SAME_PLACE_M = 150;

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const round = ([lng, lat]: number[]): LngLat => [Math.round(lng * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6];

/** English when the map has it, otherwise the local name in Latin letters. */
function nameOf(p: Record<string, unknown>) {
  const [local, english, latin] = [text(p.name), text(p.name_en), text(p['name:latin'])];
  return english && english !== local ? english : latin || local;
}

/** Finds the named museums, statues, parks and so on in one map tile. */
export function readPlaces(data: ArrayBuffer, x: number, y: number): Place[] {
  if (!data.byteLength) return [];
  const { layers } = new VectorTile(new PbfReader(new Uint8Array(data)));
  const places: Place[] = [];
  const { poi, landcover } = layers;
  for (let i = 0; i < (poi?.length ?? 0); i++) {
    const feature = poi.feature(i);
    const kind = kindFromMap(feature.properties.class, feature.properties.subclass);
    const name = kind && nameOf(feature.properties);
    if (!kind || !name || feature.id === undefined || feature.type !== 1) continue;
    const [{ x: px, y: py }] = feature.loadGeometry()[0];
    if (px < 0 || py < 0 || px >= feature.extent || py >= feature.extent) continue; // belongs to the next tile
    const shape = feature.toGeoJSON(x, y, PLACE_ZOOM).geometry;
    if (shape.type !== 'Point') continue;
    const place: Place = { id: String(feature.id), name, kind, at: round(shape.coordinates) };
    // Museums are often mapped twice, once as a dot and once as a building.
    const twin = places.findIndex((p) => p.name === name && metresBetween(p.at, place.at) < SAME_PLACE_M);
    if (twin < 0) places.push(place);
    else if (kindInfo(kind).gems > kindInfo(places[twin].kind).gems) places[twin] = place;
  }

  const parks = places.filter((p) => p.kind === 'park');
  for (let i = 0; parks.length && i < (landcover?.length ?? 0); i++) {
    const feature = landcover.feature(i);
    if (feature.properties.subclass !== 'park') continue;
    const shape = feature.toGeoJSON(x, y, PLACE_ZOOM).geometry;
    const rings = shape.type === 'Polygon' ? [shape.coordinates[0]] : shape.type === 'MultiPolygon' ? shape.coordinates.map((c) => c[0]) : [];
    for (const ring of rings) {
      const edge = ring.map(round);
      for (const park of parks) if (!park.edge && inside(park.at, edge)) park.edge = edge;
    }
  }
  return places;
}
