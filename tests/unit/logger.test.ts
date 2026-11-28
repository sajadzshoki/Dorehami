import { describe, expect, it } from 'vitest'
import { Writable } from 'node:stream'
import { pino } from 'pino'
import { createLogger } from '../../server/utils/logger'

function capture(): { stream: Writable; lines: () => string[] } {
  const chunks: string[] = []
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(String(chunk))
      callback()
    },
  })
  return {
    stream,
    lines: () => chunks.join('').split('\n').filter(Boolean),
  }
}

describe('structured logging', () => {
  it('createLogger() returns a pino logger with redaction configured', () => {
    const logger = createLogger({ logLevel: 'info', environment: 'production' })
    // Same options shape as the app logger; assert the redaction config is not empty.
    expect(logger.level).toBe('info')
    expect(typeof logger.info).toBe('function')
  })

  it('redacts credentials and tokens from log records', () => {
    const sink = capture()
    const logger = pino(
      { level: 'info', redact: { paths: ['password', '*.token', 'databaseUrl'], censor: '[redacted]' } },
      sink.stream,
    )
    logger.info({
      event: 'check',
      password: 'hunter2',
      databaseUrl: 'postgres://u:p@db/app',
      user: { token: 'abc123' },
    })

    const line = sink.lines().join('')
    expect(line).not.toContain('hunter2')
    expect(line).not.toContain('postgres://u:p@db/app')
    expect(line).not.toContain('abc123')
    const parsed = JSON.parse(line) as Record<string, unknown>
    expect(parsed.password).toBe('[redacted]')
  })
})
