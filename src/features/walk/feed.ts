import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { PermissionsAndroid, Platform } from 'react-native';

import { colors } from '@/theme';
import type { RawPoint } from './trace';

const TASK = 'record-walk';

type Receiver = (points: RawPoint[]) => void | Promise<void>;
let receiver: Receiver = () => {};
export const onReadings = (next: Receiver) => {
  receiver = next;
};

export const toRawPoint = ({ timestamp, coords }: Location.LocationObject): RawPoint => ({
  t: Math.round(timestamp), lng: coords.longitude, lat: coords.latitude, accuracy: coords.accuracy ?? 999,
});

// At load time, not in a component: Android can start the app in the background just for this.
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
  if (!error && data?.locations?.length) await receiver(data.locations.map(toRawPoint));
});

/** Must be called with the app open. Keeps going with the screen locked until `stopFeed`. */
export async function startFeed() {
  if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
    // Only decides whether the "recording" notification is visible; recording works either way.
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => {});
  }
  await Location.startLocationUpdatesAsync(TASK, {
    accuracy: Location.Accuracy.BestForNavigation,
    timeInterval: 2000,
    distanceInterval: 2,
    activityType: Location.ActivityType.Fitness,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: 'Recording your walk',
      notificationBody: 'Brush is painting the streets you walk.',
      notificationColor: colors.paint,
    },
  });
}

export async function stopFeed() {
  if (await Location.hasStartedLocationUpdatesAsync(TASK)) await Location.stopLocationUpdatesAsync(TASK);
}

export const isFeedRunning = () => Location.hasStartedLocationUpdatesAsync(TASK);
