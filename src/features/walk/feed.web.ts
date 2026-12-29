import * as Location from 'expo-location';

import type { RawPoint } from './trace';

// Browser preview: records only while the page is open.
let receiver: (points: RawPoint[]) => void | Promise<void> = () => {};
let watch: Location.LocationSubscription | null = null;
export const onReadings = (next: typeof receiver) => {
  receiver = next;
};
export async function startFeed() {
  watch ??= await Location.watchPositionAsync({ accuracy: Location.Accuracy.BestForNavigation }, ({ timestamp, coords }) =>
    receiver([{ t: Math.round(timestamp), lng: coords.longitude, lat: coords.latitude, accuracy: coords.accuracy ?? 999 }]));
}
export async function stopFeed() {
  watch?.remove();
  watch = null;
}
export const isFeedRunning = async () => watch !== null;
