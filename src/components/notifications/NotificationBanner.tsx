// Global toast-style banner rendered once at the app root. Reacts to
// notificationStore's queue and shows one item at a time, sliding down from
// under the status bar, auto-dismissing after its duration (or on tap).
// Strike's warm brand colours, a gradient icon with a soft pulse, and a
// countdown bar showing when it will close.

import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { AlertTriangle, BellRing, CheckCircle2, ChevronRight, MessageCircle, XCircle } from 'lucide-react-native';
import { useNotificationStore, type NotificationBannerItem, type NotificationType } from '@/store/notificationStore';
import { ManropeWeights } from '@/constants/theme';

const TYPE_CONFIG: Record<NotificationType, { gradient: readonly [string, string]; tint: string; Icon: typeof BellRing }> = {
  success: { gradient: ['#3DCB7F', '#1E9E5A'], tint: '#F1FBF5', Icon: CheckCircle2 },
  error:   { gradient: ['#F0584D', '#8E1F15'], tint: '#FFF4F2', Icon: XCircle },
  warning: { gradient: ['#FFC857', '#E08E0B'], tint: '#FFF9EC', Icon: AlertTriangle },
  info:    { gradient: ['#FF7A45', '#D63527'], tint: '#FFF5F0', Icon: BellRing },
  chat:    { gradient: ['#25D366', '#128C7E'], tint: '#F0FBF5', Icon: MessageCircle },
};

export function NotificationBanner() {
  const queue = useNotificationStore((s) => s.queue);
  const dismiss = useNotificationStore((s) => s.dismiss);
  const insets = useSafeAreaInsets();

  const [current, setCurrent] = useState<NotificationBannerItem | null>(null);
  const [translateY] = useState(() => new Animated.Value(-160));
  const [opacity] = useState(() => new Animated.Value(0));
  const [progress] = useState(() => new Animated.Value(1));
  const [pulse] = useState(() => new Animated.Value(0));
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Pull the next queued item once the current one has fully exited.
  useEffect(() => {
    if (!current && queue.length > 0) {
      setCurrent(queue[0]);
    }
  }, [queue, current]);

  useEffect(() => {
    if (!current) return;

    progress.setValue(1);
    pulse.setValue(0);
    Animated.parallel([
      Animated.spring(translateY, { toValue: 0, tension: 80, friction: 11, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 200, easing: Easing.out(Easing.ease), useNativeDriver: true }),
      Animated.timing(progress, { toValue: 0, duration: current.duration, easing: Easing.linear, useNativeDriver: true }),
    ]).start();
    const ring = Animated.loop(
      Animated.timing(pulse, { toValue: 1, duration: 1400, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    );
    ring.start();

    timerRef.current = setTimeout(() => handleDismiss(current.id), current.duration);

    return () => {
      ring.stop();
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [current]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleDismiss(id: string) {
    if (timerRef.current) clearTimeout(timerRef.current);
    Animated.parallel([
      Animated.timing(translateY, { toValue: -160, duration: 220, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 0, duration: 180, useNativeDriver: true }),
    ]).start(() => {
      dismiss(id);
      setCurrent(null);
    });
  }

  if (!current) return null;

  const { gradient, tint, Icon } = TYPE_CONFIG[current.type];

  return (
    <View style={[styles.wrap, { top: insets.top + 8 }]} pointerEvents="box-none">
      <Animated.View style={[styles.card, { backgroundColor: tint, opacity, transform: [{ translateY }] }]}>
        <LinearGradient colors={gradient} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={styles.stripe} />
        <Pressable
          style={styles.pressable}
          onPress={() => {
            const route = current.route;
            handleDismiss(current.id);
            if (route) router.push(route as never);
          }}
        >
          <View style={styles.iconBox}>
            <Animated.View
              style={[
                styles.iconHalo,
                {
                  backgroundColor: gradient[0],
                  opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }),
                  transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.55] }) }],
                },
              ]}
            />
            <LinearGradient colors={gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.iconWrap}>
              <Icon size={19} color="#FFFFFF" strokeWidth={2.3} />
            </LinearGradient>
          </View>
          <View style={styles.textWrap}>
            <Text style={styles.title} numberOfLines={1}>{current.title}</Text>
            {current.message ? (
              <Text style={styles.message} numberOfLines={2}>{current.message}</Text>
            ) : null}
          </View>
          {current.route ? <ChevronRight size={18} color={gradient[1]} strokeWidth={2.4} /> : null}
        </Pressable>
        <View style={styles.track}>
          <Animated.View style={[styles.barWrap, { transform: [{ scaleX: progress }] }]}>
            <LinearGradient colors={gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.bar} />
          </Animated.View>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 9999,
    elevation: 9999,
  },
  card: {
    width: '92%',
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(214,53,39,0.10)',
    ...Platform.select({
      ios: {
        shadowColor: '#8E1F15',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.18,
        shadowRadius: 22,
      },
      android: { elevation: 10 },
    }),
  },
  stripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  pressable: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: 16,
    paddingRight: 14,
    paddingVertical: 14,
  },
  iconBox: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  iconHalo: { position: 'absolute', width: 42, height: 42, borderRadius: 14 },
  iconWrap: {
    width: 42,
    height: 42,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  textWrap: { flex: 1, gap: 2 },
  title: {
    fontSize: 14.5,
    fontFamily: ManropeWeights.bold,
    color: '#0D0D0D',
    letterSpacing: -0.2,
  },
  message: {
    fontSize: 12.5,
    color: '#5C5C5C',
    fontFamily: ManropeWeights.medium,
    lineHeight: 17,
  },
  track: { height: 3, backgroundColor: 'rgba(0,0,0,0.04)' },
  barWrap: { flex: 1, transformOrigin: 'left' },
  bar: { flex: 1 },
});
