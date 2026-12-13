// Colourful at-a-glance facts about the store, worked out from its real menu
// and cards: how many dishes, price range, veg/non-veg, cards on offer and
// the best extra value. Tiles without data are simply left out.

import { memo, useMemo } from 'react';
import { Platform, ScrollView, StyleSheet, Text } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { CreditCard, Gift, IndianRupee, Leaf, UtensilsCrossed, type LucideIcon } from 'lucide-react-native';
import { FadeInView } from '@/components/ui/FadeInView';
import { ManropeWeights } from '@/constants/theme';
import { formatPrice } from './theme';
import type { MenuCategory } from '@/types/store';
import type { CardDefinition } from '@/types/card';

interface Tile {
  key: string;
  Icon: LucideIcon;
  value: string;
  label: string;
  bg: readonly [string, string];
  icon: readonly [string, string];
  ink: string;
}

interface Props {
  categories: MenuCategory[];
  cards: CardDefinition[];
}

export const StoreHighlights = memo(function StoreHighlights({ categories, cards }: Props) {
  const tiles = useMemo<Tile[]>(() => {
    const items = categories.flatMap((c) => c.items);
    const out: Tile[] = [];

    if (items.length > 0) {
      const withItems = categories.filter((c) => c.items.length > 0).length;
      out.push({
        key: 'dishes', Icon: UtensilsCrossed,
        value: `${items.length} dish${items.length === 1 ? '' : 'es'}`,
        label: `in ${withItems} categor${withItems === 1 ? 'y' : 'ies'}`,
        bg: ['#FFF1EA', '#FFE4D6'], icon: ['#FF8A5B', '#D63527'], ink: '#8E1F15',
      });

      const prices = items.map((i) => i.price).filter((p) => p > 0);
      if (prices.length > 0) {
        const min = Math.min(...prices);
        const max = Math.max(...prices);
        out.push({
          key: 'price', Icon: IndianRupee,
          value: min === max ? formatPrice(min) : `${formatPrice(min)}–${formatPrice(max)}`,
          label: 'price range',
          bg: ['#F4EEFF', '#E9DEFF'], icon: ['#A78BFA', '#6D28D9'], ink: '#4C1D95',
        });
      }

      const veg = items.filter((i) => i.itemType === 'VEG').length;
      out.push({
        key: 'veg', Icon: Leaf,
        value: veg === items.length ? 'Pure veg' : veg === 0 ? 'Non-veg' : 'Veg & non-veg',
        label: veg === items.length || veg === 0 ? 'whole menu' : `${veg} veg options`,
        bg: ['#EAF8EF', '#D7F2E1'], icon: ['#34C77B', '#15803D'], ink: '#14532D',
      });
    }

    const active = cards.filter((c) => c.isActive !== false);
    if (active.length > 0) {
      out.push({
        key: 'cards', Icon: CreditCard,
        value: `${active.length} card${active.length === 1 ? '' : 's'}`,
        label: 'to buy here',
        bg: ['#EAF4FF', '#D9EAFF'], icon: ['#4FB3FF', '#0369A1'], ink: '#0C4A6E',
      });
      const best = active.reduce((m, c) => Math.max(m, c.bonusAmount ?? 0), 0);
      if (best > 0) {
        out.push({
          key: 'bonus', Icon: Gift,
          value: `${formatPrice(best)} free`,
          label: 'best extra value',
          bg: ['#FFF6E5', '#FFEACC'], icon: ['#FFB547', '#D97706'], ink: '#7C2D12',
        });
      }
    }
    return out;
  }, [categories, cards]);

  if (tiles.length === 0) return null;

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {tiles.map((t, i) => (
        <FadeInView key={t.key} delay={80 + i * 70} translateYFrom={14}>
          <LinearGradient colors={t.bg} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.tile}>
            <LinearGradient colors={t.icon} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.icon}>
              <t.Icon size={16} color="#fff" strokeWidth={2.4} />
            </LinearGradient>
            <Text style={[styles.value, { color: t.ink }]} numberOfLines={1}>{t.value}</Text>
            <Text style={styles.label} numberOfLines={1}>{t.label}</Text>
          </LinearGradient>
        </FadeInView>
      ))}
    </ScrollView>
  );
});

const styles = StyleSheet.create({
  row: { paddingHorizontal: 16, paddingTop: 14, gap: 10 },
  tile: {
    minWidth: 118,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 18,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.05, shadowRadius: 8 },
      android: { elevation: 1 },
    }),
  },
  icon: { width: 32, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  value: { fontSize: 15, fontFamily: ManropeWeights.extraBold, letterSpacing: -0.3 },
  label: { fontSize: 11.5, fontFamily: ManropeWeights.semiBold, color: '#6B6B73', marginTop: 1 },
});
