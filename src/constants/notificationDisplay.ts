// Centralized notification-type -> presentation + destination mapping. One
// place to extend instead of scattering `if (type === ...)` across the
// notification screen, the push-tap handler, and the in-app banner.
//
// Unknown/future types fall through to DEFAULT_NOTIFICATION_DISPLAY rather
// than crashing or rendering blank.
//
// Destinations: a notification's own server-supplied deepLink (push payload's
// `data.deepLink` / inbox row's `actionUrl`) wins when it points at a real
// screen of THIS app. Some backend senders still use old paths (e.g. "/cards",
// "/(main)/store-subscriptions") that don't exist here — resolveNotificationRoute
// rewrites those, and anything else unroutable falls back to the type's route.

import {
  BadgePercent,
  Bell,
  CheckCircle2,
  Clock,
  CreditCard,
  Gift,
  Megaphone,
  MessageCircle,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Store,
  Wallet,
  XCircle,
  type LucideIcon,
} from 'lucide-react-native';
import { ROUTES } from './routes';
import type { NotificationEventType } from '@/types/notification';

export type NotificationPriority = 'normal' | 'important';

/** Filter bucket on the Notifications screen. */
export type NotificationCategory = 'cards' | 'payments' | 'offers' | 'support' | 'updates';

export interface NotificationDisplayConfig {
  Icon: LucideIcon;
  color: string;
  soft: string;
  /** Two-stop gradient used for the icon tile. */
  gradient: readonly [string, string];
  priority: NotificationPriority;
  category: NotificationCategory;
  /** Short label for where tapping goes ("Open card", "View chat"). */
  cta: string;
  /** Fallback in-app route when the notification carries no usable deepLink of its own. */
  route: string;
}

const GREEN  = { color: '#1C7A3C', soft: '#EAF7EF', gradient: ['#34C77B', '#15803D'] as const };
const RED    = { color: '#C0261A', soft: '#FEF0EE', gradient: ['#FF6B5B', '#C0261A'] as const };
const AMBER  = { color: '#946200', soft: '#FFF5E0', gradient: ['#FFB547', '#D97706'] as const };
const BLUE   = { color: '#0369A1', soft: '#EFF6FF', gradient: ['#4FB3FF', '#0369A1'] as const };
const PURPLE = { color: '#6D28D9', soft: '#F3EEFF', gradient: ['#A78BFA', '#6D28D9'] as const };
const PINK   = { color: '#BE185D', soft: '#FDEEF5', gradient: ['#F472B6', '#BE185D'] as const };
const TEAL   = { color: '#0F766E', soft: '#E7F7F5', gradient: ['#2DD4BF', '#0F766E'] as const };

export const DEFAULT_NOTIFICATION_DISPLAY: NotificationDisplayConfig = {
  Icon: Bell, ...BLUE, priority: 'normal', category: 'updates', cta: 'View', route: ROUTES.NOTIFICATIONS,
};

const DISPLAY_MAP: Partial<Record<string, NotificationDisplayConfig>> = {
  // ── Cards / subscriptions ──
  SUBSCRIPTION_PURCHASED: { Icon: CreditCard, ...GREEN, priority: 'normal', category: 'cards', cta: 'Open my cards', route: ROUTES.TABS.CARDS },
  SUBSCRIPTION_EXPIRED:   { Icon: Clock, ...AMBER, priority: 'important', category: 'cards', cta: 'Renew card', route: ROUTES.TABS.CARDS },
  LOW_BALANCE:            { Icon: Wallet, ...AMBER, priority: 'important', category: 'cards', cta: 'Check balance', route: ROUTES.TABS.CARDS },

  // ── Redemptions (the History tab lists every redemption) ──
  REDEMPTION_PROCESSED: { Icon: CheckCircle2, ...GREEN, priority: 'normal', category: 'cards', cta: 'View redemption', route: ROUTES.TABS.HISTORY },
  REDEMPTION_EXPIRED:   { Icon: Clock, ...AMBER, priority: 'normal', category: 'cards', cta: 'View history', route: ROUTES.TABS.HISTORY },
  REDEMPTION_REJECTED:  { Icon: XCircle, ...RED, priority: 'important', category: 'cards', cta: 'See why', route: ROUTES.TABS.HISTORY },

  // ── Payments ──
  PAYMENT_CREATED:   { Icon: CreditCard, ...BLUE, priority: 'normal', category: 'payments', cta: 'Open my cards', route: ROUTES.TABS.CARDS },
  PAYMENT_SUCCESS:   { Icon: CheckCircle2, ...GREEN, priority: 'normal', category: 'payments', cta: 'Open my cards', route: ROUTES.TABS.CARDS },
  PAYMENT_FAILED:    { Icon: XCircle, ...RED, priority: 'important', category: 'payments', cta: 'Try again', route: ROUTES.TABS.CARDS },
  PAYMENT_CANCELLED: { Icon: XCircle, ...RED, priority: 'normal', category: 'payments', cta: 'Open my cards', route: ROUTES.TABS.CARDS },
  PAYMENT_DISPUTED:  { Icon: ShieldAlert, ...AMBER, priority: 'important', category: 'payments', cta: 'Get help', route: ROUTES.SUPPORT },
  REFUND_COMPLETED:  { Icon: RefreshCw, ...TEAL, priority: 'normal', category: 'payments', cta: 'Open my cards', route: ROUTES.TABS.CARDS },
  PAY_AT_STORE_CREATED:   { Icon: QrCode, ...PURPLE, priority: 'important', category: 'payments', cta: 'Show my code', route: ROUTES.TABS.CARDS },
  PAY_AT_STORE_CANCELLED: { Icon: XCircle, ...RED, priority: 'normal', category: 'payments', cta: 'Open my cards', route: ROUTES.TABS.CARDS },
  PAY_AT_STORE_EXPIRED:   { Icon: Clock, ...AMBER, priority: 'normal', category: 'payments', cta: 'Open my cards', route: ROUTES.TABS.CARDS },

  // ── Offers / news ──
  COUPON_ISSUED:    { Icon: BadgePercent, ...PINK, priority: 'normal', category: 'offers', cta: 'Explore offers', route: ROUTES.TABS.HOME },
  COUPON_REDEEMED:  { Icon: Gift, ...GREEN, priority: 'normal', category: 'offers', cta: 'Explore offers', route: ROUTES.TABS.HOME },
  BANNER_PUBLISHED: { Icon: Megaphone, ...PINK, priority: 'normal', category: 'offers', cta: 'See what’s new', route: ROUTES.TABS.HOME },
  BANNER_PUSH:      { Icon: Sparkles, ...PINK, priority: 'normal', category: 'offers', cta: 'See what’s new', route: ROUTES.TABS.HOME },
  ANNOUNCEMENT:     { Icon: Megaphone, ...PURPLE, priority: 'normal', category: 'updates', cta: 'Open app', route: ROUTES.TABS.HOME },
  NEW_STORE:        { Icon: Store, ...TEAL, priority: 'normal', category: 'offers', cta: 'Explore', route: ROUTES.TABS.HOME },

  // ── Support ──
  SUPPORT_CHAT: { Icon: MessageCircle, color: '#128C7E', soft: '#E7F8F2', gradient: ['#25D366', '#128C7E'] as const, priority: 'important', category: 'support', cta: 'Open chat', route: ROUTES.SUPPORT_CHAT },
};

export function getNotificationDisplay(
  type: NotificationEventType | null | undefined,
): NotificationDisplayConfig {
  if (!type) return DEFAULT_NOTIFICATION_DISPLAY;
  return DISPLAY_MAP[type] ?? DEFAULT_NOTIFICATION_DISPLAY;
}

// Old/foreign paths some backend senders still emit -> this app's real screen.
const LEGACY_ROUTES: Record<string, string> = {
  '/cards': ROUTES.TABS.CARDS,
  '/my-cards': ROUTES.TABS.CARDS,
  '/store-subscriptions': ROUTES.SUBSCRIPTIONS,
  '/redemption-detail': ROUTES.TABS.HISTORY,
  '/history': ROUTES.TABS.HISTORY,
  '/home': ROUTES.TABS.HOME,
  '/profile': ROUTES.TABS.PROFILE,
  '/my-profile': ROUTES.TABS.PROFILE,
  '/chat': ROUTES.SUPPORT_CHAT,
};

// Screens that really exist under src/app (dynamic ones matched by prefix).
const VALID_EXACT = new Set<string>([
  '/', ROUTES.TABS.HOME, ROUTES.TABS.CARDS, ROUTES.TABS.HISTORY, ROUTES.TABS.PROFILE,
  ROUTES.SUPPORT, ROUTES.SUPPORT_CHAT, ROUTES.NOTIFICATIONS, ROUTES.SUBSCRIPTIONS,
  ROUTES.SETTINGS.NOTIFICATIONS, ROUTES.SETTINGS.PRIVACY, ROUTES.PROFILE_EDIT,
  ROUTES.LEGAL.TERMS, ROUTES.LEGAL.PRIVACY,
]);
const VALID_PREFIXES = ['/cards/', '/subscriptions/', '/store/', '/pay-at-store/', '/legal/'];

function normalisePath(raw: string): string | null {
  let url = raw.trim();
  if (!url) return null;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) {
    // "strike://cards/5" style -> "/cards/5"; a web link is not an in-app route.
    if (/^https?:/i.test(url)) return null;
    url = '/' + url.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  }
  if (!url.startsWith('/')) url = '/' + url;
  // Drop route-group prefixes like "/(main)" — keep "/(tabs)", a real group here.
  url = url.replace(/^\/\((?!tabs\))[^)]+\)/, '') || '/';
  const [path, query] = url.split('?');
  const cleanPath = path.length > 1 ? path.replace(/\/+$/, '') : path;

  const legacy = LEGACY_ROUTES[cleanPath];
  if (legacy) return legacy;

  if (VALID_EXACT.has(cleanPath)
    || VALID_PREFIXES.some((p) => cleanPath.startsWith(p) && cleanPath.length > p.length)) {
    return query ? `${cleanPath}?${query}` : cleanPath;
  }
  return null;
}

/** Where tapping a notification should take the customer. Always returns a real route. */
export function resolveNotificationRoute(
  type: NotificationEventType | null | undefined,
  actionUrl: string | null | undefined,
): string {
  const fromLink = actionUrl ? normalisePath(actionUrl) : null;
  return fromLink ?? getNotificationDisplay(type).route;
}
