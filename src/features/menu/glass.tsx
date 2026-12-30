import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { themed } from '@/features/settings/darkMode';

/** A group of related things on the see-through panel. */
export function GlassCard({ title, children }: { title: string; children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {children}
    </View>
  );
}

const useStyles = themed((c) => StyleSheet.create({
  card: { gap: 6, padding: 16, borderRadius: 20, backgroundColor: c.glassCard },
  title: { fontSize: 17, lineHeight: 22, fontWeight: '700', color: c.text },
}));

export const useGlass = themed((c) => StyleSheet.create({
  body: { fontSize: 15, lineHeight: 21, color: c.text },
  problem: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: c.problem },
}));
