// Privacy & Security — live device permission status (with a shortcut to the
// phone's settings), what Strike stores and why, policy links, and the
// customer's data rights (correct, export, delete — requested through the
// in-app support chat with a pre-filled message the customer reviews first).

import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  AppState,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import * as ExpoLocation from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as ImagePicker from 'expo-image-picker';
import Constants from 'expo-constants';
import {
  ArrowLeft,
  Bell,
  Camera,
  ChevronRight,
  Database,
  Download,
  Eraser,
  FileText,
  ImageIcon,
  KeyRound,
  Lock,
  MapPin,
  PencilLine,
  ShieldCheck,
  Smartphone,
  UserX,
} from 'lucide-react-native';

import { ROUTES } from '@/constants/routes';
import { ManropeWeights } from '@/constants/theme';
import { SUPPORT_EMAIL } from '@/constants/legal';
import { useAuthStore } from '@/store/authStore';
import { useProfile } from '@/hooks/useProfile';
import { FadeInView } from '@/components/ui/FadeInView';
import { notify } from '@/services/notificationService';
import { tapLight, tapWarning } from '@/utils/haptics';

const C = {
  accent: '#D63527',
  green: '#15803D',
  greenSoft: '#EAF7EF',
  amber: '#B45309',
  amberSoft: '#FFF5E0',
  bg: '#F4F4F8',
  surface: '#FFFFFF',
  border: '#ECECF1',
  primary: '#0D0D0D',
  secondary: '#5C5C5C',
  muted: '#9A9AA0',
} as const;

type PermState = 'granted' | 'limited' | 'denied' | 'unknown';

interface Perms {
  location: PermState;
  notifications: PermState;
  camera: PermState;
  photos: PermState;
}

const INITIAL: Perms = { location: 'unknown', notifications: 'unknown', camera: 'unknown', photos: 'unknown' };

function toState(p: { granted?: boolean; status?: string; accessPrivileges?: string } | null | undefined): PermState {
  if (!p) return 'unknown';
  if (p.accessPrivileges === 'limited') return 'limited';
  if (p.granted || p.status === 'granted') return 'granted';
  if (p.status === 'denied') return 'denied';
  return 'unknown';
}

async function readPermissions(): Promise<Perms> {
  const safe = async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch { return null; } };
  const [loc, notif, cam, lib] = await Promise.all([
    safe(() => ExpoLocation.getForegroundPermissionsAsync()),
    safe(() => Notifications.getPermissionsAsync()),
    safe(() => ImagePicker.getCameraPermissionsAsync()),
    safe(() => ImagePicker.getMediaLibraryPermissionsAsync()),
  ]);
  return {
    location: toState(loc),
    notifications: toState(notif),
    camera: toState(cam),
    photos: toState(lib as { granted?: boolean; status?: string; accessPrivileges?: string } | null),
  };
}

function maskPhone(phone?: string | null): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '').slice(-10);
  if (digits.length < 4) return phone;
  return `+91 ••••• ${digits.slice(-5)}`;
}

// ── Pieces ────────────────────────────────────────────────────────────────────

function Section({ title, children, delay }: { title: string; children: React.ReactNode; delay: number }) {
  return (
    <FadeInView delay={delay} style={{ marginTop: 22 }}>
      <Text style={styles.sectionLabel}>{title}</Text>
      <View style={styles.group}>{children}</View>
    </FadeInView>
  );
}

function Divider() {
  return <View style={styles.divider} />;
}

function StatusPill({ state }: { state: PermState }) {
  const map: Record<PermState, { label: string; bg: string; fg: string }> = {
    granted: { label: 'Allowed', bg: C.greenSoft, fg: C.green },
    limited: { label: 'Limited', bg: C.amberSoft, fg: C.amber },
    denied: { label: 'Off', bg: '#F1F1F4', fg: C.secondary },
    unknown: { label: 'Not asked', bg: '#F1F1F4', fg: C.muted },
  };
  const s = map[state];
  return (
    <View style={[styles.pill, { backgroundColor: s.bg }]}>
      <View style={[styles.pillDot, { backgroundColor: s.fg }]} />
      <Text style={[styles.pillText, { color: s.fg }]}>{s.label}</Text>
    </View>
  );
}

function PermissionRow({
  icon, tint, label, why, state, onPress,
}: { icon: React.ReactNode; tint: string; label: string; why: string; state: PermState; onPress: () => void }) {
  return (
    <Pressable style={({ pressed }) => [styles.row, pressed && styles.rowPressed]} onPress={() => { tapLight(); onPress(); }}>
      <View style={[styles.rowIcon, { backgroundColor: tint }]}>{icon}</View>
      <View style={styles.rowBody}>
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={styles.rowSub}>{why}</Text>
      </View>
      <StatusPill state={state} />
    </Pressable>
  );
}

function ActionRow({
  icon, tint, label, sub, onPress, danger,
}: { icon: React.ReactNode; tint: string; label: string; sub?: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable style={({ pressed }) => [styles.row, pressed && styles.rowPressed]} onPress={() => { tapLight(); onPress(); }}>
      <View style={[styles.rowIcon, { backgroundColor: tint }]}>{icon}</View>
      <View style={styles.rowBody}>
        <Text style={[styles.rowLabel, danger && { color: C.accent }]}>{label}</Text>
        {sub ? <Text style={styles.rowSub}>{sub}</Text> : null}
      </View>
      <ChevronRight size={18} color={danger ? C.accent : '#C4C4CA'} strokeWidth={2} />
    </Pressable>
  );
}

function DataRow({ icon, label, detail }: { icon: React.ReactNode; label: string; detail: string }) {
  return (
    <View style={styles.dataRow}>
      <View style={styles.dataIcon}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={styles.dataLabel}>{label}</Text>
        <Text style={styles.dataDetail}>{detail}</Text>
      </View>
    </View>
  );
}

// ── Screen ────────────────────────────────────────────────────────────────────

export default function PrivacySecurityScreen() {
  const router = useRouter();
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const profile = useProfile(signedIn).data;
  const [perms, setPerms] = useState<Perms>(INITIAL);

  const refresh = useCallback(() => {
    void readPermissions().then(setPerms);
  }, []);

  useEffect(() => {
    refresh();
    // Re-check when the customer comes back from the phone's Settings app.
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') refresh(); });
    return () => sub.remove();
  }, [refresh]);

  const allowedCount = Object.values(perms).filter((p) => p === 'granted' || p === 'limited').length;
  const openSettings = () => { void Linking.openSettings(); };

  const askInChat = (draft: string) => {
    router.push({ pathname: ROUTES.SUPPORT_CHAT, params: { draft } } as never);
  };

  const requestDeletion = () => {
    tapWarning();
    Alert.alert(
      'Delete your account?',
      'We’ll open a chat with our team with a deletion request ready to send. '
        + 'Once confirmed, your profile, saved stores and device data are erased. Records we must keep by law '
        + '(payments, invoices) are retained only as long as required. Unused card balances can’t be recovered.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          style: 'destructive',
          onPress: () => askInChat('Hi Strike team, I want to delete my Strike account and personal data. Please confirm the next steps.'),
        },
      ],
    );
  };

  const clearCache = async () => {
    try {
      await Promise.all([Image.clearDiskCache(), Image.clearMemoryCache()]);
      notify({ title: 'Cache cleared', message: 'Saved pictures were removed from this phone.', type: 'success' });
    } catch {
      notify({ title: 'Couldn’t clear cache', message: 'Please try again.', type: 'error' });
    }
  };

  const version = Constants.expoConfig?.version ?? '';

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <ScrollView contentContainerStyle={{ paddingBottom: 48 }} showsVerticalScrollIndicator={false}>
        {/* Hero */}
        <LinearGradient colors={['#15803D', '#0F766E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={styles.blobA} />
          <View style={styles.blobB} />
          <View style={styles.heroTop}>
            <Pressable style={styles.heroBtn} onPress={() => router.back()} hitSlop={10}>
              <ArrowLeft size={20} color="#fff" strokeWidth={2.2} />
            </Pressable>
            <Text style={styles.heroTitle}>Privacy & Security</Text>
            <View style={{ width: 38 }} />
          </View>
          <FadeInView style={styles.heroBody}>
            <View style={styles.heroShield}>
              <ShieldCheck size={30} color="#fff" strokeWidth={2} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroBig}>Your account is protected</Text>
              <Text style={styles.heroSub}>
                {profile?.phone ? `Signed in with OTP on ${maskPhone(profile.phone)}` : 'Signed in with a one-time password'}
              </Text>
            </View>
          </FadeInView>
          <View style={styles.heroStats}>
            <View style={styles.heroStat}>
              <Lock size={14} color="#fff" strokeWidth={2.2} />
              <Text style={styles.heroStatText}>Encrypted connection</Text>
            </View>
            <View style={styles.heroStat}>
              <KeyRound size={14} color="#fff" strokeWidth={2.2} />
              <Text style={styles.heroStatText}>No passwords stored</Text>
            </View>
          </View>
        </LinearGradient>

        <View style={styles.body}>
          {/* Permissions */}
          <Section title={`APP PERMISSIONS · ${allowedCount}/4 ALLOWED`} delay={60}>
            <PermissionRow
              icon={<MapPin size={17} color="#0369A1" strokeWidth={2} />} tint="#EFF6FF"
              label="Location" why="Shows stores near you and distances"
              state={perms.location} onPress={openSettings}
            />
            <Divider />
            <PermissionRow
              icon={<Bell size={17} color="#9333EA" strokeWidth={2} />} tint="#FDF4FF"
              label="Notifications" why="Card, redemption and chat updates"
              state={perms.notifications} onPress={openSettings}
            />
            <Divider />
            <PermissionRow
              icon={<Camera size={17} color="#B45309" strokeWidth={2} />} tint="#FFFBEB"
              label="Camera" why="Profile photo and chat pictures"
              state={perms.camera} onPress={openSettings}
            />
            <Divider />
            <PermissionRow
              icon={<ImageIcon size={17} color="#BE185D" strokeWidth={2} />} tint="#FDEEF5"
              label="Photos" why="Pick a picture to upload"
              state={perms.photos} onPress={openSettings}
            />
          </Section>
          <Text style={styles.hint}>Tap any permission to change it in your phone’s settings. Strike only asks when a feature needs it.</Text>

          {/* What we keep */}
          <Section title="WHAT WE KEEP" delay={120}>
            <View style={{ padding: 14, gap: 14 }}>
              <DataRow icon={<Smartphone size={15} color={C.secondary} strokeWidth={2} />} label="Account" detail="Your name, mobile number, email and photo — to sign you in and personalise the app." />
              <DataRow icon={<Database size={15} color={C.secondary} strokeWidth={2} />} label="Cards & redemptions" detail="Cards you buy, balances and where you redeem — so your wallet is always correct." />
              <DataRow icon={<MapPin size={15} color={C.secondary} strokeWidth={2} />} label="Approximate location" detail="Only while you use the app, to find nearby stores. Never sold or shared for ads." />
              <DataRow icon={<Lock size={15} color={C.secondary} strokeWidth={2} />} label="Payments" detail="Handled by Razorpay. We never see or store your card or UPI PIN." />
            </View>
          </Section>

          {/* Your rights */}
          <Section title="YOUR DATA, YOUR CHOICE" delay={180}>
            <ActionRow
              icon={<PencilLine size={17} color="#0369A1" strokeWidth={2} />} tint="#EFF6FF"
              label="Edit my details" sub="Name, email, gender and photo"
              onPress={() => router.push(ROUTES.PROFILE_EDIT as never)}
            />
            <Divider />
            <ActionRow
              icon={<Download size={17} color="#0F766E" strokeWidth={2} />} tint="#E7F7F5"
              label="Request a copy of my data" sub="We’ll send it to you within 30 days"
              onPress={() => askInChat('Hi Strike team, please send me a copy of the personal data you hold about my account.')}
            />
            <Divider />
            <ActionRow
              icon={<Bell size={17} color="#9333EA" strokeWidth={2} />} tint="#FDF4FF"
              label="Notification preferences" sub="Choose what we alert you about"
              onPress={() => router.push(ROUTES.SETTINGS.NOTIFICATIONS as never)}
            />
            <Divider />
            <ActionRow
              icon={<Eraser size={17} color="#B45309" strokeWidth={2} />} tint="#FFFBEB"
              label="Clear saved pictures" sub="Frees space on this phone"
              onPress={() => void clearCache()}
            />
          </Section>

          {/* Policies */}
          <Section title="POLICIES" delay={240}>
            <ActionRow
              icon={<ShieldCheck size={17} color={C.green} strokeWidth={2} />} tint={C.greenSoft}
              label="Privacy Policy" onPress={() => router.push(ROUTES.LEGAL.PRIVACY as never)}
            />
            <Divider />
            <ActionRow
              icon={<FileText size={17} color="#475569" strokeWidth={2} />} tint="#F1F5F9"
              label="Terms & Conditions" onPress={() => router.push(ROUTES.LEGAL.TERMS as never)}
            />
          </Section>

          {/* Danger zone */}
          <Section title="ACCOUNT" delay={300}>
            <ActionRow
              icon={<UserX size={17} color={C.accent} strokeWidth={2} />} tint="#FEF0EE"
              label="Delete my account" sub="Permanently erase your profile and data"
              onPress={requestDeletion} danger
            />
          </Section>

          <FadeInView delay={340}>
            <View style={styles.footer}>
              <Text style={styles.footerText}>
                Questions about your privacy? Write to{' '}
                <Text style={styles.footerLink} onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}>{SUPPORT_EMAIL}</Text>
              </Text>
              {version ? <Text style={styles.version}>Strike v{version} · {Platform.OS === 'ios' ? 'iOS' : 'Android'}</Text> : null}
            </View>
          </FadeInView>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const shadow = Platform.select({
  ios: { shadowColor: '#1A1A2E', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.06, shadowRadius: 12 },
  android: { elevation: 1 },
});

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },

  hero: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 20, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden' },
  blobA: { position: 'absolute', width: 200, height: 200, borderRadius: 100, backgroundColor: 'rgba(255,255,255,0.10)', top: -80, right: -50 },
  blobB: { position: 'absolute', width: 130, height: 130, borderRadius: 65, backgroundColor: 'rgba(255,255,255,0.07)', bottom: -60, left: 20 },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroBtn: { width: 38, height: 38, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.2)', justifyContent: 'center', alignItems: 'center' },
  heroTitle: { fontSize: 17, fontFamily: ManropeWeights.bold, color: '#fff' },
  heroBody: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 20 },
  heroShield: { width: 58, height: 58, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.2)', justifyContent: 'center', alignItems: 'center' },
  heroBig: { fontSize: 19, fontFamily: ManropeWeights.extraBold, color: '#fff', letterSpacing: -0.3 },
  heroSub: { fontSize: 12.5, fontFamily: ManropeWeights.medium, color: 'rgba(255,255,255,0.88)', marginTop: 3 },
  heroStats: { flexDirection: 'row', gap: 8, marginTop: 16 },
  heroStat: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.16)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14 },
  heroStatText: { fontSize: 11.5, fontFamily: ManropeWeights.semiBold, color: '#fff' },

  body: { paddingHorizontal: 16 },
  sectionLabel: { fontSize: 11.5, fontFamily: ManropeWeights.bold, color: C.muted, letterSpacing: 0.6, marginBottom: 8, marginLeft: 4 },
  group: { backgroundColor: C.surface, borderRadius: 20, borderWidth: 1, borderColor: C.border, overflow: 'hidden', ...shadow },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#E6E6EB', marginLeft: 62 },
  hint: { fontSize: 12, fontFamily: ManropeWeights.medium, color: C.muted, marginTop: 8, marginHorizontal: 6, lineHeight: 17 },

  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 13 },
  rowPressed: { backgroundColor: '#F8F8FA' },
  rowIcon: { width: 36, height: 36, borderRadius: 11, justifyContent: 'center', alignItems: 'center' },
  rowBody: { flex: 1 },
  rowLabel: { fontSize: 14.5, fontFamily: ManropeWeights.semiBold, color: C.primary },
  rowSub: { fontSize: 12, fontFamily: ManropeWeights.medium, color: C.muted, marginTop: 1 },

  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, height: 24, borderRadius: 12 },
  pillDot: { width: 6, height: 6, borderRadius: 3 },
  pillText: { fontSize: 11.5, fontFamily: ManropeWeights.bold },

  dataRow: { flexDirection: 'row', gap: 12 },
  dataIcon: { width: 30, height: 30, borderRadius: 10, backgroundColor: '#F3F3F6', justifyContent: 'center', alignItems: 'center' },
  dataLabel: { fontSize: 13.5, fontFamily: ManropeWeights.bold, color: C.primary },
  dataDetail: { fontSize: 12.5, fontFamily: ManropeWeights.medium, color: C.secondary, lineHeight: 18, marginTop: 1 },

  footer: { alignItems: 'center', marginTop: 26, gap: 6, paddingHorizontal: 20 },
  footerText: { fontSize: 12.5, fontFamily: ManropeWeights.medium, color: C.secondary, textAlign: 'center', lineHeight: 18 },
  footerLink: { fontFamily: ManropeWeights.bold, color: C.green },
  version: { fontSize: 11, fontFamily: ManropeWeights.medium, color: C.muted },
});
