/**
 * The signed-in user, as far as the browser is concerned.
 *
 * The only source is `GET /api/v1/auth/session`; the cookie is httpOnly and the
 * client never sees a token. During SSR the request cookies are forwarded, so the
 * first HTML already knows whether to render "register" or "sign in" — no
 * hydration flash and no private-data flash.
 */
import type { SelfUser, SessionResponse } from '~/types/events'

export function useSession() {
  const requestFetch = useRequestFetch()
  const { data, pending, refresh } = useAsyncData<SessionResponse['data']>(
    'session',
    async () => {
      const response = await requestFetch<SessionResponse>('/api/v1/auth/session')
      return response.data
    },
    { default: (): SessionResponse['data'] => ({ authenticated: false }) },
  )

  const user = computed<SelfUser | null>(() => (data.value?.authenticated ? data.value.user : null))
  const authenticated = computed(() => Boolean(user.value))

  async function reload(): Promise<void> {
    clearNuxtData('session')
    await refresh()
  }

  async function signOut(): Promise<void> {
    await $fetch('/api/v1/auth/logout', { method: 'POST', body: {} }).catch(() => undefined)
    await reload()
  }

  return { session: data, user, authenticated, pending, reload, signOut }
}

/** Only same-origin paths are accepted as a post-login destination (T-21). */
export function safeRedirect(value: unknown, fallback = '/'): string {
  if (typeof value !== 'string') return fallback
  if (!value.startsWith('/') || value.startsWith('//')) return fallback
  if (value.startsWith('/login')) return fallback
  return value.slice(0, 300)
}
