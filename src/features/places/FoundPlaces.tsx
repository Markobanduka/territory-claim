import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { themed } from '@/features/settings/darkMode';
import { formatDate } from '@/features/walk/format';
import { useWalk } from '@/features/walk/useWalk';
import { storyOf } from './atlas';
import { Gem } from './Gem';
import { Story } from './PlaceCard';
import { gemsIn, kindInfo, type Find } from './places';

/** Everything the player has collected, newest first. */
export function FoundPlaces() {
  const styles = useStyles();
  const finds = useWalk((s) => s.finds);
  if (!finds.length) {
    return (
      <View style={styles.row}>
        <Text style={styles.name}>Nothing here yet</Text>
        <Text style={styles.meta}>Walk close to a gem on the map. Museums, statues, parks and other landmarks each have one.</Text>
      </View>
    );
  }
  return (
    <>
      <Text style={styles.total}>{finds.length} {finds.length === 1 ? 'place' : 'places'}, {gemsIn(finds)} gems</Text>
      <View style={styles.list}>{finds.map((find) => <Found key={find.id} find={find} />)}</View>
    </>
  );
}

function Found({ find }: { find: Find }) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const story = find.about ? find : storyOf(find.id, find.at); // it may have arrived after the walk
  const about = story?.about;
  return (
    <Pressable
      disabled={!about}
      accessibilityRole={about ? 'button' : undefined}
      accessibilityState={about ? { expanded: open } : undefined}
      onPress={() => setOpen(!open)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.head}>
        <Gem size={28} />
        <View style={styles.names}>
          <Text style={styles.name}>{find.name}</Text>
          <Text style={styles.meta}>{kindInfo(find.kind).label} · {find.gems} gems · {formatDate(find.foundAt)}</Text>
          {about && !open && <Text style={styles.more}>Read about it</Text>}
        </View>
      </View>
      {about && open && <Story about={about} page={story?.page} />}
    </Pressable>
  );
}

const useStyles = themed((c) => StyleSheet.create({
  total: { fontSize: 17, lineHeight: 22, fontWeight: '700', color: c.paintText },
  list: { gap: 8 },
  row: { gap: 8, padding: 14, borderRadius: 18, backgroundColor: c.glassCard },
  head: { flexDirection: 'row', gap: 12 },
  names: { flex: 1, gap: 2 },
  name: { fontSize: 17, lineHeight: 22, fontWeight: '700', color: c.text },
  meta: { fontSize: 14, lineHeight: 19, color: c.text },
  more: { fontSize: 14, lineHeight: 19, color: c.paintText, textDecorationLine: 'underline' },
  pressed: { opacity: 0.6 },
}));
