/**
 * Development-only UI hints (`/api/dev/status`).
 *
 * The endpoint returns 404 outside NODE_ENV=development, so production simply
 * keeps the default disabled state. Nothing here is a runtime config value or a
 * client bundle secret; the configured OTP code is only ever delivered by the
 * development server.
 */
export interface DevStatus {
  mockData: boolean
  devOtpEnabled: boolean
  code?: string
  demoPhone?: string
}

export function useDevStatus() {
  const status = useState<DevStatus>('dev-status', () => ({
    mockData: false,
    devOtpEnabled: false,
  }))
  const loaded = useState('dev-status-loaded', () => false)
  const requestFetch = useRequestFetch()

  async function load() {
    if (loaded.value) return
    loaded.value = true
    try {
      const response = await requestFetch<{ data: DevStatus }>('/api/dev/status')
      status.value = response.data
    } catch {
      // 404 in production: leave the disabled defaults in place.
    }
  }

  return { status, load }
}
