import { memo, useEffect, useState } from 'react';
import { Animated, Easing, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import Svg, { Circle, Line } from 'react-native-svg';
import { MapPin, Navigation, Share2 } from 'lucide-react-native';
import { formatDistance, openDirections } from '@/utils/maps';
import { isStoreOpenNow } from '@/utils/storeTiming';
import { useMediaSource } from '@/utils/media';
import { tapLight } from '@/utils/haptics';
import { StoreMapThumbnail } from './StoreMapThumbnail';
import { CardOffersCarousel } from './CardOffersCarousel';
import { C } from './theme';
import { ManropeWeights } from '@/constants/theme';
import type { Store } from '@/types/store';

// Warm brand gradient while open; a cool slate one when closed, so "closed"
// reads at a glance before any text is read.
const OPEN_GRADIENT = ['#FF7A45', '#D63527', '#8E1F15'] as const;
const CLOSED_GRADIENT = ['#5B5B66', '#3A3A44', '#24242C'] as const;

// ── Status pill (glass, with a live pulse while open) ─────────────────────────

function statusOf(store: Store) {
  if (store.status === 'INACTIVE') return { label: 'Closed', live: false };
  if (store.status === 'TEMPORARILY_CLOSED') return { label: 'Temporarily closed', live: false };
  return isStoreOpenNow(store) ? { label: 'Open now', live: true } : { label: 'Closed now', live: false };
}

function PulseDot({ live }: { live: boolean }) {
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!live) return;
    const loop = Animated.loop(
      Animated.timing(pulse, { toValue: 1, duration: 1500, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [live, pulse]);
  const color = live ? '#4ADE80' : '#FCA5A5';
  return (
    <View style={styles.dotWrap}>
      {live && (
        <Animated.View
          style={[
            styles.dotHalo,
            {
              backgroundColor: color,
              opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }),
              transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 2.6] }) }],
            },
          ]}
        />
      )}
      <View style={[styles.dot, { backgroundColor: color }]} />
    </View>
  );
}

// ── Slowly drifting light blobs behind the content ────────────────────────────

function DriftingBlobs() {
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(t, { toValue: 1, duration: 6000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(t, { toValue: 0, duration: 6000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [t]);
  const a = { transform: [{ translateX: t.interpolate({ inputRange: [0, 1], outputRange: [0, -26] }) }, { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, 14] }) }] };
  const b = { transform: [{ translateX: t.interpolate({ inputRange: [0, 1], outputRange: [0, 30] }) }, { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }) }] };
  return (
    <View style={styles.blobLayer} pointerEvents="none">
      <Animated.View style={[styles.blobA, a]} />
      <Animated.View style={[styles.blobB, b]} />
      <Animated.View style={[styles.blobC, a]} />
    </View>
  );
}

// ── Closed signboard — two ropes from the hero's top corners to a board
// swinging in the middle. ────────────────────────────────────────────────────

const HERO_PADDING = 18; // must match styles.hero.padding
const SIGN_BOARD_W = 116;
const SIGN_BOARD_H = 38;
const SIGN_ROPE_LEN = 64;
const SIGN_ROPE_INSET = 10;
const SIGN_ROPE_COLOR = 'rgba(255,255,255,0.55)';

function ClosedSignboard({ width }: { width: number }) {
  const [swing] = useState(() => new Animated.Value(-1));
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(swing, { toValue: 1, duration: 1900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(swing, { toValue: -1, duration: 1900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [swing]);
  const rotate = swing.interpolate({ inputRange: [-1, 1], outputRange: ['-6deg', '6deg'] });
  const cx = width / 2;
  return (
    <View style={styles.signboardLayer} pointerEvents="none">
      <Svg width={width} height={SIGN_ROPE_LEN} style={styles.ropesSvg}>
        <Line x1={SIGN_ROPE_INSET} y1={2} x2={cx} y2={SIGN_ROPE_LEN} stroke={SIGN_ROPE_COLOR} strokeWidth={2} strokeLinecap="round" />
        <Line x1={width - SIGN_ROPE_INSET} y1={2} x2={cx} y2={SIGN_ROPE_LEN} stroke={SIGN_ROPE_COLOR} strokeWidth={2} strokeLinecap="round" />
        <Circle cx={SIGN_ROPE_INSET} cy={2} r={2.5} fill={SIGN_ROPE_COLOR} />
        <Circle cx={width - SIGN_ROPE_INSET} cy={2} r={2.5} fill={SIGN_ROPE_COLOR} />
        <Circle cx={cx} cy={SIGN_ROPE_LEN} r={2} fill={SIGN_ROPE_COLOR} />
      </Svg>
      <Animated.View
        style={[styles.signboard, { left: cx - SIGN_BOARD_W / 2, transform: [{ rotate }], transformOrigin: ['50%', 0, 0] }]}
      >
        <Text style={styles.signboardText}>Closed</Text>
      </Animated.View>
    </View>
  );
}

// ── Logo (or a monogram when the store has none) ──────────────────────────────

function StoreLogo({ store }: { store: Store }) {
  const source = useMediaSource(store.logoUrl);
  const [failed, setFailed] = useState(false);
  const initials = store.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('');
  return (
    <View style={styles.logo}>
      {source && !failed ? (
        <Image source={source} style={styles.logoImg} contentFit="cover" onError={() => setFailed(true)} transition={200} />
      ) : (
        <LinearGradient colors={['#FFE1D6', '#FFC2AD']} style={styles.logoImg}>
          <Text style={styles.logoInitials}>{initials || 'S'}</Text>
        </LinearGradient>
      )}
    </View>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

interface Props {
  store: Store;
}

export const StoreHeader = memo(function StoreHeader({ store }: Props) {
  const hasCoords = store.latitude != null && store.longitude != null;
  const closed = !isStoreOpenNow(store);
  const status = statusOf(store);
  const [heroWidth, setHeroWidth] = useState(0);

  const share = () => {
    tapLight();
    void Share.share({
      message: `Check out ${store.name} on Strike${store.address ? ` — ${store.address}` : ''}. Buy a card and get extra value on every visit!`,
    });
  };

  return (
    <View style={styles.wrap}>
      <LinearGradient
        colors={closed ? CLOSED_GRADIENT : OPEN_GRADIENT}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
        onLayout={(e) => setHeroWidth(e.nativeEvent.layout.width - HERO_PADDING * 2)}
      >
        <DriftingBlobs />
        {closed && heroWidth > 0 ? <ClosedSignboard width={heroWidth} /> : null}

        <View style={styles.topRow}>
          <View style={styles.nameCol}>
            <View style={styles.identity}>
              <StoreLogo store={store} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={2}>{store.name}</Text>
                {store.category ? <Text style={styles.category} numberOfLines={1}>{store.category}</Text> : null}
              </View>
            </View>

            <View style={styles.badgeRow}>
              <View style={styles.glassPill}>
                <PulseDot live={status.live} />
                <Text style={styles.glassPillText}>{status.label}</Text>
              </View>
              {store.distanceKm != null ? (
                <View style={styles.glassPill}>
                  <MapPin size={12} color="#fff" strokeWidth={2.4} />
                  <Text style={styles.glassPillText}>{formatDistance(store.distanceKm)}</Text>
                </View>
              ) : null}
            </View>
          </View>

          {hasCoords ? (
            <View style={[styles.mapFrame, closed && styles.mapThumbClosed]}>
              <StoreMapThumbnail latitude={store.latitude!} longitude={store.longitude!} />
            </View>
          ) : null}
        </View>

        {store.address ? (
          <View style={styles.addressLine}>
            <MapPin size={13} color="rgba(255,255,255,0.8)" strokeWidth={2} style={{ marginTop: 2 }} />
            <Text style={styles.address} numberOfLines={2}>{store.address}</Text>
          </View>
        ) : null}

        <View style={styles.actions}>
          {hasCoords ? (
            <Pressable
              style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.85 }]}
              onPress={() => { tapLight(); openDirections(store.latitude!, store.longitude!); }}
            >
              <Navigation size={15} color={closed ? '#3A3A44' : C.accent} strokeWidth={2.4} />
              <Text style={[styles.primaryBtnText, closed && { color: '#3A3A44' }]}>Directions</Text>
            </Pressable>
          ) : null}
          <Pressable style={({ pressed }) => [styles.ghostBtn, pressed && { opacity: 0.75 }]} onPress={share}>
            <Share2 size={15} color="#fff" strokeWidth={2.4} />
            <Text style={styles.ghostBtnText}>Share</Text>
          </Pressable>
        </View>
      </LinearGradient>

      {/* Auto-advancing deal carousel — real bonus each active card offers */}
      <View style={styles.offers}>
        <CardOffersCarousel storeId={store.id} />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: 16,
    marginTop: 14,
    borderRadius: 24,
    backgroundColor: C.surface,
    ...Platform.select({
      ios: { shadowColor: '#8E1F15', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.16, shadowRadius: 20 },
      android: { elevation: 4 },
    }),
  },
  hero: {
    padding: HERO_PADDING,
    borderRadius: 24,
    overflow: 'hidden',
  },
  offers: { paddingHorizontal: 14 },

  blobLayer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  blobA: { position: 'absolute', width: 190, height: 190, borderRadius: 95, backgroundColor: 'rgba(255,255,255,0.12)', top: -70, right: -50 },
  blobB: { position: 'absolute', width: 140, height: 140, borderRadius: 70, backgroundColor: 'rgba(255,214,102,0.16)', bottom: -60, left: -30 },
  blobC: { position: 'absolute', width: 70, height: 70, borderRadius: 35, backgroundColor: 'rgba(255,255,255,0.08)', top: 40, left: '45%' },

  topRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  nameCol: { flex: 1 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: {
    width: 54, height: 54, borderRadius: 17, padding: 2,
    backgroundColor: 'rgba(255,255,255,0.9)',
  },
  logoImg: { flex: 1, borderRadius: 15, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  logoInitials: { fontSize: 19, fontFamily: ManropeWeights.extraBold, color: C.accentDeep },
  name: { fontSize: 21, fontFamily: ManropeWeights.extraBold, color: '#fff', letterSpacing: -0.4, lineHeight: 26 },
  category: { fontSize: 12.5, fontFamily: ManropeWeights.semiBold, color: 'rgba(255,255,255,0.82)', marginTop: 2 },

  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 14 },
  glassPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 10, height: 28, borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)',
  },
  glassPillText: { fontSize: 12, fontFamily: ManropeWeights.bold, color: '#fff' },
  dotWrap: { width: 8, height: 8, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dotHalo: { position: 'absolute', width: 8, height: 8, borderRadius: 4 },

  mapFrame: { borderRadius: 18, borderWidth: 3, borderColor: 'rgba(255,255,255,0.85)', overflow: 'hidden' },
  mapThumbClosed: { filter: [{ grayscale: 1 }], opacity: 0.8 },

  addressLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 14 },
  address: { flex: 1, fontSize: 12.5, lineHeight: 18, fontFamily: ManropeWeights.medium, color: 'rgba(255,255,255,0.9)' },

  actions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  primaryBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 7,
    backgroundColor: '#fff', paddingHorizontal: 16, height: 40, borderRadius: 20,
  },
  primaryBtnText: { fontSize: 13.5, fontFamily: ManropeWeights.bold, color: C.accent },
  ghostBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 7,
    backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)',
    paddingHorizontal: 16, height: 40, borderRadius: 20,
  },
  ghostBtnText: { fontSize: 13.5, fontFamily: ManropeWeights.bold, color: '#fff' },

  signboardLayer: { position: 'absolute', top: 0, left: HERO_PADDING, right: HERO_PADDING, zIndex: 10 },
  ropesSvg: { position: 'absolute', top: 0, left: 0 },
  signboard: {
    position: 'absolute', top: SIGN_ROPE_LEN, width: SIGN_BOARD_W, height: SIGN_BOARD_H,
    borderRadius: 8, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.35, shadowRadius: 7 },
      android: { elevation: 8 },
    }),
  },
  signboardText: { fontSize: 15, fontFamily: ManropeWeights.extraBold, color: '#FFFFFF', letterSpacing: 1.4, textTransform: 'uppercase' },
});
