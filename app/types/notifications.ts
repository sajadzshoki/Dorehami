/** Wire types for notification and push endpoints (Phase 6). */
export interface NotificationItem {
  id: string
  type: string
  payload: Record<string, unknown> | null
  linkPath: string | null
  readAt: string | null
  createdAt: string
}

export interface NotificationListResponse {
  data: { items: NotificationItem[]; unreadCount: number }
}

export interface UnreadCountResponse {
  data: { unreadCount: number }
}

export interface NotificationPreference {
  type: string
  push: boolean
}

export interface NotificationPreferencesResponse {
  data: { preferences: NotificationPreference[] }
}

export interface PushConfigResponse {
  data: { enabled: boolean; publicKey: string | null }
}

export interface PushSubscriptionListResponse {
  data: { items: { endpoint: string; status: 'active' | 'revoked'; createdAt: string; lastSuccessAt: string | null }[] }
}
