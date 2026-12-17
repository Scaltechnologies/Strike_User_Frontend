import { apiClient } from './client';
import { API_ENDPOINTS } from '@/constants/api';
import { SUPPORT_EMAIL, SUPPORT_PHONE } from '@/constants/legal';

export interface SupportFaq { q: string; a: string }

/** Which ways to reach the team are switched on (admin panel → Settings → Help & Support). */
export interface SupportChannels { call: boolean; whatsapp: boolean; email: boolean; chat: boolean }

export type SupportDay = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';
export interface SupportDayHours { day: SupportDay; on: boolean; open: string; close: string }
/** Weekly availability in India time; "HH:mm" times. */
export interface SupportSchedule { alwaysOpen: boolean; days: SupportDayHours[] }

export interface SupportInfo {
  phone: string;
  whatsapp: string;
  email: string;
  hours: string;
  note: string;
  whatsappMessage: string;
  faqs: SupportFaq[];
  channels: SupportChannels;
  schedule: SupportSchedule | null;
}

const ALL_ON: SupportChannels = { call: true, whatsapp: true, email: true, chat: true };

/** Shown until the server answers (or if it can't be reached), so customers can always reach us. */
export const SUPPORT_FALLBACK: SupportInfo = {
  phone: SUPPORT_PHONE,
  whatsapp: SUPPORT_PHONE,
  email: SUPPORT_EMAIL,
  hours: 'Every day, 9:00 AM – 9:00 PM',
  note: 'We usually reply within a few hours.',
  whatsappMessage: 'Hi Strike team, I need help with ',
  faqs: [],
  channels: ALL_ON,
  schedule: null,
};

const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);

export const supportApi = {
  // GET /api/app/support — public (no sign-in), edited in the admin panel's Settings → Help & Support.
  // Switched-off options come back empty, so they simply don't show.
  get: async (): Promise<SupportInfo> => {
    const { data } = await apiClient.get<Partial<SupportInfo>>(API_ENDPOINTS.APP.SUPPORT);
    const d = data ?? {};
    const ch: Partial<SupportChannels> = d.channels ?? {};
    const sch = d.schedule;
    return {
      phone: str(d.phone, SUPPORT_FALLBACK.phone),
      whatsapp: str(d.whatsapp, SUPPORT_FALLBACK.whatsapp),
      email: str(d.email, SUPPORT_FALLBACK.email),
      hours: str(d.hours, SUPPORT_FALLBACK.hours),
      note: str(d.note, SUPPORT_FALLBACK.note),
      whatsappMessage: str(d.whatsappMessage, SUPPORT_FALLBACK.whatsappMessage),
      faqs: Array.isArray(d.faqs) ? d.faqs.filter((f) => f && f.q && f.a) : [],
      channels: {
        call: ch.call !== false,
        whatsapp: ch.whatsapp !== false,
        email: ch.email !== false,
        chat: ch.chat !== false,
      },
      schedule: sch && Array.isArray(sch.days) ? { alwaysOpen: !!sch.alwaysOpen, days: sch.days } : null,
    };
  },
};
