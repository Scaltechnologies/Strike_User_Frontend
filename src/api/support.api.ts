import { apiClient } from './client';
import { API_ENDPOINTS } from '@/constants/api';
import { SUPPORT_EMAIL, SUPPORT_PHONE } from '@/constants/legal';

export interface SupportFaq { q: string; a: string }

export interface SupportInfo {
  phone: string;
  whatsapp: string;
  email: string;
  hours: string;
  note: string;
  whatsappMessage: string;
  faqs: SupportFaq[];
}

/** Shown until the server answers (or if it can't be reached), so customers can always reach us. */
export const SUPPORT_FALLBACK: SupportInfo = {
  phone: SUPPORT_PHONE,
  whatsapp: SUPPORT_PHONE,
  email: SUPPORT_EMAIL,
  hours: 'Every day, 9:00 AM – 9:00 PM',
  note: 'We usually reply within a few hours.',
  whatsappMessage: 'Hi Strike team, I need help with ',
  faqs: [],
};

export const supportApi = {
  // GET /api/app/support — public (no sign-in), edited in the admin panel's Settings → Help & Support.
  get: async (): Promise<SupportInfo> => {
    const { data } = await apiClient.get<Partial<SupportInfo>>(API_ENDPOINTS.APP.SUPPORT);
    return {
      ...SUPPORT_FALLBACK,
      ...Object.fromEntries(Object.entries(data ?? {}).filter(([, v]) => v !== null && v !== undefined)),
      faqs: Array.isArray(data?.faqs) ? data!.faqs!.filter((f) => f && f.q && f.a) : [],
    } as SupportInfo;
  },
};
