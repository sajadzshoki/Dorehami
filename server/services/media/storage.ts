/**
 * One storage instance per process, selected explicitly.
 *
 * Production requires MinIO; development/test default to the in-memory adapter.
 * There is no silent fallback from a requested MinIO setup to memory: a missing
 * credential is reported by config validation instead.
 */
import { getAppConfig } from '../../utils/config'
import { createMemoryStorage, type MemoryStorage } from './memory'
import { createMinioStorage } from './minio'
import type { MediaStorage } from './types'

let storage: MediaStorage | undefined

export function getMediaStorage(): MediaStorage {
  if (storage) return storage
  const config = getAppConfig()
  if (config.mediaDriver === 'minio') {
    if (!config.minioEndpoint || !config.minioAccessKey || !config.minioSecretKey) {
      throw new Error('MinIO is selected but not configured')
    }
    storage = createMinioStorage({
      endpoint: config.minioEndpoint,
      port: config.minioPort,
      useSsl: config.minioUseSsl,
      accessKey: config.minioAccessKey,
      secretKey: config.minioSecretKey,
      bucket: config.minioBucket,
    })
  } else {
    storage = createMemoryStorage(config.minioBucket, config.sessionSecret ?? 'test-only-media-secret')
  }
  return storage
}

export function resetMediaStorage(): void {
  storage = undefined
}

export function memoryStorageForTests(): MemoryStorage | undefined {
  return storage && 'objects' in storage ? (storage as MemoryStorage) : undefined
}
