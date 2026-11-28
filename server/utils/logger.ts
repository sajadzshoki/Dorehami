/**
 * Structured logging (pino) — redacted, one JSON line per event.
 *
 * Redaction is configured here rather than at call sites so a careless log
 * statement cannot leak credentials (THREAT-MODEL T-08/T-16).
 */
import { pino, type Logger } from 'pino'
import type { AppConfig } from './config'

const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'password',
  '*.password',
  'token',
  '*.token',
  'secret',
  '*.secret',
  'otp',
  '*.otp',
  'phone',
  '*.phone',
  'databaseUrl',
  '*.databaseUrl',
  'DATABASE_URL',
  '*.DATABASE_URL',
]

let logger: Logger | undefined

export function createLogger(config: Pick<AppConfig, 'logLevel' | 'environment'>): Logger {
  return pino({
    level: config.logLevel,
    base: { service: 'dorehami', env: config.environment },
    redact: { paths: REDACT_PATHS, censor: '[redacted]' },
    // Pretty printing is a developer convenience only; production always emits JSON.
    ...(config.environment === 'development' && process.stdout.isTTY
      ? { transport: { target: 'pino-pretty', options: { translateTime: 'SYS:HH:MM:ss' } } }
      : {}),
  })
}

export function getLogger(config: Pick<AppConfig, 'logLevel' | 'environment'>): Logger {
  logger ??= createLogger(config)
  return logger
}

/** Test seam: allow tests to install a silent logger. */
export function setLogger(next: Logger | undefined): void {
  logger = next
}
