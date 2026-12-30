import { TILE_INDEX } from './mapStyle';

/** The map's newest published version. It changes about once a week, and every tile address with it. */
export async function latestTiles(): Promise<string> {
  const response = await fetch(TILE_INDEX);
  if (!response.ok) throw new Error(`Map index: ${response.status}`);
  return ((await response.json()) as { tiles: string[] }).tiles[0];
}
