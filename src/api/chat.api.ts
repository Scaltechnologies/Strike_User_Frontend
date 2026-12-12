// In-app chat with the Strike team (Help & Support → Chat with us). Answered from the admin
// panel's Support chat page; every team reply also arrives as a push (type SUPPORT_CHAT).
import { apiClient } from './client';
import { API_ENDPOINTS } from '@/constants/api';

export type ChatSender = 'USER' | 'ADMIN' | 'SYSTEM';

export interface ChatMessage {
  id: number;
  from: ChatSender;
  /** First name of the team member who answered (team messages only). */
  senderName: string | null;
  text: string | null;
  imageUrl: string | null;
  createdAt: string;
  clientId: string | null;
}

export interface ChatView {
  chatId: number | null;
  status: 'NEW' | 'OPEN' | 'RESOLVED';
  messages: ChatMessage[];
  hasMore: boolean;
  unread: number;
  /** When someone at Strike last read the chat — our messages before this get blue ticks. */
  teamReadAt?: string | null;
  teamTyping: boolean;
  teamTypingName?: string;
  teamOnline: boolean;
}

export const chatApi = {
  get: async (params: { after?: number; before?: number } = {}): Promise<ChatView> => {
    const { data } = await apiClient.get<ChatView>(API_ENDPOINTS.APP.CHAT, { params });
    return data;
  },

  unread: async (): Promise<{ unread: number; teamOnline: boolean }> => {
    const { data } = await apiClient.get<{ unread: number; teamOnline: boolean }>(API_ENDPOINTS.APP.CHAT_UNREAD);
    return data;
  },

  send: async (text: string, clientId: string): Promise<ChatMessage> => {
    const { data } = await apiClient.post<ChatMessage>(API_ENDPOINTS.APP.CHAT_MESSAGES, { text, clientId });
    return data;
  },

  sendPhoto: async (uri: string, mimeType: string, text: string, clientId: string): Promise<ChatMessage> => {
    const form = new FormData();
    const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
    form.append('file', { uri, type: mimeType, name: `photo.${ext}` } as unknown as Blob);
    if (text) form.append('text', text);
    form.append('clientId', clientId);
    const { data } = await apiClient.post<ChatMessage>(API_ENDPOINTS.APP.CHAT_MESSAGES, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60_000,
    });
    return data;
  },

  read: async (): Promise<void> => {
    await apiClient.post(API_ENDPOINTS.APP.CHAT_READ);
  },

  typing: async (): Promise<void> => {
    await apiClient.post(API_ENDPOINTS.APP.CHAT_TYPING);
  },
};
