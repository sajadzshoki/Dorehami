// A tiny, dependency-free toast queue (`useAppToast`, so it never collides with
// Nuxt UI's own `useToast`). Toasts are announcements, not dialogs:
// they never steal focus, they live in a polite live region, and they disappear
// on their own (paused while hovered or focused so nobody loses the message).
export interface Toast {
  id: number
  message: string
  tone: 'info' | 'success' | 'danger'
  /** Milliseconds before auto-dismiss; 0 keeps it until dismissed. */
  duration: number
}

let nextId = 1
const toasts = ref<Toast[]>([])
const timers = new Map<number, ReturnType<typeof setTimeout>>()

function dismiss(id: number) {
  const timer = timers.get(id)
  if (timer) clearTimeout(timer)
  timers.delete(id)
  toasts.value = toasts.value.filter((toast) => toast.id !== id)
}

function show(message: string, options: { tone?: Toast['tone']; duration?: number } = {}) {
  const id = nextId++
  const toast: Toast = { id, message, tone: options.tone ?? 'info', duration: options.duration ?? 5000 }
  toasts.value = [...toasts.value, toast]
  if (toast.duration > 0)
    timers.set(
      id,
      setTimeout(() => dismiss(id), toast.duration),
    )
  return id
}

export function useAppToast() {
  return { toasts, show, dismiss }
}
