import { Pressable, StyleSheet, Text } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { themed, usePalette } from '@/features/settings/darkMode';

/** Leads to another page of the side panel. */
export function Row({ label, onPress }: { label: string; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Text style={styles.text}>{label}</Text>
      <Chevron />
    </Pressable>
  );
}

export const Chevron = ({ back = false }: { back?: boolean }) => (
  <Svg width={22} height={22} viewBox="0 0 24 24">
    <Path d={back ? 'M15 5 L8 12 L15 19' : 'M9 5 L16 12 L9 19'} fill="none" stroke={usePalette().text} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

const useStyles = themed((c) => StyleSheet.create({
  row: {
    minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12,
    paddingHorizontal: 16, paddingVertical: 12, borderRadius: 18, backgroundColor: c.glassCard,
  },
  text: { flexShrink: 1, fontSize: 17, lineHeight: 22, fontWeight: '600', color: c.text },
  pressed: { opacity: 0.6 },
}));
