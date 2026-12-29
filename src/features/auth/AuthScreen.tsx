import { useEffect, useMemo, useState } from 'react';
import {
  AccessibilityInfo, BackHandler, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput,
  View, useWindowDimensions,
} from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { Mascot } from '@/components/Mascot';
import { colors, fonts } from '@/theme';
import { buildCity } from './cityProjection';
import { AppleLogo, Button, CODE_LENGTH, CodeInput, GoogleLogo } from './controls';
import { PaintedCity } from './PaintedCity';
import { useSession } from './session';
import { AuthError, useSignInFlow, type SocialProvider } from './useSignInFlow';

type Step = 'welcome' | 'email' | 'code';
type Pending = SocialProvider | 'send' | 'verify' | null;

const EDGE = 26; // height of the paint's wavy top edge
// A keyframe fade, not `entering`: that mounts content hidden, which blocks autofocus on web.
const fadeIn = { animationName: { from: { opacity: 0 }, to: { opacity: 1 } }, animationDuration: '200ms' } as const;
const looksLikeEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export function AuthScreen() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { playAsGuest } = useSession();
  const { signInWith, sendEmailCode, verifyEmailCode } = useSignInFlow();
  const [heroHeight, setHeroHeight] = useState(height * 0.5);
  const [step, setStep] = useState<Step>('welcome');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [pending, setPending] = useState<Pending>(null);
  const [error, setError] = useState<string | null>(null);

  const sceneHeight = Math.round(Math.min(height * 0.56, 620));
  const city = useMemo(() => buildCity(width, sceneHeight), [width, sceneHeight]);
  const address = email.trim();

  const goTo = (next: Step) => {
    setError(null);
    setCode('');
    setStep(next);
  };
  const back = () => goTo(step === 'code' ? 'email' : 'welcome');

  useEffect(() => {
    if (step === 'welcome') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!pending) goTo(step === 'code' ? 'email' : 'welcome');
      return true;
    });
    return () => subscription.remove();
  }, [step, pending]);

  const attempt = async (kind: Exclude<Pending, null>, action: () => Promise<void>, next?: Step) => {
    if (pending) return;
    setPending(kind);
    setError(null);
    try {
      await action();
      if (next) goTo(next); // otherwise the new session moves the player on
    } catch (e) {
      const message = e instanceof AuthError ? e.message : 'Something went wrong. Please try again.';
      setError(message);
      if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
      if (kind === 'verify') setCode('');
    } finally {
      setPending(null);
    }
  };

  const social = (provider: SocialProvider) => attempt(provider, () => signInWith(provider));
  const sendCode = () => {
    if (!looksLikeEmail(address)) {
      setError('Enter a full email address, like name@example.com.');
      return;
    }
    attempt('send', () => sendEmailCode(address), 'code');
  };
  // The field stays editable while verifying: locking it would drop focus and the keyboard.
  const changeCode = (next: string) => {
    if (pending) return;
    setCode(next);
    if (error) setError(null);
    if (next.length === CODE_LENGTH) attempt('verify', () => verifyEmailCode(next));
  };

  const typing = step !== 'welcome';
  const mood = error ? 'worried' : 'happy';
  const foxHeight = typing
    ? Math.min(150, heroHeight - insets.top - 8)
    : Math.min(sceneHeight * 0.56, (heroHeight - insets.top) * 0.74);

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.screen}>
      <View style={styles.hero} onLayout={(e) => setHeroHeight(e.nativeEvent.layout.height)}>
        <PaintedCity city={city} width={width} height={sceneHeight} />
        {foxHeight > 60 && (
          <Animated.View
            key={typing ? 'peek' : step}
            entering={FadeInDown.duration(280)}
            style={[styles.fox, { bottom: typing ? EDGE - 12 : sceneHeight - city.foxY - 6 }]}>
            <Mascot
              pose={typing ? 'peek' : 'wave'}
              mood={mood}
              height={foxHeight}
              gaze={step === 'email' ? Math.min(email.length, 26) / 13 - 1 : step === 'code' ? code.length / 3 - 1 : 0}
            />
          </Animated.View>
        )}
        <Svg width={width} height={EDGE + 1} viewBox="0 0 390 27" preserveAspectRatio="none" style={styles.edge}>
          <Path d="M0 14 C34 2 66 4 100 12 C140 21 168 6 206 5 C246 4 262 20 300 18 C336 16 356 4 390 9 V27 H0 Z" fill={colors.paint} />
        </Svg>
      </View>

      <ScrollView
        style={styles.panel}
        bounces={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.panelContent, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
        <Animated.View key={step} style={[styles.step, fadeIn]}>
          {step === 'welcome' && (
            <>
              <Heading title={"Paint your city\non foot"} body="Every new street you walk gets coloured in on your map, and it stays that way." />
              <View style={styles.actions}>
                {Platform.OS !== 'android' && (
                  <Button label="Continue with Apple" icon={<AppleLogo />} onPress={() => social('apple')} busy={pending === 'apple'} disabled={!!pending} />
                )}
                <Button label="Continue with Google" icon={<GoogleLogo />} onPress={() => social('google')} busy={pending === 'google'} disabled={!!pending} />
                <View style={styles.row}>
                  <Button label="Use email" variant="plain" onPress={() => goTo('email')} disabled={!!pending} />
                  <Button label="Play as guest" variant="plain" onPress={playAsGuest} disabled={!!pending} />
                </View>
              </View>
              <ErrorText message={error} />
            </>
          )}

          {step === 'email' && (
            <>
              <Heading title="What’s your email?" body="We’ll send you a 6-digit code. No password needed." />
              <TextInput
                accessibilityLabel="Email address"
                value={email}
                onChangeText={(text) => { setEmail(text); if (error) setError(null); }}
                onSubmitEditing={sendCode}
                editable={!pending}
                autoFocus
                placeholder="name@example.com"
                placeholderTextColor="#666B8C"
                selectionColor={colors.paint}
                inputMode="email"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="send"
                submitBehavior="submit"
                style={[styles.input, !!error && styles.inputInvalid]}
              />
              <ErrorText message={error} />
              <View style={styles.actions}>
                <Button label="Send code" variant="accent" onPress={sendCode} busy={pending === 'send'} />
                <Button label="Back" variant="plain" onPress={back} disabled={!!pending} />
              </View>
            </>
          )}

          {step === 'code' && (
            <>
              <Heading title="Check your inbox" body={`Enter the code we sent to ${address}.`} />
              <CodeInput value={code} onChange={changeCode} invalid={!!error} />
              <Text style={styles.status} accessibilityLiveRegion="polite">{pending === 'verify' ? 'Checking your code…' : pending === 'send' ? 'Sending a new code…' : ''}</Text>
              <ErrorText message={error} />
              <View style={styles.row}>
                <Button label="Change email" variant="plain" onPress={back} disabled={!!pending} />
                <Button label="Send a new code" variant="plain" onPress={sendCode} disabled={!!pending} />
              </View>
            </>
          )}
        </Animated.View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Heading({ title, body }: { title: string; body: string }) {
  return (
    <View style={styles.heading}>
      <Text accessibilityRole="header" style={styles.title} maxFontSizeMultiplier={1.4}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
    </View>
  );
}

function ErrorText({ message }: { message: string | null }) {
  if (!message) return null;
  return <Text accessibilityLiveRegion="polite" role="alert" style={styles.error}>{message}</Text>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paint },
  hero: { flex: 1, minHeight: 96, backgroundColor: colors.sky, overflow: 'hidden' },
  fox: { position: 'absolute', alignSelf: 'center' },
  edge: { position: 'absolute', bottom: -1, left: 0 },
  panel: { flexGrow: 0, flexShrink: 1, backgroundColor: colors.paint },
  panelContent: { paddingHorizontal: 24, paddingTop: 10 },
  step: { width: '100%', maxWidth: 440, alignSelf: 'center', gap: 16 },
  heading: { gap: 8 },
  title: { fontFamily: fonts.display, fontSize: 34, lineHeight: 38, color: colors.white },
  body: { fontSize: 17, lineHeight: 24, color: colors.onPaintMuted },
  actions: { gap: 10 },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  input: {
    minHeight: 56, borderRadius: 16, paddingHorizontal: 18, fontSize: 18,
    color: colors.ink, backgroundColor: colors.white, borderWidth: 3, borderColor: colors.white,
  },
  inputInvalid: { borderColor: '#FF9B8A' },
  status: { fontSize: 15, color: colors.onPaintMuted },
  error: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: '#FFE08A' },
});
