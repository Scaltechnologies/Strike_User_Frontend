import { memo, useCallback } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ManropeWeights } from '@/constants/theme';
import { tapSelect } from '@/utils/haptics';
import { C } from './theme';
import type { MenuCategory } from '@/types/store';

interface Props {
  categories: MenuCategory[];
  selectedId: number | null; // null = "All"
  onSelect: (id: number | null) => void;
}

function Chip({ label, count, active, onPress }: { label: string; count: number; active: boolean; onPress: () => void }) {
  const body = (
    <>
      <Text style={[styles.label, active && styles.labelActive]} numberOfLines={1}>{label}</Text>
      <Text style={[styles.count, active && styles.countActive]}>{count}</Text>
    </>
  );
  return (
    <Pressable onPress={() => { tapSelect(); onPress(); }}>
      {active ? (
        <LinearGradient colors={['#FF7A45', '#D63527']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.tab}>
          {body}
        </LinearGradient>
      ) : (
        <View style={[styles.tab, styles.tabIdle]}>{body}</View>
      )}
    </Pressable>
  );
}

export const CategoryTabs = memo(function CategoryTabs({ categories, selectedId, onSelect }: Props) {
  const selectAll = useCallback(() => onSelect(null), [onSelect]);
  // Never offer a category with nothing in it.
  const withItems = categories.filter((c) => c.items.length > 0);
  if (withItems.length === 0) return null;
  const total = withItems.reduce((n, c) => n + c.items.length, 0);

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <Chip label="All" count={total} active={selectedId === null} onPress={selectAll} />
        {withItems.map((cat) => (
          <Chip key={cat.id} label={cat.name} count={cat.items.length} active={selectedId === cat.id} onPress={() => onSelect(cat.id)} />
        ))}
      </ScrollView>
    </View>
  );
});

const styles = StyleSheet.create({
  container: { backgroundColor: C.bg },
  scroll: { paddingHorizontal: 16, paddingVertical: 6, gap: 8 },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    height: 36,
    borderRadius: 18,
  },
  tabIdle: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.border },
  label: { fontSize: 13, fontFamily: ManropeWeights.semiBold, color: C.secondary },
  labelActive: { color: '#FFFFFF', fontFamily: ManropeWeights.bold },
  count: { fontSize: 11, fontFamily: ManropeWeights.bold, color: C.muted },
  countActive: { color: 'rgba(255,255,255,0.85)' },
});
