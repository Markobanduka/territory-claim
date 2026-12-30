import { useEffect, useMemo, useSyncExternalStore } from 'react';

import { metresBetween, type LngLat } from '@/features/map/followCamera';
import { latestTiles } from '@/features/map/latestTiles';
import { storage } from '@/features/settings/storage';
import { describe } from './describe';
import type { Place } from './places';
import { PLACE_ZOOM, readPlaces } from './readTile';

/** Places in one map tile, kept on the phone so walks without internet still find them. */
type Sheet = { savedAt: number; described: boolean; places: Place[] };

const FRESH_MS = 30 * 86_400_000;
const WIFI_REACH = 2; // tiles each way: about 4 km
const NEARBY_M = 600;
const RETRY_MS = 5 * 60_000;
const SIDE = 2 ** PLACE_ZOOM;
const RAD = Math.PI / 180;

const sheets = new Map<string, Sheet | null>();
let version = 0;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const changed = () => {
  version++;
  listeners.forEach((listener) => listener());
};

const tileAt = ([lng, lat]: LngLat) => ({
  x: Math.floor(((lng + 180) / 360) * SIDE),
  y: Math.floor(((1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2) * SIDE),
});
const middleOf = (x: number, y: number): LngLat => [
  ((x + 0.5) / SIDE) * 360 - 180,
  Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / SIDE))) / RAD,
];
const keyOf = (x: number, y: number) => `places-${x}-${y}`;

function read(x: number, y: number): Sheet | null {
  const key = keyOf(x, y);
  if (!sheets.has(key)) {
    const text = storage.get(key);
    sheets.set(key, text ? (JSON.parse(text) as Sheet) : null);
  }
  return sheets.get(key)!;
}
function write(x: number, y: number, sheet: Sheet) {
  sheets.set(keyOf(x, y), sheet);
  storage.set(keyOf(x, y), JSON.stringify(sheet));
}
function around(x: number, y: number, reach: number) {
  const tiles: { x: number; y: number }[] = [];
  for (let dx = -reach; dx <= reach; dx++) for (let dy = -reach; dy <= reach; dy++) tiles.push({ x: x + dx, y: y + dy });
  return tiles.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
}

/** A place's story, in case it arrived after the place was collected. */
export const storyOf = (id: string, at: LngLat) => placesNear(at).find((p) => p.id === id);

/** Saved places close to a spot. */
export function placesNear(spot: LngLat): Place[] {
  const { x, y } = tileAt(spot);
  return around(x, y, 1).flatMap((t) => read(t.x, t.y)?.places ?? []).filter((p) => p.edge || metresBetween(p.at, spot) < NEARBY_M);
}

let busy = false;
let next: (() => void) | null = null; // the player moved on while tiles were loading
async function load(x: number, y: number, onWifi: boolean) {
  if (busy) {
    next = () => load(x, y, onWifi);
    return;
  }
  busy = true;
  try {
    const tiles = around(x, y, onWifi ? WIFI_REACH : 0);
    const old = tiles.filter((t) => !(Date.now() - (read(t.x, t.y)?.savedAt ?? 0) < FRESH_MS));
    if (old.length) {
      const address = await latestTiles();
      for (const t of old) {
        const response = await fetch(address.replace('{z}', String(PLACE_ZOOM)).replace('{x}', String(t.x)).replace('{y}', String(t.y)));
        if (!response.ok) throw new Error(`Map tile: ${response.status}`);
        write(t.x, t.y, { savedAt: Date.now(), described: false, places: readPlaces(await response.arrayBuffer(), t.x, t.y) });
        changed();
      }
    }
    const silent = onWifi ? tiles.filter((t) => read(t.x, t.y)?.described === false) : [];
    if (silent.length) {
      const stories = await describe(silent.flatMap((t) => read(t.x, t.y)!.places), middleOf(x, y));
      for (const t of silent) {
        const sheet = read(t.x, t.y)!;
        write(t.x, t.y, { ...sheet, described: true, places: sheet.places.map((p) => ({ ...p, ...stories.get(p.id) })) });
      }
      changed();
    }
  } catch (error) {
    console.warn(error); // tried again in a few minutes
  } finally {
    busy = false;
    const waiting = next;
    next = null;
    waiting?.();
  }
}

/** The places around the player. Fetches what is missing: a wide area on Wi-Fi, only the spot itself on mobile data. */
export function usePlaces(spot: LngLat, online: boolean, onWifi: boolean): Place[] {
  const { x, y } = tileAt(spot);
  const seen = useSyncExternalStore(subscribe, () => version, () => 0);
  useEffect(() => {
    if (!online) return;
    load(x, y, onWifi);
    const again = setInterval(() => load(x, y, onWifi), RETRY_MS); // does nothing once everything is here
    return () => clearInterval(again);
  }, [x, y, online, onWifi]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => around(x, y, 1).flatMap((t) => read(t.x, t.y)?.places ?? []), [x, y, seen]);
}
