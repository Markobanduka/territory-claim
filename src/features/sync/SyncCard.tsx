import { StyleSheet, Text, View } from 'react-native';

import { formatClock } from '@/features/walk/format';
import { colors } from '@/theme';
import { syncConfigured } from './api';
import { useOnWifi, useSyncStatus, walksWaiting } from './autoSync';

/** Tells the player whether their progress is safe online. */
export function SyncCard({ playerId, walking }: { playerId: string; walking: boolean }) {
  const { phase, savedAt } = useSyncStatus();
  const onWifi = useOnWifi();
  if (!syncConfigured) return null;

  const waiting = walksWaiting(playerId);
  const onPhone = waiting === 1 ? '1 walk is only on this phone.' : `${waiting} walks are only on this phone.`;
  const text = phase === 'saving'
    ? 'Saving your walks…'
    : phase === 'failed'
      ? 'We couldn’t save online just now. Your walks are safe on this phone, and we’ll keep trying.'
      : waiting > 0
        ? `${onPhone} ${walking ? 'We’ll save online after this walk, on Wi-Fi.' : 'Open the app on Wi-Fi to save online.'}`
        : savedAt
          ? `Everything is saved online. Last checked at ${formatClock(savedAt)}.`
          : onWifi
            ? 'Checking your progress…'
            : 'Your progress is checked when you’re on Wi-Fi.';
  return (
    <View style={styles.card}>
      <Text style={styles.title}>Your progress online</Text>
      <Text accessibilityLiveRegion="polite" style={[styles.body, phase === 'failed' && styles.failed]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8, padding: 16, borderRadius: 20, backgroundColor: colors.paintDeep },
  title: { fontSize: 17, lineHeight: 22, fontWeight: '700', color: colors.white },
  body: { fontSize: 15, lineHeight: 21, color: colors.onPaintMuted },
  failed: { fontWeight: '600', color: '#FFE08A' },
});
