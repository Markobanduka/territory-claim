import * as Location from 'expo-location';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { Mascot } from '@/components/Mascot';
import { usePlayerPosition, type PlayerPosition } from '@/features/location/usePlayerPosition';
import { Hideable, MenuButton } from '@/features/menu/MenuButton';
import { usePlaces } from '@/features/places/atlas';
import { PlaceCard } from '@/features/places/PlaceCard';
import { gemShapes } from '@/features/places/places';
import { themed, usePalette } from '@/features/settings/darkMode';
import { squareAt } from '@/features/walk/paint';
import { recorder } from '@/features/walk/recorder';
import { useWalk } from '@/features/walk/useWalk';
import { ScoreChip, WalkControls } from '@/features/walk/WalkControls';
import { colors, fonts } from '@/theme';
import { CityMap, type CityMapRef } from './CityMap';
import type { CameraView } from './followCamera';
import { OfflineMapCard } from './OfflineMapCard';
import { PlayerAvatar } from './PlayerAvatar';
import { useCityCamera } from './useCityCamera';
import { useOfflineMap } from './useOfflineMap';

const PLAYER_AT = 0.64; // how far down the screen the player stands
const ROUGH_FIX_M = 25; // the recorder skips anything vaguer
const SLOW_FIX_MS = 15_000;

const NO_ROUTE: never[] = [];

type Size = { width: number; height: number };

export function MapScreen({ onLocationLost }: { onLocationLost: () => void }) {
  const styles = useStyles();
  const position = usePlayerPosition(onLocationLost);
  const [size, setSize] = useState<Size | null>(null);
  return (
    <View style={styles.screen} onLayout={(e) => setSize(e.nativeEvent.layout)}>
      {position && size ? <City position={position} size={size} /> : <Searching />}
    </View>
  );
}

function City({ position, size }: { position: PlayerPosition; size: Size }) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const map = useRef<CityMapRef>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const feet = { x: size.width / 2, y: size.height * PLAYER_AT };
  const [pickedId, setPickedId] = useState<string | null>(null);
  const onTap = useCallback((x: number, y: number) => {
    map.current?.gemAt(x, y).then(setPickedId, () => {}); // the map starts at the top left, like the screen
  }, []);
  const { view, initialView, show, follow, faceNorth, touch } = useCityCamera(map, position.lngLat, feet, onTap);
  const facing = useFacing();
  const offlineMap = useOfflineMap();
  const [lng, lat] = position.lngLat;

  useEffect(() => follow([lng, lat]), [follow, lng, lat]);

  const live = useWalk((s) => s.live);
  const route = useWalk((s) => s.walk?.route) ?? NO_ROUTE;
  const routeLength = useWalk((s) => s.walk?.route.reduce((n, part) => n + part.length, 0) ?? 0);
  const drawnRoute = useMemo(() => [...route], [route, routeLength]); // the recorder adds to it in place
  const driving = useWalk((s) => s.walk?.driving ?? false);
  const problem = useWalk((s) => s.problem);
  const version = useWalk((s) => s.version);
  const square = squareAt(position.lngLat);
  const [areaX, areaY] = [square.x >> 2, square.y >> 2]; // look again about every 1.5 km
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const settled = useMemo(() => recorder.paintedAround(position.lngLat), [version, areaX, areaY]);

  const places = usePlaces(position.lngLat, !offlineMap.offline, offlineMap.onWifi);
  const finds = useWalk((s) => s.finds);
  const gems = useMemo(() => gemShapes(places, finds, pickedId), [places, finds, pickedId]);

  const onLoad = useCallback(() => {
    setState('ready');
    show(); // the player may have moved while the map was loading
  }, [show]);
  const onError = useCallback(() => setState((s) => (s === 'ready' ? s : 'failed')), []);

  const notice = problem
    ?? (driving
      ? 'That’s faster than walking, so painting is paused.'
      : position.accuracy > ROUGH_FIX_M
        ? 'GPS is weak here. Open sky helps.'
        : state === 'failed'
          ? 'The map couldn’t load. Check your internet connection.'
          : offlineMap.offline && !offlineMap.saved
            ? 'No internet. Parts of the map may be missing.'
            : null);

  return (
    <>
      {/* Taller than the screen so its centre, where the camera looks, lands on the player's feet. */}
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: feet.y * 2 }}>
        <CityMap ref={map} initialView={initialView} tiles={offlineMap.tiles} settled={settled} live={live} route={drawnRoute} gems={gems} onLoad={onLoad} onError={onError} />
      </View>
      <Sky width={size.width} height={size.height * 0.34} />
      <View
        style={StyleSheet.absoluteFill}
        accessible
        accessibilityRole="image"
        accessibilityLabel="Map centred on you. Drag to turn it, pinch to zoom, tap a gem to read about it."
        {...touch}
      />
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: feet.y }}>
        <PlayerAvatar view={view} facing={facing} walking={position.walking} />
      </View>

      <MenuButton style={{ top: insets.top + 12, left: 16 }} onToggle={setMenuOpen} offlineMap={<OfflineMapCard map={offlineMap} spot={position.lngLat} />} />
      <Hideable hidden={menuOpen} style={[styles.score, { top: insets.top + 12 }]}><View pointerEvents="none"><ScoreChip /></View></Hideable>
      <Compass view={view} onPress={faceNorth} style={{ top: insets.top + 12, right: 16 }} />
      <Hideable hidden={menuOpen} style={[styles.messages, { top: insets.top + 84 }]}>
        {notice && <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}
        {(!driving || pickedId) && <PlaceCard spot={position.lngLat} places={places} finds={finds} pickedId={pickedId} onUnpick={() => setPickedId(null)} />}
      </Hideable>
      <Hideable hidden={menuOpen} style={[styles.bottom, { paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.credits}>
          <Credit label="© OpenMapTiles" url="https://www.openmaptiles.org/" />
          <Credit label="© OpenStreetMap" url="https://www.openstreetmap.org/copyright" />
        </View>
        <WalkControls />
      </Hideable>
    </>
  );
}

/** Which way the phone points. Phones without a compass simply show no beam. */
function useFacing() {
  const facing = useSharedValue<number | null>(null);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let stopped = false;
    let subscription: Location.LocationSubscription | undefined;
    Location.watchHeadingAsync(({ trueHeading, magHeading }) => facing.set(trueHeading >= 0 ? trueHeading : magHeading))
      .then((s) => {
        if (stopped) s.remove();
        else subscription = s;
      })
      .catch(() => {});
    return () => {
      stopped = true;
      subscription?.remove();
    };
  }, [facing]);
  return facing;
}

function Searching() {
  const styles = useStyles();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_FIX_MS);
    return () => clearTimeout(timer);
  }, []);
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.searching}>
      <Mascot pose="stand" height={180} />
      <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.searchingTitle}>Finding you…</Text>
      <Text style={styles.searchingBody}>{slow ? 'This works best outside, away from tall buildings.' : ' '}</Text>
      <MenuButton style={{ top: insets.top + 12, left: 16 }} />
    </View>
  );
}

/** Hides the far edge of the map behind a warm haze, so the city seems to run to the horizon. */
function Sky({ width, height }: Size) {
  const styles = useStyles();
  const c = usePalette();
  return (
    <View pointerEvents="none" style={styles.sky}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="map-sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.sky} />
            <Stop offset="0.42" stopColor={c.skyLow} />
            <Stop offset="0.6" stopColor={c.skyLow} stopOpacity={0.85} />
            <Stop offset="1" stopColor={c.skyLow} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width={width} height={height} fill="url(#map-sky)" />
      </Svg>
    </View>
  );
}

function Compass({ view, onPress, style }: { view: SharedValue<CameraView>; onPress: () => void; style: object }) {
  const styles = useStyles();
  const c = usePalette();
  const needle = useAnimatedStyle(() => ({ transform: [{ rotate: `${-view.get().bearing}deg` }] }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Face north"
      onPress={onPress}
      style={({ pressed }) => [styles.compass, style, pressed && { transform: [{ scale: 0.94 }] }]}>
      <Animated.View style={needle}>
        <Svg width={38} height={38} viewBox="0 0 32 32">
          <Path d="M16 3 L22 16 H10 Z" fill={colors.fox} />
          <Path d="M16 29 L22 16 H10 Z" fill={c.needle} />
        </Svg>
      </Animated.View>
    </Pressable>
  );
}

function Credit({ label, url }: { label: string; url: string }) {
  const styles = useStyles();
  return (
    <Text accessibilityRole="link" onPress={() => Linking.openURL(url).catch(() => {})} suppressHighlighting style={styles.credit}>
      {label}
    </Text>
  );
}

const useStyles = themed((c) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.block, overflow: 'hidden' },
  sky: { position: 'absolute', top: 0, left: 0 },
  compass: {
    position: 'absolute', width: 56, height: 56, borderRadius: 28, backgroundColor: c.surface,
    alignItems: 'center', justifyContent: 'center',
  },
  messages: { position: 'absolute', left: 16, right: 16, alignItems: 'center', gap: 10 },
  notice: {
    paddingHorizontal: 16, paddingVertical: 10, borderRadius: 14, overflow: 'hidden',
    backgroundColor: c.notice, color: colors.white, fontSize: 15, lineHeight: 20, textAlign: 'center',
  },
  score: { position: 'absolute', left: 80, right: 80, alignItems: 'center' },
  bottom: { position: 'absolute', left: 16, right: 16, bottom: 0 },
  credits: { flexDirection: 'row', alignSelf: 'flex-end', gap: 10 },
  credit: { fontSize: 11, lineHeight: 16, paddingVertical: 6, color: c.text, opacity: 0.75 },
  searching: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24, backgroundColor: c.skyLow },
  searchingTitle: { fontFamily: fonts.display, fontSize: 28, lineHeight: 33, color: c.text, marginTop: 12 },
  searchingBody: { fontSize: 17, lineHeight: 24, color: c.text, textAlign: 'center' },
}));
