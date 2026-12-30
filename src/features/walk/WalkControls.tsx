import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Mascot } from '@/components/Mascot';
import { Sheet, SheetText } from '@/components/Sheet';
import { Button } from '@/features/auth/controls';
import { Gem } from '@/features/places/Gem';
import { gemsIn, type Find } from '@/features/places/places';
import { themed } from '@/features/settings/darkMode';
import { colors, fonts } from '@/theme';
import { formatArea, formatClock, formatDistance, formatPoints, formatTime } from './format';
import { pointsFor } from './paint';
import { recorder } from './recorder';
import { useWalk } from './useWalk';

/** Lifetime points, from painted ground, and lifetime distance, from every walk. */
export function ScoreChip() {
  const styles = useStyles();
  const totalM2 = useWalk((s) => s.totalM2);
  const totalMetres = useWalk((s) => s.totalMetres);
  const points = pointsFor(totalM2);
  return (
    <View accessible accessibilityLabel={`${points} points, ${formatDistance(totalMetres)} walked in total`} style={styles.chip}>
      <Text style={styles.chipPoints} maxFontSizeMultiplier={1.3}>{formatPoints(points)} {points === 1 ? 'point' : 'points'}</Text>
      <Text style={styles.chipDistance} maxFontSizeMultiplier={1.3}>{formatDistance(totalMetres)} walked</Text>
    </View>
  );
}

export function WalkControls() {
  const styles = useStyles();
  const phase = useWalk((s) => s.phase);
  const walk = useWalk((s) => s.walk);
  const summary = useWalk((s) => s.summary);
  const problem = useWalk((s) => s.problem);
  const recording = phase === 'recording' || phase === 'stopping';

  return (
    <>
      {recording && walk ? (
        <View style={styles.panel}>
          <View style={styles.stats}>
            <Timer since={walk.startedAt} />
            <Stat label="Distance" value={formatDistance(walk.metres)} />
            <Stat label="New points" value={formatPoints(walk.points)} />
          </View>
          <Button label="Finish walk" onPress={() => recorder.stop()} busy={phase === 'stopping'} />
        </View>
      ) : (
        <Button label="Start walk" variant="accent" onPress={() => recorder.start()} busy={phase === 'starting'} />
      )}

      <Sheet visible={phase === 'interrupted'}>
        <SheetText
          title="Your walk was cut off"
          body={walk?.lastReadingAt
            ? `Everything up to ${formatClock(walk.lastReadingAt)} is saved. Do you want to carry on or finish it?`
            : 'Do you want to carry on or finish it?'}
          error={problem}
        />
        <Button label="Carry on walking" variant="accent" onPress={() => recorder.resume()} />
        <Button label="Finish walk" variant="plain" onPress={() => recorder.stop()} />
      </Sheet>

      <Sheet visible={summary !== null} onClose={() => recorder.dismissSummary()}>
        {summary && (
          <>
            <View style={styles.cheer}><Mascot pose="cheer" height={150} /></View>
            <SheetText
              title={summary.points > 0 ? `${formatPoints(summary.points)} new ${summary.points === 1 ? 'point' : 'points'}!` : 'No new ground this time'}
              body={summary.points > 0
                ? `You painted ${formatArea(summary.areaM2)} you’d never covered before.`
                : 'You’ve already painted these streets. Try one you haven’t walked yet.'}
            />
            <View style={styles.stats}>
              <Stat label="Time" value={formatTime((summary.endedAt ?? summary.startedAt) - summary.startedAt)} />
              <Stat label="Distance" value={formatDistance(summary.metres)} />
            </View>
            {summary.found.length > 0 && <Found finds={summary.found} />}
            <Button label="Back to the map" variant="accent" onPress={() => recorder.dismissSummary()} />
          </>
        )}
      </Sheet>
    </>
  );
}

const LISTED = 5;

function Found({ finds }: { finds: Find[] }) {
  const styles = useStyles();
  return (
    <View style={styles.found}>
      <Text style={styles.foundTitle}>{gemsIn(finds)} gems from {finds.length} {finds.length === 1 ? 'place' : 'places'}</Text>
      {finds.slice(0, LISTED).map((f) => (
        <View key={f.id} style={styles.foundRow}>
          <Gem size={22} />
          <Text style={styles.foundName} numberOfLines={2}>{f.name}</Text>
          <Text style={styles.foundGems}>{f.gems}</Text>
        </View>
      ))}
      {finds.length > LISTED && <Text style={styles.label}>And {finds.length - LISTED} more, listed under About me.</Text>}
    </View>
  );
}

function Timer({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <Stat label="Time" value={formatTime(now - since)} />;
}

function Stat({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={styles.stat}>
      <Text style={styles.value} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>{value}</Text>
      <Text style={styles.label} maxFontSizeMultiplier={1.3}>{label}</Text>
    </View>
  );
}

const useStyles = themed((c) => StyleSheet.create({
  chip: { alignItems: 'center', justifyContent: 'center', minHeight: 56, paddingHorizontal: 18, borderRadius: 28, backgroundColor: c.surface },
  chipPoints: { fontFamily: fonts.display, fontSize: 19, lineHeight: 23, color: c.paintText },
  chipDistance: { fontSize: 13, lineHeight: 17, color: c.text, fontVariant: ['tabular-nums'] },
  panel: { gap: 14, padding: 16, borderRadius: 28, backgroundColor: c.panel },
  stats: { flexDirection: 'row', gap: 12 },
  stat: { flex: 1 },
  value: { fontSize: 24, lineHeight: 30, fontWeight: '700', color: colors.white, fontVariant: ['tabular-nums'] },
  label: { fontSize: 14, lineHeight: 19, color: colors.onPaintMuted },
  found: { gap: 8, paddingTop: 4 },
  foundTitle: { fontSize: 17, lineHeight: 22, fontWeight: '700', color: colors.white },
  foundRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  foundName: { flex: 1, fontSize: 16, lineHeight: 21, color: colors.white },
  foundGems: { fontSize: 16, lineHeight: 21, fontWeight: '700', color: colors.white, fontVariant: ['tabular-nums'] },
  // Brush's paint-dipped tail would vanish against the panel.
  cheer: { alignSelf: 'center', alignItems: 'center', width: 190, height: 178, paddingTop: 16, borderRadius: 28, backgroundColor: colors.sky },
}));
