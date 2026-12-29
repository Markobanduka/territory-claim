import { OfflineManager, StaticMapImageManager } from '@maplibre/maplibre-react-native';
import Storage from 'expo-sqlite/kv-store';

import type { LngLat } from './followCamera';
import { TILE_INDEX, worldSource } from './mapStyle';

export type SavedMap = { tiles: string; center: LngLat; radiusKm: number; savedAt: number };

const KEY = 'saved-map';
const CACHE_BYTES = 200_000_000; // the 50 MB default could push a saved area out
const VIEW = 1024; // points; two map tiles across
const VIEWS = 3; // per side
const VIEW_TIMEOUT_MS = 45_000;
const WORLD = 512 * 2 ** 14;
const RAD = Math.PI / 180;

OfflineManager.setMaximumAmbientCacheSize(CACHE_BYTES).catch(() => {});

export function readSavedMap(): SavedMap | null {
  const text = Storage.getItemSync(KEY);
  return text ? (JSON.parse(text) as SavedMap) : null;
}

/** The map's newest published version. It changes about once a week, and every tile address with it. */
export async function latestTiles(): Promise<string> {
  const response = await fetch(TILE_INDEX);
  if (!response.ok) throw new Error(`Map index: ${response.status}`);
  return ((await response.json()) as { tiles: string[] }).tiles[0];
}

/**
 * Saves the map for a few kilometres around a spot. MapLibre's own offline packs can't be tied to
 * one map version, so this draws the area once, out of sight, and lets the map's cache keep it.
 */
export async function saveMap(center: LngLat, onProgress: (share: number) => void): Promise<SavedMap> {
  const tiles = await latestTiles();
  const mapStyle = {
    version: 8,
    sources: { world: worldSource(tiles) },
    layers: [{ id: 'roads', type: 'line', source: 'world', 'source-layer': 'transportation' }],
  };
  const [x, y] = [
    ((center[0] + 180) / 360) * WORLD,
    ((1 - Math.asinh(Math.tan(center[1] * RAD)) / Math.PI) / 2) * WORLD,
  ];
  const middle = (VIEWS - 1) / 2;
  for (let i = 0; i < VIEWS ** 2; i++) {
    const px = x + ((i % VIEWS) - middle) * VIEW;
    const py = y + (Math.floor(i / VIEWS) - middle) * VIEW;
    const spot: LngLat = [(px / WORLD) * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - (2 * py) / WORLD))) / RAD];
    await within(VIEW_TIMEOUT_MS, StaticMapImageManager.createImage({ mapStyle, center: spot, zoom: 14, width: VIEW, height: VIEW, output: 'file' }));
    onProgress((i + 1) / VIEWS ** 2);
  }
  const radiusKm = ((VIEWS * VIEW) / 2) * ((40_075.0167 * Math.cos(center[1] * RAD)) / WORLD);
  const saved: SavedMap = { tiles, center, radiusKm, savedAt: Date.now() };
  Storage.setItemSync(KEY, JSON.stringify(saved));
  return saved;
}

// On Android a failed drawing never reports back.
const within = <T,>(ms: number, work: Promise<T>) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Map download timed out')), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
