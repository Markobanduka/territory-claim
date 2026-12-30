import { randomUUID } from 'expo-crypto';
import { AppState } from 'react-native';

import { placesNear } from '@/features/places/atlas';
import { isFeedRunning, onReadings, startFeed, stopFeed } from './feed';
import { activeWalk, GUEST, openStore } from './openStore';
import { Recorder } from './walkRecorder';

/** The one recorder, wired to this phone. */
export const recorder = new Recorder({
  startFeed, stopFeed, isFeedRunning, openStore, activeWalk, placesNear,
  isGuest: (playerId) => playerId === GUEST,
  newId: randomUUID,
  isVisible: () => AppState.currentState === 'active',
});

onReadings((points) => recorder.receive(points));
AppState.addEventListener('change', () => recorder.visibilityChanged());
