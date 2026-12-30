import { memo, useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { usePalette } from '@/features/settings/darkMode';
import { colors } from '@/theme';
import type { City } from './cityProjection';

const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);

type Props = { city: City; width: number; height: number };

/** The unclaimed paper city, with one walked trail painted into it. Decorative. */
export const PaintedCity = memo(function PaintedCity({ city, width, height }: Props) {
  const c = usePalette();
  const reduced = useReducedMotion();
  const hidden = useSharedValue(reduced ? 0 : 1);

  useEffect(() => {
    if (!reduced) hidden.set(withDelay(250, withTiming(0, { duration: 1100, easing: EASE_IN_OUT })));
  }, [hidden, reduced]);

  // Two opposing translates wipe the paint in from the horizon without any layout work.
  const wipe = useAnimatedStyle(() => ({ transform: [{ translateY: -hidden.get() * height }] }));
  const hold = useAnimatedStyle(() => ({ transform: [{ translateY: hidden.get() * height }] }));

  const size = { width, height };
  const buildings = useMemo(
    () =>
      city.buildings.map((b) => (
        <G key={b.key}>
          {b.walls.map((w) => (
            <Path key={w.d} d={w.d} fill={w.dark ? c.wallDark : c.wallLight} />
          ))}
          <Path d={b.roof} fill={c.roof} />
        </G>
      )),
    [city, c],
  );

  return (
    <View style={[styles.scene, size]} aria-hidden importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Svg {...size} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.sky} />
            <Stop offset="1" stopColor={c.skyLow} />
          </LinearGradient>
        </Defs>
        <Rect width={width} height={city.horizon + 1} fill="url(#sky)" />
        <Circle cx={width * 0.76} cy={city.horizon - 4} r={width * 0.13} fill={c.sun} />
        <Rect y={city.horizon} width={width} height={height - city.horizon} fill={c.street} />
        <Path d={city.blocks} fill={c.block} />
      </Svg>

      <Animated.View style={[styles.wipe, size, wipe]}>
        <Animated.View style={[size, hold]}>
          <Svg {...size}>
            <Defs>
              <ClipPath id="trail">
                <Path d={city.trail} />
              </ClipPath>
            </Defs>
            <Path d={city.trail} fill={c.paint} />
            <Path d={city.blocks} fill={colors.paintLight} clipPath="url(#trail)" />
          </Svg>
        </Animated.View>
      </Animated.View>

      <Svg {...size} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="haze" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.skyLow} stopOpacity="1" />
            <Stop offset="1" stopColor={c.skyLow} stopOpacity="0" />
          </LinearGradient>
        </Defs>
        {buildings}
        <Rect y={city.horizon} width={width} height={(height - city.horizon) * 0.2} fill="url(#haze)" />
        <Ellipse
          cx={width / 2} cy={city.foxY} rx={city.ring.rx * 0.86} ry={city.ring.ry * 0.86}
          fill="none" stroke={colors.white} strokeOpacity={0.75} strokeWidth={2.5}
        />
        <Ellipse cx={width / 2} cy={city.foxY} rx={46} ry={9} fill={colors.ink} opacity={0.35} />
      </Svg>
    </View>
  );
});

export const EDGE = 26; // height of the paint's wavy top edge

/** The wavy top of a painted panel, laid over the bottom of the scene. */
export function PaintEdge({ width }: { width: number }) {
  const c = usePalette();
  return (
    <Svg width={width} height={EDGE + 1} viewBox="0 0 390 27" preserveAspectRatio="none" style={styles.edge}>
      <Path d="M0 14 C34 2 66 4 100 12 C140 21 168 6 206 5 C246 4 262 20 300 18 C336 16 356 4 390 9 V27 H0 Z" fill={c.panel} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  edge: { position: 'absolute', bottom: -1, left: 0 },
  scene: { position: 'absolute', bottom: 0, left: 0, overflow: 'hidden', pointerEvents: 'none' },
  wipe: { position: 'absolute', top: 0, left: 0, overflow: 'hidden' },
});
