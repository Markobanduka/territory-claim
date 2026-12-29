import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

export type PlayerPosition = {
  lngLat: [longitude: number, latitude: number];
  /** Radius of uncertainty in metres. */
  accuracy: number;
  walking: boolean;
};

const WALKING_SPEED = 0.5; // m/s
const STILL_AFTER_MS = 4000;

const toPosition = ({ coords }: Location.LocationObject): PlayerPosition => ({
  lngLat: [coords.longitude, coords.latitude],
  accuracy: coords.accuracy ?? 100,
  walking: (coords.speed ?? 0) > WALKING_SPEED,
});

/**
 * Live position while the app is open, for showing the player only. Nothing is stored.
 * Recording walks is separate and will filter and save its own points.
 */
export function usePlayerPosition(onUnavailable: () => void) {
  const [position, setPosition] = useState<PlayerPosition | null>(null);

  useEffect(() => {
    let stopped = false;
    let live = false;
    let subscription: Location.LocationSubscription | undefined;
    let stillTimer: ReturnType<typeof setTimeout> | undefined;

    // A recent fix puts the player on the map straight away while GPS warms up.
    Location.getLastKnownPositionAsync({ maxAge: 2 * 60_000, requiredAccuracy: 100 })
      .then((last) => {
        if (last && !live && !stopped) setPosition({ ...toPosition(last), walking: false });
      })
      .catch(() => {});

    Location.watchPositionAsync(
      { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 },
      (update) => {
        if (stopped) return;
        live = true;
        setPosition(toPosition(update));
        clearTimeout(stillTimer);
        stillTimer = setTimeout(() => setPosition((p) => (p?.walking ? { ...p, walking: false } : p)), STILL_AFTER_MS);
      },
      () => !stopped && onUnavailable(),
    )
      .then((s) => {
        if (stopped) s.remove();
        else subscription = s;
      })
      .catch(() => !stopped && onUnavailable());

    return () => {
      stopped = true;
      clearTimeout(stillTimer);
      subscription?.remove();
    };
  }, [onUnavailable]);

  return position;
}
