/**
 * Liveness probe: the process is up and able to answer.
 * Deliberately does NOT touch the database — a restart would not fix a DB
 * outage, so a failing liveness check must not trigger one.
 * Exposes no configuration values (AC-P1 6).
 */
export default defineEventHandler(() => {
  return {
    status: 'ok',
    service: 'dorehami',
    uptimeSeconds: Math.round(process.uptime()),
  }
})
