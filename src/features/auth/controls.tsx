import * as Haptics from 'expo-haptics';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { colors } from '@/theme';

type ButtonProps = {
  label: string;
  onPress: () => void;
  icon?: ReactNode;
  variant?: 'solid' | 'accent' | 'plain';
  busy?: boolean;
  disabled?: boolean;
};

export function Button({ label, onPress, icon, variant = 'solid', busy = false, disabled = false }: ButtonProps) {
  const [pressed, setPressed] = useState(false);
  const plain = variant === 'plain';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy }}
      disabled={disabled || busy}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      onPress={() => {
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress();
      }}>
      <Animated.View
        style={[
          styles.button,
          plain ? styles.plain : variant === 'accent' ? styles.accent : styles.solid,
          disabled && styles.disabled,
          {
            transform: [{ scale: pressed ? 0.97 : 1 }],
            transitionProperty: 'transform',
            transitionDuration: '120ms',
            transitionTimingFunction: 'ease-out',
          },
        ]}>
        {busy ? (
          <ActivityIndicator color={plain ? colors.white : colors.ink} />
        ) : (
          <>
            {icon}
            <Text style={[styles.buttonText, plain && styles.plainText]}>{label}</Text>
          </>
        )}
      </Animated.View>
    </Pressable>
  );
}

export const CODE_LENGTH = 6;

type CodeInputProps = {
  value: string;
  onChange: (code: string) => void;
  invalid: boolean;
};

/** One real text field over six drawn cells, so paste and SMS/email autofill keep working. */
export function CodeInput({ value, onChange, invalid }: CodeInputProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View>
      <View style={styles.cells} aria-hidden importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {Array.from({ length: CODE_LENGTH }, (_, i) => {
          const current = focused && i === Math.min(value.length, CODE_LENGTH - 1);
          return (
            <View key={i} style={[styles.cell, current && styles.cellCurrent, invalid && styles.cellInvalid]}>
              <Text style={styles.digit} maxFontSizeMultiplier={1.4}>{value[i] ?? ''}</Text>
            </View>
          );
        })}
      </View>
      <TextInput
        accessibilityLabel={`${CODE_LENGTH}-digit code`}
        value={value}
        onChangeText={(text) => onChange(text.replace(/\D/g, '').slice(0, CODE_LENGTH))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoFocus
        caretHidden
        inputMode="numeric"
        textContentType="oneTimeCode"
        autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
        style={styles.codeField}
      />
    </View>
  );
}

export function AppleLogo() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24">
      <Path fill="#000" d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
    </Svg>
  );
}

export function GoogleLogo() {
  return (
    <Svg width={20} height={20} viewBox="0 0 48 48">
      <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 54, borderRadius: 16, paddingHorizontal: 20, paddingVertical: 12,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
  },
  solid: { backgroundColor: colors.white },
  accent: { backgroundColor: colors.boot },
  plain: { minHeight: 48 },
  disabled: { opacity: 0.55 },
  buttonText: { fontSize: 17, fontWeight: '600', color: colors.ink, flexShrink: 1, textAlign: 'center' },
  plainText: { color: colors.white },
  cells: { flexDirection: 'row', gap: 8 },
  cell: {
    flex: 1, minHeight: 58, borderRadius: 14, backgroundColor: colors.white,
    alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: colors.white,
  },
  cellCurrent: { borderColor: colors.boot },
  cellInvalid: { borderColor: '#FF9B8A' },
  digit: { fontSize: 26, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'] },
  codeField: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.02, color: 'transparent', fontSize: 16 },
});
