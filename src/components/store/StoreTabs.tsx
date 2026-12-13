// "Cards" / "Menu" switcher — a segmented pill whose active side is filled
// with the brand gradient and slides across when switched. Optional counts.

import { memo, useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { BookOpen, CreditCard } from 'lucide-react-native';
import { ManropeWeights } from '@/constants/theme';
import { tapSelect } from '@/utils/haptics';
import { C } from './theme';

export type StoreTab = 'cards' | 'menu';

interface Props {
  active: StoreTab;
  onChange: (tab: StoreTab) => void;
  cardsCount?: number;
  menuCount?: number;
}

export const StoreTabs = memo(function StoreTabs({ active, onChange, cardsCount, menuCount }: Props) {
  const [width, setWidth] = useState(0);
  const [x] = useState(() => new Animated.Value(active === 'cards' ? 0 : 1));

  useEffect(() => {
    Animated.timing(x, {
      toValue: active === 'cards' ? 0 : 1,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [active, x]);

  const half = width / 2;
  const translateX = x.interpolate({ inputRange: [0, 1], outputRange: [0, half] });

  const tab = (key: StoreTab, label: string, Icon: typeof CreditCard, count?: number) => {
    const on = active === key;
    return (
      <Pressable
        style={styles.tab}
        onPress={() => { if (!on) { tapSelect(); onChange(key); } }}
      >
        <Icon size={16} color={on ? '#fff' : C.secondary} strokeWidth={2.3} />
        <Text style={[styles.label, on && styles.labelActive]}>{label}</Text>
        {count != null && count > 0 ? (
          <View style={[styles.count, on && styles.countActive]}>
            <Text style={[styles.countText, on && styles.countTextActive]}>{count}</Text>
          </View>
        ) : null}
      </Pressable>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.track} onLayout={(e) => setWidth(e.nativeEvent.layout.width - 8)}>
        {width > 0 ? (
          <Animated.View style={[styles.thumb, { width: half, transform: [{ translateX }] }]}>
            <LinearGradient colors={['#FF7A45', '#D63527']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.thumbFill} />
          </Animated.View>
        ) : null}
        {tab('cards', 'Cards', CreditCard, cardsCount)}
        {tab('menu', 'Menu', BookOpen, menuCount)}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    backgroundColor: C.bg,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
  },
  track: {
    flexDirection: 'row',
    backgroundColor: C.surface,
    borderRadius: 18,
    padding: 4,
    borderWidth: 1,
    borderColor: C.border,
  },
  thumb: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: 14,
    overflow: 'hidden',
    shadowColor: '#D63527',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 3,
  },
  thumbFill: { flex: 1, borderRadius: 14 },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 42,
  },
  label: { fontSize: 14, fontFamily: ManropeWeights.semiBold, color: C.secondary },
  labelActive: { color: '#fff', fontFamily: ManropeWeights.bold },
  count: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  countActive: { backgroundColor: 'rgba(255,255,255,0.28)' },
  countText: { fontSize: 11, fontFamily: ManropeWeights.bold, color: C.secondary },
  countTextActive: { color: '#fff' },
});
