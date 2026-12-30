import { StyleSheet, Switch, Text, View } from 'react-native';

import { colors } from '@/theme';
import { setDarkMode, themed, useDarkMode } from './darkMode';

export function Settings() {
  const dark = useDarkMode();
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <Text style={styles.label}>Dark mode</Text>
      <Switch
        accessibilityLabel="Dark mode"
        value={dark}
        onValueChange={setDarkMode}
        trackColor={{ false: '#8A8FAE', true: colors.paintLight }}
        thumbColor={colors.white}
        ios_backgroundColor="#8A8FAE"
      />
    </View>
  );
}

const useStyles = themed((c) => StyleSheet.create({
  row: {
    minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12,
    paddingHorizontal: 16, paddingVertical: 10, borderRadius: 18, backgroundColor: c.glassCard,
  },
  label: { flexShrink: 1, fontSize: 17, lineHeight: 22, fontWeight: '600', color: c.text },
}));
