import { NetworkStateType, useNetworkState } from 'expo-network';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { LngLat } from './followCamera';
import { latestTiles, readSavedMap, saveMap } from './offlineMap';

export type OfflineMap = ReturnType<typeof useOfflineMap>;

/**
 * Which version of the map to show, and the area saved for walks without internet. A saved area
 * only works with the version it was saved from, so on Wi-Fi it is refreshed when a new one is out.
 */
export function useOfflineMap() {
  const [saved, setSaved] = useState(readSavedMap);
  const [tiles, setTiles] = useState(saved?.tiles || null);
  const [progress, setProgress] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const { type, isConnected, isInternetReachable } = useNetworkState();
  const offline = isConnected === false || isInternetReachable === false; // both undefined until first read
  const onWifi = type === NetworkStateType.WIFI && !offline;

  const onMobileData = type === NetworkStateType.CELLULAR && !offline;

  const save = useCallback(async (center: LngLat) => {
    if (busy.current) return;
    busy.current = true;
    setFailed(false);
    setProgress(0);
    try {
      const next = await saveMap(center, setProgress);
      setSaved(next);
      setTiles(next.tiles || null);
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
      setProgress(null);
    }
  }, []);

  useEffect(() => {
    if (!saved || !type || offline) return;
    let stopped = false;
    latestTiles()
      .then((latest) => {
        if (stopped || latest === saved.tiles) return;
        if (onWifi) save(saved.center);
        else setTiles(latest); // online anyway, and old versions are taken down in time
      })
      .catch(() => {});
    return () => {
      stopped = true;
    };
  }, [saved, type, offline, onWifi, save]);

  return { tiles, saved, progress, failed, offline, onWifi, onMobileData, save };
}
