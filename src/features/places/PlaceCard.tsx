import { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Button } from '@/features/auth/controls';
import type { LngLat } from '@/features/map/followCamera';
import { themed, usePalette } from '@/features/settings/darkMode';
import { formatDate, formatDistance } from '@/features/walk/format';
import { recorder } from '@/features/walk/recorder';
import { useWalk } from '@/features/walk/useWalk';
import { Gem } from './Gem';
import { distanceTo, kindInfo, reachOf, type Find, type Place } from './places';

const SEEN_FROM_M = 70; // beyond the distance it can be collected from
const THANKS_MS = 3500;

type Props = {
  spot: LngLat;
  places: Place[];
  finds: Find[];
  /** A gem the player tapped, near or far. Shown instead of what they're coming up to. */
  pickedId: string | null;
  onUnpick: () => void;
};

/** A place's name, its story, and its gems once the player is there. */
export function PlaceCard({ spot, places, finds, pickedId, onUnpick }: Props) {
  const styles = useStyles();
  const c = usePalette();
  const lines = useWindowDimensions().height < 720 ? 2 : 4; // keeps Brush in view on small phones
  const recording = useWalk((s) => s.phase === 'recording');
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [taken, setTaken] = useState<Place | null>(null);
  useEffect(() => {
    if (!taken) return;
    const timer = setTimeout(() => setTaken(null), THANKS_MS);
    return () => clearTimeout(timer);
  }, [taken]);

  const near = useMemo(() => {
    const skip = new Set([...finds.map((f) => f.id), ...closed]);
    let best: { place: Place; away: number } | null = null; // metres still to walk; 0 or less is close enough
    for (const place of places) {
      const away = distanceTo(place, spot) - reachOf(place);
      if (away <= SEEN_FROM_M && away < (best?.away ?? Infinity) && !skip.has(place.id)) best = { place, away };
    }
    return best;
  }, [places, finds, closed, spot]);

  const picked = pickedId ? places.find((p) => p.id === pickedId) : undefined;
  const place = taken ?? picked ?? near?.place;
  if (!place) return null;
  const { label, gems } = kindInfo(place.kind);
  const away = distanceTo(place, spot) - reachOf(place);
  const found = finds.find((f) => f.id === place.id);
  const here = !found && away <= 0;
  const close = () => {
    if (away <= SEEN_FROM_M) setClosed(new Set([...closed, place.id])); // or it would come straight back
    onUnpick();
  };
  const detail = taken ? `${gems} gems collected!`
    : found ? `${label} · collected ${formatDate(found.foundAt)}`
    : here ? label
    : `${label} · ${gems} gems · ${formatDistance(Math.max(10, Math.ceil(away / 10) * 10))} to go`;
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Gem size={34} faded={!taken && found !== undefined} />
        <View style={styles.names} accessible accessibilityLiveRegion="polite">
          <Text style={styles.name} numberOfLines={2} maxFontSizeMultiplier={1.4}>{place.name}</Text>
          <Text style={styles.kind} maxFontSizeMultiplier={1.4}>{detail}</Text>
        </View>
        {!taken && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Hide ${place.name}`}
            hitSlop={6}
            onPress={close}
            style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
            <Svg width={18} height={18} viewBox="0 0 24 24"><Path d="M5 5 L19 19 M19 5 L5 19" stroke={c.text} strokeWidth={3} strokeLinecap="round" /></Svg>
          </Pressable>
        )}
      </View>
      {!taken && place.about && <Story about={place.about} page={place.page} lines={lines} />}
      {!taken && here && (recording
        ? (
          <Button
            label={`Collect ${gems} gems`}
            variant="accent"
            onPress={() => {
              recorder.collect(place);
              setTaken(place);
              onUnpick();
            }}
          />
        )
        : <Text style={styles.hint}>Start a walk to collect {gems} gems.</Text>)}
    </View>
  );
}

export function Story({ about, page, lines }: { about: string; page?: number | null; lines?: number }) {
  const styles = useStyles();
  return (
    <View>
      <Text style={styles.about} numberOfLines={lines}>{about}</Text>
      {page != null && (
        <Text accessibilityRole="link" suppressHighlighting onPress={() => Linking.openURL(`https://en.wikipedia.org/?curid=${page}`).catch(() => {})} style={styles.source}>
          From Wikipedia
        </Text>
      )}
    </View>
  );
}

const useStyles = themed((c) => StyleSheet.create({
  card: { width: '100%', maxWidth: 440, alignSelf: 'center', gap: 10, padding: 14, borderRadius: 24, backgroundColor: c.surface },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  names: { flex: 1 },
  name: { fontSize: 18, lineHeight: 23, fontWeight: '700', color: c.text },
  kind: { fontSize: 15, lineHeight: 20, color: c.text },
  close: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  about: { fontSize: 15, lineHeight: 21, color: c.text },
  source: { alignSelf: 'flex-start', paddingVertical: 6, fontSize: 13, lineHeight: 18, color: c.paintText, textDecorationLine: 'underline' },
  hint: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: c.paintText },
}));
