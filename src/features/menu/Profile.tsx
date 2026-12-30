import { useUser } from '@clerk/expo';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { Mascot } from '@/components/Mascot';
import { useSession } from '@/features/auth/session';
import { gemsIn } from '@/features/places/places';
import { themed } from '@/features/settings/darkMode';
import { formatArea, formatKm, formatPoints } from '@/features/walk/format';
import { pointsFor } from '@/features/walk/paint';
import { recorder } from '@/features/walk/recorder';
import { useWalk } from '@/features/walk/useWalk';
import { colors } from '@/theme';

/** Who is playing and everything they've walked. */
export function Profile() {
  return (
    <>
      <Player />
      <Totals />
    </>
  );
}

function Player() {
  const styles = useStyles();
  const { status } = useSession();
  const { user } = useUser();
  const name = status === 'guest' ? 'Guest' : user?.fullName?.replace(/\s+/g, ' ').trim() || user?.primaryEmailAddress?.emailAddress || 'Your account';
  return (
    <View style={styles.player}>
      <View style={styles.portrait}><Face height={40} style={styles.portraitFace} /></View>
      <Text style={styles.name} numberOfLines={2} maxFontSizeMultiplier={1.4}>{name}</Text>
    </View>
  );
}

function Totals() {
  const styles = useStyles();
  const metres = useWalk((s) => s.totalMetres);
  const area = useWalk((s) => s.totalM2);
  const finds = useWalk((s) => s.finds);
  return (
    <View style={styles.totals}>
      <Total label="Walked today" value={formatKm(recorder.metresToday())} />
      <Total label="Walked in total" value={formatKm(metres)} />
      <Total label="Points earned" value={formatPoints(pointsFor(area))} />
      <Total label="Painted in total" value={formatArea(area)} />
      <Total label="Gems" value={formatPoints(gemsIn(finds))} />
    </View>
  );
}

function Total({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={styles.total}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

export const Face = ({ height, style }: { height: number; style: ViewStyle }) => (
  <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden style={style}>
    <Mascot pose="peek" height={height} />
  </View>
);

const useStyles = themed((c) => StyleSheet.create({
  player: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  portrait: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.sky, overflow: 'hidden' },
  portraitFace: { position: 'absolute', bottom: -2, left: 0, right: 0, alignItems: 'center' },
  name: { flex: 1, fontSize: 18, lineHeight: 24, fontWeight: '700', color: c.text },
  totals: { paddingHorizontal: 16, paddingVertical: 6, borderRadius: 20, backgroundColor: c.glassCard },
  total: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 12, paddingVertical: 10 },
  label: { fontSize: 16, lineHeight: 22, color: c.text },
  value: { fontSize: 19, lineHeight: 24, fontWeight: '700', color: c.paintText, fontVariant: ['tabular-nums'] },
}));
