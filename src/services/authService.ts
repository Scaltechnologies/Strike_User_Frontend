// Firebase Phone Auth wrapper — used directly by login.tsx/otp.tsx.
//
// Firebase sends/verifies the SMS code directly (native autofill + Play
// Integrity on Android). Screens never see raw OTP transport — they get an
// ID token back from confirmOtp() and hand that to authApi.verifyFirebaseToken,
// which exchanges it for the app's own JWT/refresh token pair.

import axios from 'axios';
import { LogBox } from 'react-native';
import {
  getAuth,
  getIdToken,
  PhoneAuthProvider,
  signInWithCredential,
  signOut,
  verifyPhoneNumber,
} from '@react-native-firebase/auth';
import type { User } from '@react-native-firebase/auth';

// Firebase auth errors below are always caught and surfaced as friendly UI
// copy (see login.tsx / otp.tsx's FIREBASE_ERROR_MESSAGES maps) — they're
// expected, handled errors, not crashes. Without this, the console.error a
// few lines down pops LogBox's full-screen redbox over the app on every
// throttled/expired/wrong-code attempt, which reads as a crash to testers.
LogBox.ignoreLogs(['[authService] Firebase auth error:']);

export class FirebaseAuthError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

function toFirebaseAuthError(err: unknown): FirebaseAuthError {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code: unknown }).code)
      : 'auth/unknown';
  const message = err instanceof Error ? err.message : 'Something went wrong. Please try again.';
  // Raw code/message logged here so misconfiguration (e.g. missing SHA
  // fingerprint -> auth/invalid-app-credential) isn't masked by whatever
  // generic copy the screen falls back to for unmapped codes. Suppressed
  // from the LogBox overlay above, but still visible in the Metro/logcat
  // console.
  console.error('[authService] Firebase auth error:', code, message);
  return new FirebaseAuthError(code, message);
}

// ── Why verifyPhoneNumber() and not signInWithPhoneNumber() ────────────────
// On Android, when the SIM is in this same phone, Google Play services reads the
// SMS itself. With signInWithPhoneNumber() the native library then signs the user
// in on its own, before anything is typed — so whatever code was typed next had to
// be either ignored (a WRONG code got in) or rejected (the RIGHT code failed,
// because the background sign-in had used it up).
//
// verifyPhoneNumber() only reports events and never signs in by itself. So:
//   THE RULE — if an SMS was sent, the only way in is the typed code, checked by
//   Firebase. Never accept "a Firebase user is already signed in" as proof.

/** Android's SMS auto-retrieval window, in seconds (Firebase's own default range). */
const AUTO_RETRIEVAL_SECONDS = 60;
/** Safety net if the native side never answers, so the button can't spin forever. */
const SEND_TIMEOUT_MS = 60_000;

/** One SMS that was sent, and what it takes to verify it. */
interface OtpSession {
  phone: string;
  verificationId: string;
  /** Set once Firebase accepted `code`. A code works only once, so if our own server call fails
   *  afterwards, retyping the SAME code reuses this user; any other code is still wrong. */
  accepted: { code: string; user: User } | null;
}

// Not serializable — kept in module scope rather than passed through
// router params between login.tsx and otp.tsx.
let session: OtpSession | null = null;
// Bumped on every send, so late events from an older request are ignored.
let sendGeneration = 0;

/** 'sent': an SMS is on its way, ask for the code.
 *  'verified': Google confirmed this phone's own SIM WITHOUT sending any SMS ("instant
 *  verification", Android only) — there is no code to ask for, so finish signing in. */
export type SendOtpResult = { status: 'sent' } | { status: 'verified'; idToken: string };

async function idTokenFor(user: User, phone: string): Promise<string> {
  if (user.phoneNumber !== phone) {
    throw new FirebaseAuthError('auth/session-expired', 'Verified number does not match the requested one.');
  }
  return getIdToken(user);
}

/** Resolves with the SMS's verificationId, or null when the number was verified with no SMS. */
function requestSms(phone: string, forceResend: boolean, generation: number): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new FirebaseAuthError('auth/send-timeout', 'No answer from the OTP service.')),
      SEND_TIMEOUT_MS,
    );
    const finish = (done: () => void) => { clearTimeout(timer); done(); };

    try {
      verifyPhoneNumber(getAuth(), phone, AUTO_RETRIEVAL_SECONDS, forceResend).on('state_changed', (snapshot) => {
        if (generation !== sendGeneration) {
          finish(() => reject(new FirebaseAuthError('auth/session-expired', 'Replaced by a newer request.')));
          return;
        }
        // Only the first resolve/reject counts, so once 'sent' arrives a later 'verified'
        // (Android read the SMS) changes nothing — the code still has to be typed.
        if (snapshot.state === 'error') {
          finish(() => reject(snapshot.error));
        } else if (snapshot.state === 'verified' && !/^\d{6}$/.test(snapshot.code ?? '')) {
          finish(() => resolve(null));
        } else if (snapshot.verificationId) {
          finish(() => resolve(snapshot.verificationId));
        }
      });
    } catch (err) {
      finish(() => reject(err));
    }
  });
}

export const authService = {
  /** @param forceResend true for "Resend OTP" — otherwise Firebase may skip sending a second SMS. */
  async sendOtp(fullPhoneNumber: string, forceResend = false): Promise<SendOtpResult> {
    const generation = ++sendGeneration;
    try {
      // The app's session is our own JWT, never Firebase's — drop any leftover Firebase user.
      if (getAuth().currentUser) await signOut(getAuth());
      const verificationId = await requestSms(fullPhoneNumber, forceResend, generation);
      if (verificationId) {
        // Replaces any earlier session, so only the newest SMS code is valid.
        session = { phone: fullPhoneNumber, verificationId, accepted: null };
        return { status: 'sent' };
      }
      session = null;
      // A null id makes the native side use the credential it was just handed by Google.
      const cached = PhoneAuthProvider.credential(null as unknown as string, null as unknown as string);
      const { user } = await signInWithCredential(getAuth(), cached);
      return { status: 'verified', idToken: await idTokenFor(user, fullPhoneNumber) };
    } catch (err) {
      throw err instanceof FirebaseAuthError ? err : toFirebaseAuthError(err);
    }
  },

  /** Checks the typed code with Firebase and returns an ID token. Throws on any wrong code. */
  async confirmOtp(code: string): Promise<string> {
    const current = session;
    if (!current) {
      throw new FirebaseAuthError('auth/session-expired', 'OTP session expired. Please resend the code.');
    }
    try {
      if (current.accepted) {
        if (current.accepted.code !== code) {
          throw new FirebaseAuthError('auth/invalid-verification-code', 'Invalid OTP. Please try again.');
        }
        return await idTokenFor(current.accepted.user, current.phone);
      }
      const { user } = await signInWithCredential(
        getAuth(),
        PhoneAuthProvider.credential(current.verificationId, code),
      );
      current.accepted = { code, user };
      return await idTokenFor(user, current.phone);
    } catch (err) {
      throw err instanceof FirebaseAuthError ? err : toFirebaseAuthError(err);
    }
  },
};

/** India-only number entry (see login.tsx's INDIA_PHONE_RE) — the UI has no country-code
 *  selector/state to reuse, so this is the single place the +91 prefix is applied before a
 *  number ever reaches Firebase. */
export function toIndianE164(tenDigitMobileNumber: string): string {
  return `+91${tenDigitMobileNumber}`;
}

const FIREBASE_ERROR_MESSAGES: Record<string, string> = {
  'auth/invalid-phone-number': 'Please enter a valid mobile number.',
  'auth/too-many-requests': 'Too many attempts. Please wait and try again later.',
  'auth/quota-exceeded': 'OTP service limit reached. Please try again later.',
  'auth/network-request-failed': 'Network error. Please check your internet connection.',
  'auth/app-not-authorized': 'This device could not be verified. Please update the app and try again.',
  'auth/invalid-app-credential': 'This device could not be verified. Please update the app and try again.',
  'auth/invalid-verification-code': 'The OTP is incorrect. Please try again.',
  'auth/code-expired': 'This OTP has expired. Please request a new OTP.',
  'auth/send-timeout': 'Could not send the OTP. Please check your connection and try again.',
  'auth/session-expired': 'Your verification session has expired. Please request a new OTP.',
};

const DEFAULT_AUTH_ERROR_MESSAGE = 'Something went wrong. Please try again.';

/** Maps a FirebaseAuthError (or any other thrown value) to safe, user-facing copy — never the
 *  raw Firebase message/stack. Unmapped codes fall back to the same generic copy the screens
 *  already used for non-Firebase errors, so behavior for an unrecognized code is unchanged. */
export function getFirebaseAuthErrorMessage(err: unknown): string {
  if (err instanceof FirebaseAuthError) {
    return FIREBASE_ERROR_MESSAGES[err.code] ?? DEFAULT_AUTH_ERROR_MESSAGE;
  }
  // Our own server's answer when exchanging the token (e.g. a banned account).
  if (axios.isAxiosError<{ message?: string }>(err)) {
    return err.response?.data?.message
      ?? (err.response ? DEFAULT_AUTH_ERROR_MESSAGE : FIREBASE_ERROR_MESSAGES['auth/network-request-failed']);
  }
  return DEFAULT_AUTH_ERROR_MESSAGE;
}
