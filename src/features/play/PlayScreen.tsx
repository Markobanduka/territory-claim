import { useEffect } from 'react';
import { View } from 'react-native';

import { useSession } from '@/features/auth/session';
import { LocationScreen } from '@/features/location/LocationScreen';
import { useLocationAccess } from '@/features/location/useLocationAccess';
import { MapScreen } from '@/features/map/MapScreen';
import { usePalette } from '@/features/settings/darkMode';
import { useAutoSync } from '@/features/sync/autoSync';
import { recorder } from '@/features/walk/recorder';

/** Where every player lands: the location question first, then the map. */
export function PlayScreen() {
  const { playerId } = useSession();
  const c = usePalette();
  const { access, asking, declined, turnOn, recheck } = useLocationAccess();

  useEffect(() => {
    if (playerId) recorder.open(playerId);
  }, [playerId]);
  useAutoSync(playerId);

  if (access === 'checking') return <View style={{ flex: 1, backgroundColor: c.skyLow }} />;
  if (access === 'ready') return <MapScreen onLocationLost={recheck} />;
  return <LocationScreen access={access} asking={asking} declined={declined} onTurnOn={turnOn} />;
}
