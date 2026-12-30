import { Text } from 'react-native';

import { GlassCard, useGlass } from '@/features/menu/glass';
import { formatClock } from '@/features/walk/format';
import { syncConfigured } from './api';
import { useOnWifi, useSyncStatus, walksWaiting } from './autoSync';

/** Tells the player whether their progress is safe online. */
export function SyncCard({ playerId, walking }: { playerId: string; walking: boolean }) {
  const glass = useGlass();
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
    <GlassCard title="Your progress online">
      <Text accessibilityLiveRegion="polite" style={phase === 'failed' ? glass.problem : glass.body}>{text}</Text>
    </GlassCard>
  );
}
