import { View } from 'react-native';

import { LocationScreen } from '@/features/location/LocationScreen';
import { useLocationAccess } from '@/features/location/useLocationAccess';
import { MapScreen } from '@/features/map/MapScreen';
import { colors } from '@/theme';

/** Where every player lands: the location question first, then the map. */
export function PlayScreen() {
  const { access, asking, declined, turnOn, recheck } = useLocationAccess();
  if (access === 'checking') return <View style={{ flex: 1, backgroundColor: colors.skyLow }} />;
  if (access === 'ready') return <MapScreen onLocationLost={recheck} />;
  return <LocationScreen access={access} asking={asking} declined={declined} onTurnOn={turnOn} />;
}
