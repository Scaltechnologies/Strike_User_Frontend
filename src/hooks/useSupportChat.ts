import { useQuery } from '@tanstack/react-query';
import { chatApi } from '@/api/chat.api';
import { useAuthStore } from '@/store/authStore';

export const supportChatKeys = {
  all: ['support-chat'] as const,
  unread: ['support-chat', 'unread'] as const,
};

/** Team replies the customer hasn't opened yet (Profile and Help & Support badges). Pushes refresh it at once. */
export function useChatUnread() {
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: supportChatKeys.unread,
    queryFn: chatApi.unread,
    enabled: signedIn,
    refetchInterval: 60_000,
    staleTime: 15_000,
    retry: false,
  });
}
