/**
 * Push outbox worker. Runs in-process (single app container in MVP), on a bounded
 * interval, and never blocks a request. Provider failure is recorded in the
 * outbox; it is not a request failure.
 */
import { database, config, logger } from '../utils/http'
import { processPushQueue } from '../services/push/dispatch'

export default defineNitroPlugin(() => {
  const current = config()
  if (!current.pushEnabled) return

  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try {
      const summary = await processPushQueue(database(), { limit: 50 })
      if (summary.processed > 0) {
        logger().info(
          {
            event: 'push.dispatch',
            processed: summary.processed,
            sent: summary.sent,
            failed: summary.failed,
            exhausted: summary.exhausted,
            skipped: summary.skipped,
          },
          'push queue processed',
        )
      }
    } catch (error) {
      logger().error({ event: 'push.dispatch_error', errorName: (error as Error)?.name }, 'push queue failed')
    } finally {
      running = false
    }
  }

  const timer = setInterval(tick, current.pushDispatchIntervalSeconds * 1000)
  timer.unref?.()
  const warmup = setTimeout(tick, 5_000)
  warmup.unref?.()
})
