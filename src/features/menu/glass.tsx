import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';

/** A group of related things on the see-through panel. */
export function GlassCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 6, padding: 16, borderRadius: 20, backgroundColor: 'rgba(255, 255, 255, 0.55)' },
  title: { fontSize: 17, lineHeight: 22, fontWeight: '700', color: colors.ink },
});

export const glass = StyleSheet.create({
  body: { fontSize: 15, lineHeight: 21, color: colors.ink },
  problem: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: '#A3230F' },
});
