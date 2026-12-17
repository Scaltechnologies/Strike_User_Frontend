// The one place tap feedback is triggered from. Vibrations are switched OFF
// app-wide (customers found a buzz on every tap irritating), so these are
// deliberately no-ops — screens keep calling them, nothing vibrates.
//
// To bring vibration back later, set HAPTICS_ENABLED to true. Do not call
// expo-haptics directly from screens; always go through these helpers.

import * as Haptics from 'expo-haptics';

const HAPTICS_ENABLED = false;

function fire(run: () => Promise<void>): void {
  if (!HAPTICS_ENABLED) return;
  void run().catch(() => {});
}

/** Routine taps — nav items, list rows, card presses. */
export function tapLight(): void {
  fire(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
}

/** Primary CTAs — Redeem Benefits, Activate Membership, confirming a purchase. */
export function tapMedium(): void {
  fire(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
}

/** A selection changing — segmented controls, tab switches, filter chips. */
export function tapSelect(): void {
  fire(() => Haptics.selectionAsync());
}

/** An action just succeeded — redemption approved, purchase completed. */
export function tapSuccess(): void {
  fire(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
}

/** A destructive/blocking outcome — cancellation, rejection, error. */
export function tapWarning(): void {
  fire(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
}
