// Chat with us — /support/chat. A WhatsApp-style conversation with the Strike team, answered from
// the admin panel's Support chat page.
//
// While open, the screen polls for new messages every few seconds (and right away when a
// SUPPORT_CHAT push lands — notificationService invalidates the 'support-chat' queries). Our own
// messages appear instantly and are confirmed (✓), then turn blue (✓✓) once someone at Strike
// has read them. Team replies play the chat sound here; outside this screen they arrive as a push
// / in-app banner with the same sound.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Animated, AppState, Easing, FlatList, KeyboardAvoidingView, Linking, Modal, Platform, Pressable,
  StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAndroidKeyboardHeight } from '@/hooks/useKeyboardHeight';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useAudioPlayer } from 'expo-audio';
import {
  AlertCircle, ArrowLeft, Camera, Check, CheckCheck, CheckCircle2, Clock3, ImagePlus, LifeBuoy, Phone, RotateCw, SendHorizontal, X,
} from 'lucide-react-native';

import { chatApi, type ChatMessage, type ChatView } from '@/api/chat.api';
import { SUPPORT_FALLBACK, supportApi } from '@/api/support.api';
import { supportStatus } from '@/utils/supportHours';
import { ROUTES } from '@/constants/routes';
import { ManropeWeights } from '@/constants/theme';
import { useProfile } from '@/hooks/useProfile';
import { supportChatKeys } from '@/hooks/useSupportChat';
import { notify, setChatScreenOpen } from '@/services/notificationService';
import { useAuthStore } from '@/store/authStore';
import { tapLight, tapSelect } from '@/utils/haptics';
import { resolveMediaUrl } from '@/utils/media';

const C = {
  accent: '#D63527',
  accent2: '#FF6A00',
  bg: '#F2F2F7',
  wall: '#F3EEE8',
  surface: '#FFFFFF',
  border: '#E8E8ED',
  primary: '#0D0D0D',
  secondary: '#5C5C5C',
  muted: '#AEAEB2',
  mine: '#FFE6DA',
  green: '#16A34A',
  blue: '#0EA5E9',
  danger: '#DC2626',
} as const;

const POLL_MS = 3000;
const MAX_TEXT = 2000;

const QUICK_STARTS = [
  'My payment went through but I don’t see the card',
  'The store couldn’t use my card',
  'I’d like a refund',
  'Something else',
];

/** A message on screen: saved ones, plus ours still on the way (or failed). */
interface Shown extends ChatMessage {
  pending?: boolean;
  failed?: boolean;
  localUri?: string;
  mime?: string;
}

type Row = { kind: 'day'; key: string; label: string } | { kind: 'msg'; key: string; m: Shown; grouped: boolean };

const newClientId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

function clock(iso: string) {
  const d = new Date(iso);
  let h = d.getHours();
  const m = d.getMinutes();
  const ap = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return `${h}:${m < 10 ? '0' : ''}${m} ${ap}`;
}

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date();
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

function merge(list: Shown[], incoming: ChatMessage[]): Shown[] {
  if (!incoming.length) return list;
  const have = new Set(list.filter((m) => m.id > 0).map((m) => m.id));
  const fresh = incoming.filter((m) => !have.has(m.id));
  const confirmed = new Set(fresh.map((m) => m.clientId).filter(Boolean));
  const kept = list.filter((m) => !(m.id < 0 && m.clientId && confirmed.has(m.clientId)));
  return [...kept, ...fresh].sort((a, b) => {
    if (a.id > 0 && b.id > 0) return a.id - b.id;
    if (a.id < 0 && b.id < 0) return a.createdAt.localeCompare(b.createdAt);
    return a.id < 0 ? 1 : -1;
  });
}

// ── Small pieces ─────────────────────────────────────────────────────────────

function TypingDots({ color = C.secondary }: { color?: string }) {
  const [dots] = useState(() => [0, 1, 2].map(() => new Animated.Value(0)));
  useEffect(() => {
    const loops = dots.map((v, i) =>
      Animated.loop(Animated.sequence([
        Animated.delay(i * 150),
        Animated.timing(v, { toValue: 1, duration: 300, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 300, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        Animated.delay((2 - i) * 150),
      ])),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [dots]);
  return (
    <View style={styles.dots}>
      {dots.map((v, i) => (
        <Animated.View key={i} style={[styles.dot, { backgroundColor: color, opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }), transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -3] }) }] }]} />
      ))}
    </View>
  );
}

function PopIn({ children, from }: { children: React.ReactNode; from: 'left' | 'right' }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.spring(v, { toValue: 1, tension: 140, friction: 12, useNativeDriver: true }).start();
  }, [v]);
  return (
    <Animated.View style={{
      opacity: v,
      transform: [
        { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [from === 'right' ? 16 : -16, 0] }) },
        { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) },
      ],
    }}>
      {children}
    </Animated.View>
  );
}

function Bubble({ m, grouped, read, onImage, onRetry }: {
  m: Shown; grouped: boolean; read: boolean; onImage: (uri: string) => void; onRetry: (m: Shown) => void;
}) {
  if (m.from === 'SYSTEM') {
    return (
      <View style={styles.systemWrap}>
        <View style={styles.systemPill}>
          <CheckCircle2 size={12} color={C.green} strokeWidth={2.2} />
          <Text style={styles.systemText}>{m.text === 'Marked as resolved' ? 'Marked as resolved by Strike' : m.text} · {clock(m.createdAt)}</Text>
        </View>
      </View>
    );
  }
  const mine = m.from === 'USER';
  const img = m.localUri ?? resolveMediaUrl(m.imageUrl);
  return (
    <PopIn from={mine ? 'right' : 'left'}>
      <View style={[styles.row, mine ? styles.rowMine : styles.rowTheirs, { marginTop: grouped ? 2 : 8 }]}>
        <Pressable
          disabled={!m.failed}
          onPress={() => onRetry(m)}
          style={[
            styles.bubble,
            mine ? styles.bubbleMine : styles.bubbleTheirs,
            !grouped && (mine ? styles.tailMine : styles.tailTheirs),
            m.failed && styles.bubbleFailed,
          ]}
        >
          {!mine && !grouped && !!m.senderName && <Text style={styles.sender}>{m.senderName} · Strike</Text>}
          {!!img && (
            <Pressable onPress={() => onImage(img)} style={styles.photoWrap}>
              <Image source={{ uri: img }} style={styles.photo} contentFit="cover" transition={150} />
              {m.pending && <View style={styles.photoBusy}><ActivityIndicator color="#FFFFFF" /></View>}
            </Pressable>
          )}
          {!!m.text && <Text style={styles.msgText}>{m.text}</Text>}
          <View style={styles.meta}>
            <Text style={styles.time}>{clock(m.createdAt)}</Text>
            {mine && (m.failed ? <AlertCircle size={13} color={C.danger} strokeWidth={2.2} />
              : m.pending ? <Clock3 size={11} color={C.muted} strokeWidth={2.2} />
                : read ? <CheckCheck size={14} color={C.blue} strokeWidth={2.2} />
                  : <Check size={14} color={C.muted} strokeWidth={2.2} />)}
          </View>
          {m.failed && (
            <View style={styles.retry}>
              <RotateCw size={11} color={C.danger} strokeWidth={2.4} />
              <Text style={styles.retryText}>Not sent · tap to try again</Text>
            </View>
          )}
        </Pressable>
      </View>
    </PopIn>
  );
}

// ── Screen ───────────────────────────────────────────────────────────────────

export default function SupportChatScreen() {
  const router = useRouter();
  // Optional pre-filled message, e.g. from Privacy & Security's account-deletion request.
  const { draft } = useLocalSearchParams<{ draft?: string }>();
  const keyboardHeight = useAndroidKeyboardHeight();
  const qc = useQueryClient();
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const profile = useProfile(signedIn);
  const info = useQuery({ queryKey: ['app-support'], queryFn: supportApi.get, staleTime: 5 * 60_000 }).data ?? SUPPORT_FALLBACK;
  const ping = useAudioPlayer(require('@/assets/sounds/chat_message.wav'));
  // Kept in a ref so polling below never restarts just because the player object changed.
  const pingRef = useRef(ping);
  useEffect(() => { pingRef.current = ping; }, [ping]);

  const [messages, setMessages] = useState<Shown[]>([]);
  const [status, setStatus] = useState<ChatView['status']>('NEW');
  const [teamReadAt, setTeamReadAt] = useState<string | null>(null);
  const [teamTyping, setTeamTyping] = useState<string | null>(null);
  const [teamOnline, setTeamOnline] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [text, setText] = useState(() => (typeof draft === 'string' ? draft : ''));
  const [photo, setPhoto] = useState<{ uri: string; mime: string } | null>(null);
  const [viewer, setViewer] = useState<string | null>(null);

  const lastId = useRef(0);
  const lastTypingPing = useRef(0);
  const input = useRef<TextInput>(null);
  const [sendScale] = useState(() => new Animated.Value(1));

  const back = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.SUPPORT as never));

  // Tell the push handler we're on screen (no banner over the conversation).
  useEffect(() => {
    setChatScreenOpen(true);
    return () => setChatScreenOpen(false);
  }, []);

  const markRead = useCallback(() => {
    void chatApi.read().then(() => qc.invalidateQueries({ queryKey: supportChatKeys.unread })).catch(() => undefined);
  }, [qc]);

  const poll = useCallback(async (first: boolean) => {
    const res = await chatApi.get(first ? {} : { after: lastId.current });
    const newest = res.messages.reduce((m, x) => Math.max(m, x.id), lastId.current);
    const fromTeam = res.messages.filter((m) => m.from === 'ADMIN');
    lastId.current = newest;
    setMessages((cur) => (first ? merge([], res.messages) : merge(cur, res.messages)));
    setStatus(res.status);
    setTeamReadAt(res.teamReadAt ?? null);
    setTeamTyping(res.teamTyping ? (res.teamTypingName ?? 'Strike') : null);
    setTeamOnline(res.teamOnline);
    if (first) setHasMore(res.hasMore);
    if (!first && fromTeam.length) {
      try { void pingRef.current.seekTo(0); pingRef.current.play(); } catch { /* sound is a nice-to-have */ }
    }
    if (res.unread > 0) markRead();
  }, [markRead]);

  // First load + polling while the screen is open and the app is in front.
  useEffect(() => {
    if (!signedIn) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let active = AppState.currentState === 'active';

    const tick = async (first: boolean) => {
      try {
        await poll(first);
        if (first && !stopped) { setLoading(false); setLoadError(false); }
      } catch {
        if (first && !stopped) { setLoading(false); setLoadError(true); }
      } finally {
        if (!stopped && active) timer = setTimeout(() => void tick(false), POLL_MS);
      }
    };
    void tick(true);

    const sub = AppState.addEventListener('change', (s) => {
      const nowActive = s === 'active';
      if (nowActive && !active) { active = true; clearTimeout(timer); void tick(false); }
      if (!nowActive) { active = false; clearTimeout(timer); }
    });
    return () => { stopped = true; clearTimeout(timer); sub.remove(); };
  }, [signedIn, poll]);

  // A SUPPORT_CHAT push while on screen invalidates this key — fetch straight away.
  useQuery({
    queryKey: [...supportChatKeys.all, 'live'],
    queryFn: async () => { if (lastId.current) await poll(false); return Date.now(); },
    enabled: signedIn && !loading,
    staleTime: Infinity,
  });

  const loadOlder = async () => {
    const oldest = messages.find((m) => m.id > 0)?.id;
    if (!oldest || loadingOlder || !hasMore) return;
    setLoadingOlder(true);
    try {
      const res = await chatApi.get({ before: oldest });
      setMessages((cur) => merge(cur, res.messages));
      setHasMore(res.messages.length >= 50);
    } catch {
      // try again on the next scroll
    } finally {
      setLoadingOlder(false);
    }
  };

  const deliver = useCallback((m: Shown) => {
    setMessages((cur) => cur.map((x) => (x.clientId === m.clientId ? { ...x, pending: true, failed: false } : x)));
    const req = m.localUri
      ? chatApi.sendPhoto(m.localUri, m.mime ?? 'image/jpeg', m.text ?? '', m.clientId!)
      : chatApi.send(m.text ?? '', m.clientId!);
    req.then((saved) => {
      setMessages((cur) => merge(cur, [saved]));
      setStatus('OPEN');
    }).catch((e: unknown) => {
      setMessages((cur) => cur.map((x) => (x.clientId === m.clientId ? { ...x, pending: false, failed: true } : x)));
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
      if (msg) notify({ title: 'Message not sent', message: msg, type: 'error' });
    });
  }, []);

  const send = () => {
    const body = text.trim();
    if (!body && !photo) return;
    if (body.length > MAX_TEXT) {
      notify({ title: 'That’s a long message', message: `Please keep it under ${MAX_TEXT} characters.`, type: 'warning' });
      return;
    }
    tapSelect();
    Animated.sequence([
      Animated.timing(sendScale, { toValue: 0.8, duration: 80, useNativeDriver: true }),
      Animated.spring(sendScale, { toValue: 1, tension: 220, friction: 6, useNativeDriver: true }),
    ]).start();
    const m: Shown = {
      id: -Date.now(), from: 'USER', senderName: null, text: body || null, imageUrl: null,
      createdAt: new Date().toISOString(), clientId: newClientId(), pending: true,
      localUri: photo?.uri, mime: photo?.mime,
    };
    setMessages((cur) => [...cur, m]);
    setText('');
    setPhoto(null);
    deliver(m);
  };

  const onChangeText = (v: string) => {
    setText(v);
    const now = Date.now();
    if (v.trim() && now - lastTypingPing.current > 3000) {
      lastTypingPing.current = now;
      void chatApi.typing().catch(() => undefined);
    }
  };

  const pickPhoto = async (camera: boolean) => {
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (perm.status !== 'granted') {
      Alert.alert('Permission needed', `Please allow access to your ${camera ? 'camera' : 'photos'} in Settings to send a picture.`);
      return;
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7 };
    const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    if (a.fileSize && a.fileSize > 5 * 1024 * 1024) {
      notify({ title: 'Picture too large', message: 'Please choose a picture under 5 MB.', type: 'warning' });
      return;
    }
    setPhoto({ uri: a.uri, mime: a.mimeType ?? 'image/jpeg' });
    input.current?.focus();
  };

  const attach = () => {
    tapLight();
    Alert.alert('Send a picture', 'A screenshot or photo helps us sort things out faster.', [
      { text: 'Take a photo', onPress: () => void pickPhoto(true) },
      { text: 'Choose from gallery', onPress: () => void pickPhoto(false) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  // Newest at the bottom: an inverted list fed newest-first, with day separators.
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    messages.forEach((m, i) => {
      const prev = messages[i - 1];
      const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
      if (newDay) out.push({ kind: 'day', key: `d-${m.createdAt.slice(0, 10)}-${i}`, label: dayLabel(m.createdAt) });
      const grouped = !!prev && !newDay && prev.from === m.from
        && new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60_000;
      out.push({ kind: 'msg', key: m.clientId ?? String(m.id), m, grouped });
    });
    return out.reverse();
  }, [messages]);

  const readAt = teamReadAt ? new Date(teamReadAt).getTime() : 0;
  const firstName = (profile.data?.name ?? '').trim().split(/\s+/)[0];
  const canSend = !!text.trim() || !!photo;

  const hours = supportStatus(info.schedule);
  const subtitle = teamTyping
    ? null
    : teamOnline
      ? 'Online · replies in minutes'
      : hours && !hours.open && hours.backAt
        ? `Away now · back ${hours.backAt}`
        : (info.note || 'We usually reply within a few hours.');
  const headerPhone = info.channels.call ? info.phone : '';

  // ── Signed out ────────────────────────────────────────────────────────────
  if (!signedIn) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <Header onBack={back} subtitle="Sign in to chat with us" typing={null} phone={headerPhone} />
        <View style={styles.center}>
          <View style={styles.signInCard}>
            <LinearGradient colors={[C.accent, C.accent2]} style={styles.signInIcon}><LifeBuoy size={26} color="#FFFFFF" strokeWidth={2} /></LinearGradient>
            <Text style={styles.signInTitle}>Sign in to chat with us</Text>
            <Text style={styles.signInText}>So we can see your cards and payments and help you faster. You can still call, WhatsApp or email us from Help & Support.</Text>
            <Pressable style={({ pressed }) => [styles.signInBtn, pressed && styles.pressed]} onPress={() => router.push(ROUTES.AUTH.LOGIN as never)}>
              <Text style={styles.signInBtnText}>Sign in</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <Header onBack={back} subtitle={subtitle} typing={teamTyping} online={teamOnline} phone={headerPhone} />

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.wall}>
          {loading ? (
            <View style={styles.center}><ActivityIndicator color={C.accent} /></View>
          ) : loadError && messages.length === 0 ? (
            <View style={styles.center}>
              <AlertCircle size={26} color={C.danger} strokeWidth={2} />
              <Text style={styles.errorText}>Couldn’t load the chat. Check your connection.</Text>
              <Pressable style={({ pressed }) => [styles.retryBtn, pressed && styles.pressed]} onPress={() => { setLoading(true); void poll(true).then(() => { setLoading(false); setLoadError(false); }).catch(() => setLoading(false)); }}>
                <Text style={styles.retryBtnText}>Try again</Text>
              </Pressable>
            </View>
          ) : (
            <FlatList
              inverted
              data={rows}
              keyExtractor={(r) => r.key}
              contentContainerStyle={styles.listContent}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
              onEndReached={() => void loadOlder()}
              onEndReachedThreshold={0.3}
              ListHeaderComponent={teamTyping ? (
                <View style={[styles.row, styles.rowTheirs, { marginTop: 8 }]}>
                  <View style={[styles.bubble, styles.bubbleTheirs, styles.tailTheirs, styles.typingBubble]}><TypingDots /></View>
                </View>
              ) : null}
              ListFooterComponent={
                <>
                  {loadingOlder && <ActivityIndicator color={C.muted} style={styles.olderSpinner} />}
                  <Welcome name={firstName} empty={messages.length === 0} onPick={(s) => { setText(s === 'Something else' ? '' : `${s}. `); input.current?.focus(); }} />
                </>
              }
              renderItem={({ item }) => item.kind === 'day' ? (
                <View style={styles.dayWrap}><Text style={styles.day}>{item.label}</Text></View>
              ) : (
                <Bubble m={item.m} grouped={item.grouped} read={item.m.id > 0 && readAt >= new Date(item.m.createdAt).getTime()}
                  onImage={setViewer} onRetry={deliver} />
              )}
            />
          )}
        </View>

        {status === 'RESOLVED' && (
          <View style={styles.resolved}>
            <CheckCircle2 size={14} color={C.green} strokeWidth={2.2} />
            <Text style={styles.resolvedText}>We marked this as sorted. Still need help? Just send a message.</Text>
          </View>
        )}

        {!!photo && (
          <View style={styles.preview}>
            <Image source={{ uri: photo.uri }} style={styles.previewImg} contentFit="cover" />
            <Text style={styles.previewText}>Add a message (optional), then send</Text>
            <Pressable onPress={() => setPhoto(null)} hitSlop={10} accessibilityLabel="Remove picture"><X size={18} color={C.secondary} strokeWidth={2} /></Pressable>
          </View>
        )}

        <View style={styles.composer}>
          <Pressable onPress={attach} style={({ pressed }) => [styles.attach, pressed && styles.pressed]} accessibilityLabel="Send a picture" hitSlop={6}>
            {photo ? <Camera size={21} color={C.accent} strokeWidth={2} /> : <ImagePlus size={21} color={C.secondary} strokeWidth={2} />}
          </Pressable>
          <TextInput
            ref={input}
            value={text}
            onChangeText={onChangeText}
            placeholder="Message"
            placeholderTextColor={C.muted}
            multiline
            maxLength={MAX_TEXT + 50}
            style={styles.input}
            accessibilityLabel="Message"
          />
          <Animated.View style={{ transform: [{ scale: sendScale }] }}>
            <Pressable onPress={send} disabled={!canSend} accessibilityLabel="Send">
              <LinearGradient colors={canSend ? [C.accent, C.accent2] : ['#D4D4D8', '#C4C4CC']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.sendBtn}>
                <SendHorizontal size={20} color="#FFFFFF" strokeWidth={2.2} />
              </LinearGradient>
            </Pressable>
          </Animated.View>
        </View>
        {/* Android: lift the composer above the keyboard (see useAndroidKeyboardHeight). */}
        {keyboardHeight > 0 ? <View style={{ height: keyboardHeight }} /> : null}
      </KeyboardAvoidingView>

      <Modal visible={!!viewer} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <Pressable style={styles.viewer} onPress={() => setViewer(null)}>
          {!!viewer && <Image source={{ uri: viewer }} style={styles.viewerImg} contentFit="contain" />}
          <View style={styles.viewerClose}><X size={22} color="#FFFFFF" strokeWidth={2} /></View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

function Header({ onBack, subtitle, typing, online, phone }: { onBack: () => void; subtitle: string | null; typing: string | null; online?: boolean; phone?: string }) {
  return (
    <View style={styles.header}>
      <Pressable style={styles.backBtn} onPress={onBack} hitSlop={12} accessibilityLabel="Go back">
        <ArrowLeft size={20} color={C.primary} strokeWidth={2} />
      </Pressable>
      <View>
        <LinearGradient colors={[C.accent, C.accent2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.avatar}>
          <LifeBuoy size={20} color="#FFFFFF" strokeWidth={2.2} />
        </LinearGradient>
        {online && <View style={styles.onlineDot} />}
      </View>
      <View style={styles.flex}>
        <Text style={styles.headerTitle}>Strike Support</Text>
        {typing ? (
          <View style={styles.typingRow}>
            <Text style={styles.typingText}>{typing.split(' ')[0]} is typing</Text>
            <TypingDots color={C.green} />
          </View>
        ) : (
          <Text style={[styles.headerSub, online && { color: C.green }]} numberOfLines={1}>{subtitle}</Text>
        )}
      </View>
      {!!phone && (
        <Pressable style={styles.callBtn} onPress={() => { tapLight(); void Linking.openURL(`tel:+91${phone}`); }} hitSlop={8} accessibilityLabel="Call Strike support">
          <Phone size={18} color={C.primary} strokeWidth={2} />
        </Pressable>
      )}
    </View>
  );
}

function Welcome({ name, empty, onPick }: { name: string; empty: boolean; onPick: (s: string) => void }) {
  return (
    <View style={styles.welcome}>
      <View style={styles.welcomeCard}>
        <LinearGradient colors={[C.accent, C.accent2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.welcomeIcon}>
          <LifeBuoy size={24} color="#FFFFFF" strokeWidth={2} />
        </LinearGradient>
        <Text style={styles.welcomeTitle}>Hi{name ? ` ${name}` : ''}! 👋</Text>
        <Text style={styles.welcomeText}>Tell us what’s up and the Strike team will reply right here. You’ll get a notification when we do.</Text>
        {empty && (
          <View style={styles.chips}>
            {QUICK_STARTS.map((s) => (
              <Pressable key={s} onPress={() => { tapLight(); onPick(s); }} style={({ pressed }) => [styles.chip, pressed && styles.pressed]}>
                <Text style={styles.chipText}>{s}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

// No `fontWeight` alongside Manrope families — on Android that combo can drop the custom font.
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.surface },
  flex: { flex: 1 },
  pressed: { opacity: 0.6 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },

  header: {
    flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.surface,
    paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border,
  },
  backBtn: { width: 36, height: 36, borderRadius: 11, backgroundColor: C.bg, justifyContent: 'center', alignItems: 'center' },
  avatar: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center' },
  onlineDot: { position: 'absolute', right: -1, bottom: -1, width: 12, height: 12, borderRadius: 6, backgroundColor: '#22C55E', borderWidth: 2, borderColor: C.surface },
  headerTitle: { fontSize: 16, fontFamily: ManropeWeights.bold, color: C.primary, letterSpacing: -0.2 },
  headerSub: { marginTop: 1, fontSize: 12, fontFamily: ManropeWeights.medium, color: C.secondary },
  typingRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 1 },
  typingText: { fontSize: 12, fontFamily: ManropeWeights.semiBold, color: C.green },
  callBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.bg, justifyContent: 'center', alignItems: 'center' },

  wall: { flex: 1, backgroundColor: C.wall },
  listContent: { paddingHorizontal: 10, paddingVertical: 10 },
  olderSpinner: { marginVertical: 10 },

  dayWrap: { alignItems: 'center', marginVertical: 10 },
  day: {
    fontSize: 11, fontFamily: ManropeWeights.semiBold, color: C.secondary, backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, overflow: 'hidden',
  },

  row: { flexDirection: 'row' },
  rowMine: { justifyContent: 'flex-end' },
  rowTheirs: { justifyContent: 'flex-start' },
  bubble: {
    maxWidth: '82%', borderRadius: 18, paddingHorizontal: 11, paddingTop: 7, paddingBottom: 5,
    shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1,
  },
  bubbleMine: { backgroundColor: C.mine },
  bubbleTheirs: { backgroundColor: C.surface },
  tailMine: { borderTopRightRadius: 6 },
  tailTheirs: { borderTopLeftRadius: 6 },
  bubbleFailed: { borderWidth: 1, borderColor: '#FCA5A5' },
  typingBubble: { paddingVertical: 12, paddingHorizontal: 14 },
  sender: { fontSize: 11.5, fontFamily: ManropeWeights.bold, color: C.accent, marginBottom: 2 },
  msgText: { fontSize: 15, lineHeight: 21, fontFamily: ManropeWeights.medium, color: C.primary },
  meta: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', gap: 4, marginTop: 2 },
  time: { fontSize: 10.5, fontFamily: ManropeWeights.medium, color: C.secondary },
  retry: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  retryText: { fontSize: 11, fontFamily: ManropeWeights.semiBold, color: C.danger },

  photoWrap: { marginTop: 2, marginBottom: 4, borderRadius: 14, overflow: 'hidden' },
  photo: { width: 220, height: 220, backgroundColor: '#E5E5EA' },
  photoBusy: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center' },

  systemWrap: { alignItems: 'center', marginVertical: 8 },
  systemPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#E8F8EE', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  systemText: { fontSize: 11, fontFamily: ManropeWeights.semiBold, color: '#15803D' },

  dots: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  dot: { width: 6, height: 6, borderRadius: 3 },

  welcome: { alignItems: 'center', marginBottom: 6, marginTop: 4 },
  welcomeCard: { width: '92%', backgroundColor: 'rgba(255,255,255,0.95)', borderRadius: 20, padding: 18, alignItems: 'center' },
  welcomeIcon: { width: 52, height: 52, borderRadius: 18, justifyContent: 'center', alignItems: 'center' },
  welcomeTitle: { marginTop: 12, fontSize: 18, fontFamily: ManropeWeights.extraBold, color: C.primary },
  welcomeText: { marginTop: 4, fontSize: 13, lineHeight: 19, textAlign: 'center', fontFamily: ManropeWeights.medium, color: C.secondary },
  chips: { marginTop: 14, gap: 8, alignSelf: 'stretch' },
  chip: { borderWidth: 1, borderColor: '#FBD5C8', backgroundColor: '#FFF6F2', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11 },
  chipText: { fontSize: 13.5, fontFamily: ManropeWeights.semiBold, color: C.accent, textAlign: 'center' },

  resolved: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: '#F0FBF4' },
  resolvedText: { flex: 1, fontSize: 12, fontFamily: ManropeWeights.medium, color: '#15803D' },

  preview: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8,
    backgroundColor: C.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border,
  },
  previewImg: { width: 46, height: 46, borderRadius: 10 },
  previewText: { flex: 1, fontSize: 12, fontFamily: ManropeWeights.medium, color: C.secondary },

  composer: {
    flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 10, paddingVertical: 8,
    backgroundColor: C.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border,
  },
  attach: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  input: {
    flex: 1, minHeight: 44, maxHeight: 130, borderRadius: 22, backgroundColor: C.bg,
    paddingHorizontal: 16, paddingTop: Platform.OS === 'ios' ? 12 : 10, paddingBottom: Platform.OS === 'ios' ? 12 : 10,
    fontSize: 15, fontFamily: ManropeWeights.medium, color: C.primary,
  },
  sendBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },

  errorText: { fontSize: 13, fontFamily: ManropeWeights.medium, color: C.secondary, textAlign: 'center' },
  retryBtn: { marginTop: 4, backgroundColor: C.primary, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 10 },
  retryBtnText: { fontSize: 13, fontFamily: ManropeWeights.bold, color: '#FFFFFF' },

  signInCard: { width: '100%', backgroundColor: C.surface, borderRadius: 24, padding: 22, alignItems: 'center' },
  signInIcon: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  signInTitle: { marginTop: 14, fontSize: 18, fontFamily: ManropeWeights.extraBold, color: C.primary },
  signInText: { marginTop: 6, fontSize: 13, lineHeight: 19, textAlign: 'center', fontFamily: ManropeWeights.medium, color: C.secondary },
  signInBtn: { marginTop: 18, alignSelf: 'stretch', backgroundColor: C.accent, borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  signInBtnText: { fontSize: 15, fontFamily: ManropeWeights.bold, color: '#FFFFFF' },

  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center' },
  viewerImg: { width: '100%', height: '80%' },
  viewerClose: { position: 'absolute', top: 54, right: 20, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
});
