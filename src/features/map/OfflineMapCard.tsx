import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/features/auth/controls';
import { colors } from '@/theme';
import type { LngLat } from './followCamera';
import type { OfflineMap } from './useOfflineMap';

/** Saves the streets around the player, so walks don't need mobile data. */
export function OfflineMapCard({ map, spot }: { map: OfflineMap; spot: LngLat }) {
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
    <View style={styles.card}>
      <Text style={styles.title}>Map without internet</Text>
      <Text accessibilityLiveRegion="polite" style={[styles.body, failed && styles.failed]}>{status}</Text>
      {(offline || onMobileData) && !saving && <Text style={styles.body}>{offline ? 'Connect to Wi-Fi to save it.' : 'You’re on mobile data. This uses a few megabytes.'}</Text>}
      <Button label={saved ? 'Save here instead' : 'Save map around me'} onPress={() => save(spot)} busy={saving} disabled={offline} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8, padding: 16, borderRadius: 20, backgroundColor: colors.paintDeep },
  title: { fontSize: 17, lineHeight: 22, fontWeight: '700', color: colors.white },
  body: { fontSize: 15, lineHeight: 21, color: colors.onPaintMuted, marginBottom: 4 },
  failed: { fontWeight: '600', color: '#FFE08A' },
});
