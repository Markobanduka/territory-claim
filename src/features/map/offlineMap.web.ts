import type { LngLat } from './followCamera';
import type { SavedMap } from './offlineMap';

// Browser preview: shows the steps without saving anything.
export const readSavedMap = (): SavedMap | null => null;
export const latestTiles = async () => '';
export async function saveMap(center: LngLat, onProgress: (share: number) => void): Promise<SavedMap> {
  for (let i = 1; i <= 9; i++) {
    await new Promise((resolve) => setTimeout(resolve, 120));
    onProgress(i / 9);
  }
  return { tiles: '', center, radiusKm: 5, savedAt: Date.now() };
}
