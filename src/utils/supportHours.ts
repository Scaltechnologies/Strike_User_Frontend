// "Is the Strike team available right now?" from the weekly timetable admins set
// (Settings → Help & Support). Always worked out in India time, whatever the
// phone's own time zone is.

import type { SupportDay, SupportSchedule } from '@/api/support.api';

export const DAY_ORDER: SupportDay[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
export const DAY_LABEL: Record<SupportDay, string> = {
  MON: 'Monday', TUE: 'Tuesday', WED: 'Wednesday', THU: 'Thursday', FRI: 'Friday', SAT: 'Saturday', SUN: 'Sunday',
};
const DAY_SHORT: Record<SupportDay, string> = { MON: 'Mon', TUE: 'Tue', WED: 'Wed', THU: 'Thu', FRI: 'Fri', SAT: 'Sat', SUN: 'Sun' };

const IST_OFFSET_MIN = 330;

/** India-time weekday (index into DAY_ORDER) and minutes since midnight. */
function indiaNow(date = new Date()): { dayIdx: number; minutes: number } {
  const ist = new Date(date.getTime() + (IST_OFFSET_MIN + date.getTimezoneOffset()) * 60_000);
  return { dayIdx: (ist.getDay() + 6) % 7, minutes: ist.getHours() * 60 + ist.getMinutes() };
}

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

export function prettyTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h)) return hhmm;
  const ap = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, '0')} ${ap}` : `${h12} ${ap}`;
}

export interface SupportStatus {
  open: boolean;
  /** "Open now · until 9 PM" / "Closed · opens tomorrow 9 AM" */
  label: string;
  /** When we're back, for "we'll reply from …" lines; null when open or unknown. */
  backAt: string | null;
  todayIdx: number;
}

export function supportStatus(schedule: SupportSchedule | null, date = new Date()): SupportStatus | null {
  if (!schedule) return null;
  const { dayIdx, minutes } = indiaNow(date);
  if (schedule.alwaysOpen) return { open: true, label: 'Open now · 24/7', backAt: null, todayIdx: dayIdx };
  const byDay = new Map(schedule.days.map((d) => [d.day, d]));
  const today = byDay.get(DAY_ORDER[dayIdx]);
  if (today?.on && minutes >= toMin(today.open) && minutes < toMin(today.close)) {
    return { open: true, label: `Open now · until ${prettyTime(today.close)}`, backAt: null, todayIdx: dayIdx };
  }
  for (let k = 0; k < 8; k++) {
    const d = byDay.get(DAY_ORDER[(dayIdx + k) % 7]);
    if (!d?.on) continue;
    if (k === 0 && minutes >= toMin(d.open)) continue;
    const when = k === 0 ? 'today' : k === 1 ? 'tomorrow' : DAY_SHORT[d.day];
    const backAt = `${when} ${prettyTime(d.open)}`;
    return { open: false, label: `Closed · opens ${backAt}`, backAt, todayIdx: dayIdx };
  }
  return { open: false, label: 'Closed right now', backAt: null, todayIdx: dayIdx };
}
