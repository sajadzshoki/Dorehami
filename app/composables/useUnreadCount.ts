/** Unread badge shared by the header bell and the notification centre. */
import type { UnreadCountResponse } from '~/types/notifications'

export function useUnreadCount() {
  const requestFetch = useRequestFetch()
  const { authenticated } = useSession()
  const { data, refresh } = useAsyncData<number>(
    'unread-count',
    async () => {
      if (!authenticated.value) return 0
      const response = await requestFetch<UnreadCountResponse>('/api/v1/notifications/unread-count')
      return response.data.unreadCount
    },
    { default: () => 0, watch: [authenticated] },
  )
  return { unreadCount: computed(() => data.value ?? 0), refreshUnread: refresh }
}
