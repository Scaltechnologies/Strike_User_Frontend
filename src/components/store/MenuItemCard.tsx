import { memo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { ManropeWeights } from '@/constants/theme';
import { useMediaSource } from '@/utils/media';
import { C, formatPrice } from './theme';
import type { MenuItem } from '@/types/store';

// FSSAI-style veg/non-veg indicator: coloured square outline with filled circle inside.
function VegIndicator({ type }: { type: 'VEG' | 'NON_VEG' }) {
  const color = type === 'VEG' ? '#16A34A' : '#DC2626';
  return (
    <View style={[styles.vegBox, { borderColor: color }]}>
      <View style={[styles.vegDot, { backgroundColor: color }]} />
    </View>
  );
}

interface Props {
  item: MenuItem;
  isLast?: boolean;
}

export const MenuItemCard = memo(function MenuItemCard({ item, isLast }: Props) {
  const unavailable = item.availabilityStatus === 'OUT_OF_STOCK';
  const source = useMediaSource(item.imageUrl);
  const [imgFailed, setImgFailed] = useState(false);
  const showImage = !!source && !imgFailed;

  return (
    <View style={[styles.row, !isLast && styles.rowDivider, unavailable && styles.dimmed]}>
      <View style={styles.textCol}>
        <View style={styles.titleRow}>
          <VegIndicator type={item.itemType} />
          <Text style={styles.name} numberOfLines={2}>{item.name}</Text>
        </View>

        {item.description ? (
          <Text style={styles.desc} numberOfLines={2}>{item.description}</Text>
        ) : null}

        <View style={styles.footRow}>
          {unavailable ? (
            <View style={styles.pricePillMuted}>
              <Text style={[styles.price, styles.priceDimmed]}>{formatPrice(item.price)}</Text>
            </View>
          ) : (
            <LinearGradient colors={['#FFF1EA', '#FFE2D4']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.pricePill}>
              <Text style={styles.price}>{formatPrice(item.price)}</Text>
            </LinearGradient>
          )}
          {unavailable ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>Out of stock</Text>
            </View>
          ) : null}
        </View>
      </View>

      {showImage ? (
        <Image
          source={source}
          style={[styles.thumb, unavailable && styles.thumbGrey]}
          contentFit="cover"
          transition={200}
          onError={() => setImgFailed(true)}
        />
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 15,
    paddingHorizontal: 16,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.border,
  },
  dimmed: { opacity: 0.55 },
  textCol: { flex: 1, gap: 5 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  vegBox: {
    width: 14,
    height: 14,
    borderWidth: 1.5,
    borderRadius: 2,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 3,
    flexShrink: 0,
  },
  vegDot: { width: 6, height: 6, borderRadius: 3 },
  name: {
    flex: 1,
    fontSize: 14.5,
    fontFamily: ManropeWeights.bold,
    color: C.primary,
    lineHeight: 20,
    letterSpacing: -0.1,
  },
  desc: {
    fontSize: 12.5,
    fontFamily: ManropeWeights.regular,
    color: C.secondary,
    lineHeight: 18,
    marginLeft: 22,
  },
  footRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 22, marginTop: 2 },
  pricePill: { paddingHorizontal: 10, height: 26, borderRadius: 13, justifyContent: 'center' },
  pricePillMuted: { paddingHorizontal: 10, height: 26, borderRadius: 13, justifyContent: 'center', backgroundColor: C.bg },
  price: {
    fontSize: 14,
    fontFamily: ManropeWeights.extraBold,
    color: C.accentDeep,
    letterSpacing: -0.2,
  },
  priceDimmed: { color: C.muted },
  thumb: { width: 76, height: 76, borderRadius: 16, backgroundColor: C.bg },
  thumbGrey: { opacity: 0.6 },
  badge: {
    backgroundColor: C.dangerBg,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeText: {
    fontSize: 10.5,
    fontFamily: ManropeWeights.semiBold,
    color: C.dangerText,
  },
});
