// Help & Support — /support. Reached from Profile, and readable while signed out too (AuthProvider
// lets the `support` segment through), so anyone stuck can always reach the Strike team.
//
// Phone, WhatsApp, email, hours and the FAQs come from GET /api/app/support, which admins edit in
// the admin panel (Settings → Help & Support). Until that answers — or if it can't be reached —
// the built-in contact details from constants/legal.ts are shown.

import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, LayoutAnimation, Linking, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text,
  TextInput, UIManager, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import Constants from 'expo-constants';
import {
  ArrowLeft, ChevronDown, ChevronRight, Clock, FileText, LifeBuoy, Mail, MessageCircle, MessagesSquare, Phone, Search, ShieldCheck, X,
} from 'lucide-react-native';

import { SUPPORT_FALLBACK, supportApi, type SupportFaq, type SupportSchedule } from '@/api/support.api';
import { FadeInView } from '@/components/ui/FadeInView';
import { ROUTES } from '@/constants/routes';
import { ManropeWeights } from '@/constants/theme';
import { useChatUnread } from '@/hooks/useSupportChat';
import { notify } from '@/services/notificationService';
import { useAuthStore } from '@/store/authStore';
import { tapLight, tapSelect } from '@/utils/haptics';
import { DAY_LABEL, DAY_ORDER, prettyTime, supportStatus } from '@/utils/supportHours';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

// ── Design tokens — matches legal/[doc].tsx and settings screens ────────────────
const C = {
  accent: '#D63527',
  accent2: '#FF6A00',
  bg: '#F2F2F7',
  surface: '#FFFFFF',
  border: '#E8E8ED',
  primary: '#0D0D0D',
  secondary: '#5C5C5C',
  muted: '#AEAEB2',
} as const;

const pretty = (d: string) => (d.length === 10 ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : d);

async function open(url: string, fallback?: string) {
  try {
    await Linking.openURL(url);
  } catch {
    if (fallback) {
      try { await Linking.openURL(fallback); return; } catch { /* fall through */ }
    }
    notify({ title: 'Couldn’t open that', message: 'Please try another way to reach us.', type: 'error' });
  }
}

function TopBar({ onBack }: { onBack: () => void }) {
  return (
    <View style={styles.topBar}>
      <Pressable style={styles.backBtn} onPress={onBack} hitSlop={12} accessibilityLabel="Go back">
        <ArrowLeft size={20} color={C.primary} strokeWidth={2} />
      </Pressable>
      <Text style={styles.topBarTitle}>Help & Support</Text>
      <View style={styles.topBarSpacer} />
    </View>
  );
}

function ContactRow({ icon, colors, label, value, hint, onPress, onLongPress }: {
  icon: React.ReactNode; colors: [string, string]; label: string; value: string; hint: string;
  onPress: () => void; onLongPress: () => void;
}) {
  return (
    <Pressable
      onPress={() => { tapSelect(); onPress(); }}
      onLongPress={() => { tapLight(); onLongPress(); }}
      style={({ pressed }) => [styles.contactRow, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      accessibilityHint={hint}
    >
      <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.contactIcon}>{icon}</LinearGradient>
      <View style={styles.flex}>
        <Text style={styles.contactLabel}>{label}</Text>
        <Text style={styles.contactValue} numberOfLines={1}>{value}</Text>
      </View>
      <ChevronRight size={18} color={C.muted} strokeWidth={2} />
    </Pressable>
  );
}

function HoursCard({ schedule, todayIdx }: { schedule: SupportSchedule; todayIdx: number }) {
  const byDay = new Map(schedule.days.map((d) => [d.day, d]));
  return (
    <View style={[styles.card, styles.hoursCard]}>
      {DAY_ORDER.map((day, i) => {
        const d = byDay.get(day);
        const today = i === todayIdx;
        return (
          <View key={day} style={[styles.hoursRow, today && styles.hoursRowToday]}>
            <Text style={[styles.hoursDay, today && styles.hoursToday]}>{DAY_LABEL[day]}{today ? '  ·  Today' : ''}</Text>
            <Text style={[styles.hoursTime, !d?.on && styles.hoursClosed, today && styles.hoursToday]}>
              {d?.on ? `${prettyTime(d.open)} – ${prettyTime(d.close)}` : 'Closed'}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function FaqItem({ faq, open, onToggle }: { faq: SupportFaq; open: boolean; onToggle: () => void }) {
  return (
    <View style={styles.faq}>
      <Pressable onPress={onToggle} style={styles.faqHead} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Text style={styles.faqQ}>{faq.q}</Text>
        <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
          <ChevronDown size={18} color={open ? C.accent : C.muted} strokeWidth={2} />
        </View>
      </Pressable>
      {open && <Text style={styles.faqA}>{faq.a}</Text>}
    </View>
  );
}

export default function SupportScreen() {
  const router = useRouter();
  const query = useQuery({ queryKey: ['app-support'], queryFn: supportApi.get, staleTime: 5 * 60_000 });
  const info = query.data ?? SUPPORT_FALLBACK;
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const chat = useChatUnread();
  const unread = chat.data?.unread ?? 0;
  const online = chat.data?.teamOnline ?? false;
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const [search, setSearch] = useState('');
  // Re-check "open now" every minute while the screen is open.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  const status = supportStatus(info.schedule, now);
  const ch = info.channels;
  const showCall = ch.call && !!info.phone;
  const showWa = ch.whatsapp && !!info.whatsapp;
  const showEmail = ch.email && !!info.email;
  const contactRows = [showCall, showWa, showEmail].filter(Boolean).length;

  const faqs = useMemo(() => {
    const s = search.trim().toLowerCase();
    return s ? info.faqs.filter((f) => `${f.q} ${f.a}`.toLowerCase().includes(s)) : info.faqs;
  }, [info.faqs, search]);

  const copy = async (what: string, value: string) => {
    await Clipboard.setStringAsync(value);
    notify({ title: `${what} copied`, message: value, type: 'success', duration: 2000 });
  };

  const toggle = (i: number) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    tapLight();
    setOpenIdx((cur) => (cur === i ? null : i));
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.TABS.PROFILE as never));
  const version = Constants.expoConfig?.version;
  const waText = encodeURIComponent(info.whatsappMessage || '');

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <TopBar onBack={back} />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={C.accent} />}
      >
        <FadeInView>
          <LinearGradient colors={[C.accent, C.accent2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
            <View style={styles.heroBubble} />
            <View style={styles.heroIcon}><LifeBuoy size={26} color="#FFFFFF" strokeWidth={2} /></View>
            <Text style={styles.heroTitle}>We’re here to help</Text>
            <Text style={styles.heroText}>{info.note || 'Reach us any way you like — we’ll sort it out.'}</Text>
            {status ? (
              <View style={styles.heroPill}>
                <View style={[styles.heroDot, { backgroundColor: status.open ? '#86EFAC' : 'rgba(255,255,255,0.6)' }]} />
                <Text style={styles.heroPillText}>{status.label}</Text>
              </View>
            ) : !!info.hours && (
              <View style={styles.heroPill}>
                <Clock size={12} color="#FFFFFF" strokeWidth={2.2} />
                <Text style={styles.heroPillText}>{info.hours}</Text>
              </View>
            )}
          </LinearGradient>
        </FadeInView>

        {ch.chat && (
        <FadeInView delay={50}>
          <Pressable
            onPress={() => { tapSelect(); router.push(ROUTES.SUPPORT_CHAT as never); }}
            style={({ pressed }) => [styles.chatCard, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={unread ? `Chat with us, ${unread} new ${unread === 1 ? 'reply' : 'replies'}` : 'Chat with us'}
          >
            <View>
              <LinearGradient colors={['#34D399', '#16A34A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.chatIcon}>
                <MessagesSquare size={22} color="#FFFFFF" strokeWidth={2} />
              </LinearGradient>
              {online && <View style={styles.chatOnline} />}
            </View>
            <View style={styles.flex}>
              <Text style={styles.chatTitle}>Chat with us</Text>
              <Text style={[styles.chatSub, online && styles.chatSubOnline]} numberOfLines={2}>
                {!signedIn ? 'Sign in and message the Strike team right here' : online ? 'We’re online now · replies in minutes' : status && !status.open && status.backAt ? `We’re away · we’ll reply from ${status.backAt}` : 'Message us in the app — we’ll reply right here'}
              </Text>
            </View>
            {unread > 0 ? (
              <View style={styles.chatBadge}><Text style={styles.chatBadgeText}>{unread}</Text></View>
            ) : (
              <ChevronRight size={18} color={C.muted} strokeWidth={2} />
            )}
          </Pressable>
        </FadeInView>
        )}

        {contactRows > 0 && (
        <FadeInView delay={80}>
          <Text style={styles.sectionTitle}>Contact us</Text>
          <View style={styles.card}>
            {showCall && (
              <ContactRow
                icon={<Phone size={18} color="#FFFFFF" strokeWidth={2} />} colors={['#38BDF8', '#4F46E5']}
                label="Call us" value={pretty(info.phone)} hint="Opens your phone app. Long-press to copy."
                onPress={() => void open(`tel:+91${info.phone}`)} onLongPress={() => void copy('Phone number', `+91${info.phone}`)}
              />
            )}
            {showCall && (showWa || showEmail) && <View style={styles.divider} />}
            {showWa && (
              <ContactRow
                icon={<MessageCircle size={18} color="#FFFFFF" strokeWidth={2} />} colors={['#34D399', '#16A34A']}
                label="Chat on WhatsApp" value={pretty(info.whatsapp)} hint="Opens WhatsApp. Long-press to copy."
                onPress={() => void open(`whatsapp://send?phone=91${info.whatsapp}&text=${waText}`, `https://wa.me/91${info.whatsapp}?text=${waText}`)}
                onLongPress={() => void copy('WhatsApp number', `+91${info.whatsapp}`)}
              />
            )}
            {showWa && showEmail && <View style={styles.divider} />}
            {showEmail && (
              <ContactRow
                icon={<Mail size={18} color="#FFFFFF" strokeWidth={2} />} colors={[C.accent, C.accent2]}
                label="Email us" value={info.email} hint="Opens your email app. Long-press to copy."
                onPress={() => void open(`mailto:${info.email}?subject=${encodeURIComponent('Help with Strike')}`)}
                onLongPress={() => void copy('Email address', info.email)}
              />
            )}
          </View>
          <Text style={styles.tip}>Tip: long-press any option to copy it.</Text>
        </FadeInView>
        )}

        {!!info.schedule && !info.schedule.alwaysOpen && (
          <FadeInView delay={120}>
            <Text style={styles.sectionTitle}>Support hours</Text>
            <HoursCard schedule={info.schedule} todayIdx={status?.todayIdx ?? -1} />
            <Text style={styles.tip}>All times are India time.</Text>
          </FadeInView>
        )}

        <FadeInView delay={160}>
          <Text style={styles.sectionTitle}>Common questions</Text>
          {query.isLoading && info.faqs.length === 0 ? (
            <View style={[styles.card, styles.loading]}><ActivityIndicator color={C.accent} /></View>
          ) : info.faqs.length === 0 ? (
            <View style={[styles.card, styles.empty]}>
              <Text style={styles.emptyText}>Have a question? Reach us using the options above and we’ll help right away.</Text>
            </View>
          ) : (
            <>
              {info.faqs.length > 4 && (
                <View style={styles.search}>
                  <Search size={16} color={C.muted} strokeWidth={2} />
                  <TextInput
                    value={search} onChangeText={setSearch} placeholder="Search questions" placeholderTextColor={C.muted}
                    style={styles.searchInput} returnKeyType="search" accessibilityLabel="Search questions"
                  />
                  {!!search && <Pressable onPress={() => setSearch('')} hitSlop={10}><X size={16} color={C.muted} strokeWidth={2} /></Pressable>}
                </View>
              )}
              <View style={styles.card}>
                {faqs.map((f, i) => (
                  <View key={`${f.q}-${i}`}>
                    {i > 0 && <View style={styles.divider} />}
                    <FaqItem faq={f} open={openIdx === i} onToggle={() => toggle(i)} />
                  </View>
                ))}
                {faqs.length === 0 && <Text style={[styles.emptyText, styles.emptyPad]}>No questions match “{search}”. Ask us directly above.</Text>}
              </View>
            </>
          )}
        </FadeInView>

        <FadeInView delay={240}>
          <View style={[styles.card, styles.legalCard]}>
            <Pressable style={({ pressed }) => [styles.legalRow, pressed && styles.pressed]} onPress={() => router.push(ROUTES.LEGAL.TERMS as never)}>
              <FileText size={17} color={C.secondary} strokeWidth={1.9} />
              <Text style={styles.legalText}>Terms & Conditions</Text>
              <ChevronRight size={16} color={C.muted} strokeWidth={2} />
            </Pressable>
            <View style={styles.divider} />
            <Pressable style={({ pressed }) => [styles.legalRow, pressed && styles.pressed]} onPress={() => router.push(ROUTES.LEGAL.PRIVACY as never)}>
              <ShieldCheck size={17} color={C.secondary} strokeWidth={1.9} />
              <Text style={styles.legalText}>Privacy Policy</Text>
              <ChevronRight size={16} color={C.muted} strokeWidth={2} />
            </Pressable>
          </View>
          {!!version && <Text style={styles.version}>Strike v{version}</Text>}
        </FadeInView>
      </ScrollView>
    </SafeAreaView>
  );
}

// No `fontWeight` alongside Manrope families — on Android that combo can drop the custom font.
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  flex: { flex: 1 },
  pressed: { opacity: 0.6 },

  topBar: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface,
    paddingHorizontal: 12, paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border,
  },
  backBtn: { width: 36, height: 36, borderRadius: 11, backgroundColor: C.bg, justifyContent: 'center', alignItems: 'center' },
  topBarTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontFamily: ManropeWeights.bold, color: C.primary, letterSpacing: -0.2 },
  topBarSpacer: { width: 36 },

  content: { padding: 16, paddingBottom: 40 },

  hero: { borderRadius: 24, padding: 20, overflow: 'hidden' },
  heroBubble: { position: 'absolute', right: -40, top: -40, width: 150, height: 150, borderRadius: 75, backgroundColor: 'rgba(255,255,255,0.12)' },
  heroIcon: { width: 48, height: 48, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.2)', justifyContent: 'center', alignItems: 'center' },
  heroTitle: { marginTop: 14, fontSize: 20, fontFamily: ManropeWeights.extraBold, color: '#FFFFFF', letterSpacing: -0.3 },
  heroText: { marginTop: 4, fontSize: 13, lineHeight: 19, fontFamily: ManropeWeights.medium, color: 'rgba(255,255,255,0.9)' },
  heroPill: {
    marginTop: 12, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5,
  },
  heroDot: { width: 7, height: 7, borderRadius: 4 },
  heroPillText: { fontSize: 11, fontFamily: ManropeWeights.semiBold, color: '#FFFFFF' },

  chatCard: {
    marginTop: 16, flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: C.surface,
    borderRadius: 20, paddingHorizontal: 16, paddingVertical: 16, borderWidth: 1, borderColor: '#D1FAE5',
  },
  chatIcon: { width: 48, height: 48, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
  chatOnline: { position: 'absolute', right: -2, bottom: -2, width: 14, height: 14, borderRadius: 7, backgroundColor: '#22C55E', borderWidth: 2.5, borderColor: C.surface },
  chatTitle: { fontSize: 16, fontFamily: ManropeWeights.extraBold, color: C.primary, letterSpacing: -0.2 },
  chatSub: { marginTop: 2, fontSize: 12.5, lineHeight: 17, fontFamily: ManropeWeights.medium, color: C.secondary },
  chatSubOnline: { color: '#16A34A' },
  chatBadge: { minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 7, backgroundColor: '#16A34A', alignItems: 'center', justifyContent: 'center' },
  chatBadgeText: { fontSize: 12, fontFamily: ManropeWeights.bold, color: '#FFFFFF' },

  sectionTitle: { marginTop: 22, marginBottom: 10, marginLeft: 4, fontSize: 13, fontFamily: ManropeWeights.bold, color: C.secondary, letterSpacing: 0.2 },
  card: { backgroundColor: C.surface, borderRadius: 20, overflow: 'hidden' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: C.border, marginLeft: 16 },

  contactRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14 },
  contactIcon: { width: 42, height: 42, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  contactLabel: { fontSize: 15, fontFamily: ManropeWeights.bold, color: C.primary },
  contactValue: { marginTop: 2, fontSize: 13, fontFamily: ManropeWeights.medium, color: C.secondary },
  tip: { marginTop: 8, marginLeft: 4, fontSize: 11, fontFamily: ManropeWeights.medium, color: C.muted },

  hoursCard: { paddingVertical: 6 },
  hoursRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 9, marginHorizontal: 6, borderRadius: 12 },
  hoursRowToday: { backgroundColor: '#FEF2EF' },
  hoursDay: { fontSize: 13.5, fontFamily: ManropeWeights.medium, color: C.secondary },
  hoursTime: { fontSize: 13.5, fontFamily: ManropeWeights.semiBold, color: C.primary },
  hoursClosed: { color: C.muted, fontFamily: ManropeWeights.medium },
  hoursToday: { color: C.accent, fontFamily: ManropeWeights.bold },

  search: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.surface, borderRadius: 14,
    paddingHorizontal: 12, paddingVertical: Platform.OS === 'ios' ? 11 : 4, marginBottom: 10,
  },
  searchInput: { flex: 1, fontSize: 14, fontFamily: ManropeWeights.medium, color: C.primary },

  faq: { paddingHorizontal: 16 },
  faqHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 15 },
  faqQ: { flex: 1, fontSize: 14, lineHeight: 20, fontFamily: ManropeWeights.semiBold, color: C.primary },
  faqA: { paddingBottom: 15, paddingRight: 24, fontSize: 13, lineHeight: 20, fontFamily: ManropeWeights.regular, color: C.secondary },

  loading: { paddingVertical: 28, alignItems: 'center' },
  empty: { padding: 18 },
  emptyText: { fontSize: 13, lineHeight: 19, fontFamily: ManropeWeights.medium, color: C.secondary, textAlign: 'center' },
  emptyPad: { padding: 18 },

  legalCard: { marginTop: 22 },
  legalRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  legalText: { flex: 1, fontSize: 14, fontFamily: ManropeWeights.semiBold, color: C.primary },
  version: { marginTop: 14, textAlign: 'center', fontSize: 11, fontFamily: ManropeWeights.medium, color: C.muted },
});
