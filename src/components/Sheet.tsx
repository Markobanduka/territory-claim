import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { themed } from '@/features/settings/darkMode';
import { colors, fonts } from '@/theme';

type Props = {
  visible: boolean;
  /** Left out when the player has to choose one of the buttons. */
  onClose?: () => void;
  children: ReactNode;
};

/** A painted panel that slides up over the map. */
export function Sheet({ visible, onClose, children }: Props) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent statusBarTranslucent navigationBarTranslucent animationType="slide" onRequestClose={() => onClose?.()}>
      <View style={styles.modal}>
        {onClose && <Pressable accessibilityRole="button" accessibilityLabel="Dismiss" style={StyleSheet.absoluteFill} onPress={onClose} />}
        <ScrollView
          style={[styles.panel, { marginTop: insets.top + 24 }]}
          bounces={false}
          contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 24, paddingBottom: Math.max(insets.bottom, 16) + 8 }}>
          <View style={styles.content}>{children}</View>
        </ScrollView>
      </View>
    </Modal>
  );
}

export function SheetText({ title, body, error }: { title?: string; body?: string; error?: string | null }) {
  const styles = useStyles();
  return (
    <>
      {title && <Text accessibilityRole="header" style={styles.title} maxFontSizeMultiplier={1.4}>{title}</Text>}
      {body && <Text style={styles.body}>{body}</Text>}
      {error && <Text role="alert" accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>}
    </>
  );
}

const useStyles = themed((c) => StyleSheet.create({
  modal: { flex: 1, justifyContent: 'flex-end' },
  panel: { flexGrow: 0, flexShrink: 1, backgroundColor: c.panel, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  content: { width: '100%', maxWidth: 440, alignSelf: 'center', gap: 14 },
  title: { fontFamily: fonts.display, fontSize: 28, lineHeight: 33, color: colors.white },
  body: { fontSize: 17, lineHeight: 24, color: colors.onPaintMuted },
  error: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: '#FFE08A' },
}));
