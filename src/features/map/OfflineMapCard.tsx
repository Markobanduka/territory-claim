import { Text } from 'react-native';

import { Button } from '@/features/auth/controls';
import { GlassCard, useGlass } from '@/features/menu/glass';
import type { LngLat } from './followCamera';
import type { OfflineMap } from './useOfflineMap';

/** Saves the streets around the player, so walks don't need mobile data. */
export function OfflineMapCard({ map, spot }: { map: OfflineMap; spot: LngLat }) {
  const glass = useGlass();
  const { saved, progress, failed, offline, onMobileData, save } = map;
  const saving = progress !== null;
  const status = failed
    ? 'The map couldn’t be saved. Check your connection and try again.'
    : saving
      ? `Saving the map… ${Math.round(progress * 100)}%`
      : saved
        ? `Saved for about ${Math.round(saved.radiusKm)} km around where you saved it.`
        : 'Save the streets around you and you won’t need mobile data on your walks.';
  return (
    <GlassCard title={saved ? 'Your streets are saved' : 'Save your streets'}>
      <Text accessibilityLiveRegion="polite" style={failed ? glass.problem : glass.body}>{status}</Text>
      {(offline || onMobileData) && !saving && <Text style={glass.body}>{offline ? 'Connect to Wi-Fi to save it.' : 'You’re on mobile data. This uses a few megabytes.'}</Text>}
      <Button label={saved ? 'Save here instead' : 'Save map around me'} onPress={() => save(spot)} busy={saving} disabled={offline} />
    </GlassCard>
  );
}
