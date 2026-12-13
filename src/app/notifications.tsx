// Notification centre — 100% backend-driven (GET /api/notifications/me).
// Read/unread state, icons, and tap-navigation all come from the real
// notification-service inbox row. Tapping always lands on the relevant
// screen (see resolveNotificationRoute — legacy backend links are rewritten).

import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import {
  AlertCircle,
  ArrowLeft,
  BellRing,
  CheckCheck,
  ChevronRight,
  RefreshCw,
  Settings2,
} from 'lucide-react-native';

import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotificationInbox,
} from '@/hooks/useNotificationInbox';
import {
  getNotificationDisplay,
  resolveNotificationRoute,
  type NotificationCategory,
} from '@/constants/notificationDisplay';
import { ROUTES } from '@/constants/routes';
import type { NotificationDto } from '@/types/notification';
import { ManropeWeights } from '@/constants/theme';
import { FadeInView } from '@/components/ui/FadeInView';
import { tapLight, tapSelect } from '@/utils/haptics';

const C = {
  accent:     '#D63527',
  accent2:    '#FF7A45',
  accentDeep: '#8E1F15',
  accentSoft: '#FEF2EF',
  bg:         '#F4F4F8',
  surface:    '#FFFFFF',
  border:     '#ECECF1',
  primary:    '#0D0D0D',
  secondary:  '#5C5C5C',
  muted:      '#9A9AA0',
} as const;

// ── Time helpers ──────────────────────────────────────────────────────────────

function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diffMs / 60_000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day}d ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

type Row = { kind: 'header'; label: string; count: number } | { kind: 'item'; item: NotificationDto; index: number };

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function groupByDate(items: NotificationDto[]): Row[] {
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const weekAgo = new Date(now);
  weekAgo.setDate(now.getDate() - 7);

  const labelOf = (d: Date) =>
    sameDay(d, now) ? 'Today'
      : sameDay(d, yesterday) ? 'Yesterday'
        : d > weekAgo ? 'This week' : 'Earlier';

  const rows: Row[] = [];
  let current: { kind: 'header'; label: string; count: number } | null = null;
  items.forEach((item, index) => {
    const label = labelOf(new Date(item.createdAt));
    if (!current || current.label !== label) {
      current = { kind: 'header', label, count: 0 };
      rows.push(current);
    }
    current.count += 1;
    rows.push({ kind: 'item', item, index });
  });
  return rows;
}

// ── Filters ───────────────────────────────────────────────────────────────────

type Filter = 'all' | 'unread' | NotificationCategory;

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Unread' },
  { key: 'cards', label: 'Cards' },
  { key: 'payments', label: 'Payments' },
  { key: 'offers', label: 'Offers' },
  { key: 'support', label: 'Support' },
  { key: 'updates', label: 'Updates' },
];

function matches(item: NotificationDto, filter: Filter): boolean {
  if (filter === 'all') return true;
  if (filter === 'unread') return !item.isRead;
  return getNotificationDisplay(item.type).category === filter;
}

// ── Animated bell in the hero ─────────────────────────────────────────────────

function RingingBell({ ringing }: { ringing: boolean }) {
  const [rot] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!ringing) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(rot, { toValue: 1, duration: 90, useNativeDriver: true }),
        Animated.timing(rot, { toValue: -1, duration: 180, useNativeDriver: true }),
        Animated.timing(rot, { toValue: 0.6, duration: 150, useNativeDriver: true }),
        Animated.timing(rot, { toValue: 0, duration: 120, useNativeDriver: true }),
        Animated.delay(2400),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [ringing, rot]);
  const rotate = rot.interpolate({ inputRange: [-1, 1], outputRange: ['-18deg', '18deg'] });
  return (
    <Animated.View style={[styles.heroBell, { transform: [{ rotate }] }]}>
      <BellRing size={26} color="#fff" strokeWidth={2} />
    </Animated.View>
  );
}

// ── Slowly drifting light in the hero ───────────────────────────────────────

function HeroLights() {
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(t, { toValue: 1, duration: 5500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(t, { toValue: 0, duration: 5500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [t]);
  const drift = (dx: number, dy: number) => ({
    transform: [
      { translateX: t.interpolate({ inputRange: [0, 1], outputRange: [0, dx] }) },
      { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, dy] }) },
    ],
  });
  return (
    <>
      <Animated.View style={[styles.heroBlobA, drift(-30, 16)]} pointerEvents="none" />
      <Animated.View style={[styles.heroBlobB, drift(34, -12)]} pointerEvents="none" />
      <Animated.View style={[styles.heroBlobC, drift(-18, -10)]} pointerEvents="none" />
    </>
  );
}

// ── Hero ──────────────────────────────────────────────────────────────────────

function Hero({
  unread,
  total,
  onBack,
  onSettings,
  onMarkAll,
  markingAll,
}: {
  unread: number;
  total: number;
  onBack: () => void;
  onSettings: () => void;
  onMarkAll: () => void;
  markingAll: boolean;
}) {
  return (
    <LinearGradient colors={['#FF7A45', C.accent, C.accentDeep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
      <HeroLights />
      <View style={styles.heroTop}>
        <Pressable style={styles.heroBtn} onPress={onBack} hitSlop={10}>
          <ArrowLeft size={20} color="#fff" strokeWidth={2.2} />
        </Pressable>
        <Text style={styles.heroTitle}>Notifications</Text>
        <Pressable style={styles.heroBtn} onPress={onSettings} hitSlop={10}>
          <Settings2 size={19} color="#fff" strokeWidth={2.1} />
        </Pressable>
      </View>

      <View style={styles.heroBody}>
        <RingingBell ringing={unread > 0} />
        <View style={{ flex: 1 }}>
          <Text style={styles.heroBig}>
            {unread > 0 ? `${unread} new update${unread === 1 ? '' : 's'}` : 'You’re all caught up'}
          </Text>
          <Text style={styles.heroSub}>
            {total > 0 ? `${total} notification${total === 1 ? '' : 's'} in your inbox` : 'We’ll let you know when something happens'}
          </Text>
        </View>
        {unread > 0 && (
          <Pressable style={styles.markAllPill} onPress={onMarkAll} disabled={markingAll} hitSlop={6}>
            {markingAll ? (
              <ActivityIndicator size="small" color={C.accent} />
            ) : (
              <>
                <CheckCheck size={14} color={C.accent} strokeWidth={2.4} />
                <Text style={styles.markAllText}>Read all</Text>
              </>
            )}
          </Pressable>
        )}
      </View>
    </LinearGradient>
  );
}

// ── Filter chips ──────────────────────────────────────────────────────────────

function FilterBar({
  filter,
  onChange,
  counts,
}: {
  filter: Filter;
  onChange: (f: Filter) => void;
  counts: Record<Filter, number>;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
      {FILTERS.filter((f) => f.key === 'all' || f.key === 'unread' || counts[f.key] > 0).map((f) => {
        const active = f.key === filter;
        const n = counts[f.key];
        return (
          <Pressable key={f.key} onPress={() => { tapSelect(); onChange(f.key); }}>
            {active ? (
              <LinearGradient colors={[C.accent, C.accent2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.chip}>
                <Text style={[styles.chipText, { color: '#fff' }]}>{f.label}</Text>
                {n > 0 && <View style={styles.chipCountActive}><Text style={styles.chipCountTextActive}>{n}</Text></View>}
              </LinearGradient>
            ) : (
              <View style={[styles.chip, styles.chipIdle]}>
                <Text style={styles.chipText}>{f.label}</Text>
                {n > 0 && <View style={styles.chipCount}><Text style={styles.chipCountText}>{n}</Text></View>}
              </View>
            )}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

// ── Soft pulse behind unread icons ───────────────────────────────────────────

function IconHalo({ color }: { color: string }) {
  const [p] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(p, { toValue: 1, duration: 1600, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.delay(600),
    ]));
    loop.start();
    return () => loop.stop();
  }, [p]);
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.iconHalo, {
        backgroundColor: color,
        opacity: p.interpolate({ inputRange: [0, 1], outputRange: [0.4, 0] }),
        transform: [{ scale: p.interpolate({ inputRange: [0, 1], outputRange: [1, 1.5] }) }],
      }]}
    />
  );
}

// ── Row ───────────────────────────────────────────────────────────────────────

function NotificationCard({ item, index, onPress }: { item: NotificationDto; index: number; onPress: () => void }) {
  const d = getNotificationDisplay(item.type);
  const { Icon } = d;
  const [scale] = useState(() => new Animated.Value(1));
  const spring = (to: number) => Animated.spring(scale, { toValue: to, useNativeDriver: true, speed: 40, bounciness: 5 }).start();

  return (
    <FadeInView delay={Math.min(index, 10) * 45}>
      <Pressable
        onPress={onPress}
        onPressIn={() => { tapLight(); spring(0.97); }}
        onPressOut={() => spring(1)}
      >
        <Animated.View style={[styles.card, !item.isRead && styles.cardUnread, { transform: [{ scale }] }]}>
          {!item.isRead && (
            <LinearGradient colors={d.gradient} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={styles.cardStripe} />
          )}
          <View style={styles.iconBox}>
            {!item.isRead && <IconHalo color={d.gradient[0]} />}
            <LinearGradient colors={d.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.iconTile}>
              <Icon size={20} color="#fff" strokeWidth={2.2} />
            </LinearGradient>
          </View>

          <View style={styles.cardBody}>
            <View style={styles.cardTitleLine}>
              <Text style={[styles.cardTitle, item.isRead && styles.cardTitleRead]} numberOfLines={1}>{item.title}</Text>
              <Text style={styles.cardTime}>{timeAgo(item.createdAt)}</Text>
            </View>
            {item.message ? (
              <Text style={styles.cardMessage} numberOfLines={3}>{item.message}</Text>
            ) : null}
            <View style={styles.cardFoot}>
              <View style={[styles.ctaPill, { backgroundColor: d.soft }]}>
                <Text style={[styles.ctaText, { color: d.color }]}>{d.cta}</Text>
                <ChevronRight size={13} color={d.color} strokeWidth={2.6} />
              </View>
              {d.priority === 'important' && !item.isRead && (
                <View style={styles.importantPill}>
                  <Text style={styles.importantText}>Important</Text>
                </View>
              )}
              {!item.isRead && <View style={[styles.unreadDot, { backgroundColor: d.gradient[1] }]} />}
            </View>
          </View>
        </Animated.View>
      </Pressable>
    </FadeInView>
  );
}

function SectionHeader({ label, count }: { label: string; count: number }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionHeaderText}>{label}</Text>
      <View style={styles.sectionLine} />
      <Text style={styles.sectionCount}>{count}</Text>
    </View>
  );
}

// ── Empty / error / loading ───────────────────────────────────────────────────

function EmptyState({ filtered, onShowAll }: { filtered: boolean; onShowAll: () => void }) {
  return (
    <FadeInView style={styles.emptyWrap}>
      <LinearGradient colors={['#FFE3DC', '#FFF4EC']} style={styles.emptyHalo}>
        <LinearGradient colors={[C.accent, C.accent2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.emptyIcon}>
          <BellRing size={28} color="#fff" strokeWidth={2} />
        </LinearGradient>
      </LinearGradient>
      <Text style={styles.emptyTitle}>{filtered ? 'Nothing here' : 'No notifications yet'}</Text>
      <Text style={styles.emptySub}>
        {filtered
          ? 'No notifications match this filter.'
          : 'Updates about your cards, redemptions, payments, offers and support replies will show up here.'}
      </Text>
      {filtered && (
        <Pressable style={styles.retryBtn} onPress={onShowAll}>
          <Text style={styles.retryBtnText}>Show all</Text>
        </Pressable>
      )}
    </FadeInView>
  );
}

function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={styles.emptyWrap}>
      <View style={[styles.emptyIcon, { backgroundColor: C.accentSoft }]}>
        <AlertCircle size={26} color={C.accent} strokeWidth={1.8} />
      </View>
      <Text style={styles.emptyTitle}>Couldn&apos;t load notifications</Text>
      <Text style={styles.emptySub}>Check your connection and try again.</Text>
      <Pressable style={styles.retryBtn} onPress={onRetry} hitSlop={8}>
        <RefreshCw size={13} color={C.accent} strokeWidth={2} />
        <Text style={styles.retryBtnText}>Try again</Text>
      </Pressable>
    </View>
  );
}

function Shimmer() {
  const [pulse] = useState(() => new Animated.Value(0.5));
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0.5, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return (
    <View style={styles.listContent}>
      {[0, 1, 2, 3].map((i) => (
        <Animated.View key={i} style={[styles.card, { opacity: pulse, marginBottom: 12 }]}>
          <View style={[styles.iconTile, { backgroundColor: '#EDEDF2' }]} />
          <View style={styles.cardBody}>
            <View style={{ height: 13, width: '60%', backgroundColor: '#EDEDF2', borderRadius: 5 }} />
            <View style={{ height: 11, width: '90%', backgroundColor: '#F2F2F6', borderRadius: 5, marginTop: 8 }} />
            <View style={{ height: 22, width: 96, backgroundColor: '#F2F2F6', borderRadius: 11, marginTop: 10 }} />
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

// ── Screen ────────────────────────────────────────────────────────────────────

export default function NotificationsScreen() {
  const router = useRouter();
  const { data, isLoading, isError, isRefetching, refetch } = useNotificationInbox();
  const { mutate: markRead } = useMarkNotificationRead();
  const { mutate: markAllRead, isPending: markingAll } = useMarkAllNotificationsRead();
  const [filter, setFilter] = useState<Filter>('all');

  const items = useMemo(() => data?.content ?? [], [data]);
  const unreadCount = items.reduce((n, item) => n + (item.isRead ? 0 : 1), 0);

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: 0, unread: 0, cards: 0, payments: 0, offers: 0, support: 0, updates: 0 };
    for (const it of items) {
      c.all += 1;
      if (!it.isRead) c.unread += 1;
      c[getNotificationDisplay(it.type).category] += 1;
    }
    return c;
  }, [items]);

  const rows = useMemo(() => groupByDate(items.filter((i) => matches(i, filter))), [items, filter]);

  const handlePress = (item: NotificationDto) => {
    // Best-effort — a failed mark-read must never block navigation.
    if (!item.isRead) markRead(item.id);
    const destination = resolveNotificationRoute(item.type, item.actionUrl);
    if (destination === ROUTES.NOTIFICATIONS) return; // already here
    try {
      router.push(destination as never);
    } catch {
      // Unroutable destination — stay on this screen instead of crashing.
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <Hero
        unread={unreadCount}
        total={items.length}
        onBack={() => router.back()}
        onSettings={() => router.push(ROUTES.SETTINGS.NOTIFICATIONS as never)}
        onMarkAll={() => markAllRead()}
        markingAll={markingAll}
      />

      {isLoading ? (
        <Shimmer />
      ) : isError && items.length === 0 ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(row, i) => (row.kind === 'header' ? `h-${row.label}-${i}` : `n-${row.item.id}`)}
          ListHeaderComponent={items.length > 0 ? <FilterBar filter={filter} onChange={setFilter} counts={counts} /> : null}
          contentContainerStyle={rows.length === 0 ? styles.listEmptyContent : styles.listContent}
          renderItem={({ item: row }) =>
            row.kind === 'header' ? (
              <SectionHeader label={row.label} count={row.count} />
            ) : (
              <NotificationCard item={row.item} index={row.index} onPress={() => handlePress(row.item)} />
            )
          }
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
          ListEmptyComponent={<EmptyState filtered={items.length > 0} onShowAll={() => setFilter('all')} />}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={C.accent} colors={[C.accent]} />
          }
        />
      )}
    </SafeAreaView>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const shadow = Platform.select({
  ios: { shadowColor: '#1A1A2E', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.07, shadowRadius: 12 },
  android: { elevation: 2 },
});

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },

  // Hero
  hero: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 20,
    borderBottomLeftRadius: 26,
    borderBottomRightRadius: 26,
    overflow: 'hidden',
  },
  heroBlobA: { position: 'absolute', width: 180, height: 180, borderRadius: 90, backgroundColor: 'rgba(255,255,255,0.12)', top: -70, right: -40 },
  heroBlobB: { position: 'absolute', width: 130, height: 130, borderRadius: 65, backgroundColor: 'rgba(255,209,102,0.18)', bottom: -55, left: 20 },
  heroBlobC: { position: 'absolute', width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(255,255,255,0.10)', top: 30, left: '48%' },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroBtn: {
    width: 38, height: 38, borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.2)', justifyContent: 'center', alignItems: 'center',
  },
  heroTitle: { fontSize: 17, fontFamily: ManropeWeights.bold, color: '#fff', letterSpacing: -0.2 },
  heroBody: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 18 },
  heroBell: {
    width: 52, height: 52, borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.22)', justifyContent: 'center', alignItems: 'center',
  },
  heroBig: { fontSize: 20, fontFamily: ManropeWeights.extraBold, color: '#fff', letterSpacing: -0.4 },
  heroSub: { fontSize: 12.5, fontFamily: ManropeWeights.medium, color: 'rgba(255,255,255,0.85)', marginTop: 2 },
  markAllPill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: '#fff', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, minWidth: 40, justifyContent: 'center',
  },
  markAllText: { fontSize: 12, fontFamily: ManropeWeights.bold, color: C.accent },

  // Filters
  filterRow: { gap: 8, paddingBottom: 6, paddingRight: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 34, borderRadius: 17 },
  chipIdle: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.border },
  chipText: { fontSize: 13, fontFamily: ManropeWeights.semiBold, color: C.secondary },
  chipCount: { backgroundColor: C.bg, borderRadius: 9, paddingHorizontal: 6, minWidth: 18, height: 18, alignItems: 'center', justifyContent: 'center' },
  chipCountText: { fontSize: 10.5, fontFamily: ManropeWeights.bold, color: C.secondary },
  chipCountActive: { backgroundColor: 'rgba(255,255,255,0.28)', borderRadius: 9, paddingHorizontal: 6, minWidth: 18, height: 18, alignItems: 'center', justifyContent: 'center' },
  chipCountTextActive: { fontSize: 10.5, fontFamily: ManropeWeights.bold, color: '#fff' },

  listContent: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 40 },
  listEmptyContent: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 14 },

  // Section header
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 8 },
  sectionHeaderText: { fontSize: 12, fontFamily: ManropeWeights.bold, color: C.muted, letterSpacing: 0.6, textTransform: 'uppercase' },
  sectionLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: '#DCDCE2' },
  sectionCount: { fontSize: 11, fontFamily: ManropeWeights.bold, color: C.muted },

  // Card
  card: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: C.surface,
    borderRadius: 20,
    padding: 14,
    borderWidth: 1,
    borderColor: C.border,
    overflow: 'hidden',
    ...shadow,
  },
  cardUnread: { borderColor: 'rgba(214,53,39,0.16)', backgroundColor: '#FFFCFB' },
  cardStripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  iconBox: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  iconHalo: { position: 'absolute', width: 44, height: 44, borderRadius: 14 },
  iconTile: { width: 44, height: 44, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  cardBody: { flex: 1 },
  cardTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { flex: 1, fontSize: 14.5, fontFamily: ManropeWeights.bold, color: C.primary, letterSpacing: -0.2 },
  cardTitleRead: { fontFamily: ManropeWeights.semiBold, color: '#2B2B2B' },
  cardTime: { fontSize: 11, fontFamily: ManropeWeights.medium, color: C.muted },
  cardMessage: { fontSize: 13, fontFamily: ManropeWeights.medium, color: C.secondary, lineHeight: 19, marginTop: 3 },
  cardFoot: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  ctaPill: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingLeft: 10, paddingRight: 7, height: 26, borderRadius: 13 },
  ctaText: { fontSize: 11.5, fontFamily: ManropeWeights.bold },
  importantPill: { backgroundColor: '#FFF1E0', paddingHorizontal: 8, height: 22, borderRadius: 11, justifyContent: 'center' },
  importantText: { fontSize: 10.5, fontFamily: ManropeWeights.bold, color: '#B45309' },
  unreadDot: { width: 8, height: 8, borderRadius: 4, marginLeft: 'auto' },

  // Empty / error
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 36, paddingVertical: 40 },
  emptyHalo: { width: 112, height: 112, borderRadius: 56, alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  emptyIcon: { width: 64, height: 64, borderRadius: 22, justifyContent: 'center', alignItems: 'center', marginBottom: 0 },
  emptyTitle: { fontSize: 18, fontFamily: ManropeWeights.bold, color: C.primary, marginTop: 14, marginBottom: 8, letterSpacing: -0.3 },
  emptySub: { fontSize: 14, color: C.secondary, textAlign: 'center', lineHeight: 21, fontFamily: ManropeWeights.regular },
  retryBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 18,
    paddingHorizontal: 18, paddingVertical: 10, borderRadius: 14, backgroundColor: C.accentSoft,
  },
  retryBtnText: { fontSize: 13, fontFamily: ManropeWeights.bold, color: C.accent },
});
