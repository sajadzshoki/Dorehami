/**
 * In-memory storage adapter. Development/test only.
 *
 * It implements the same port as MinIO so upload validation, authorization and
 * signed-URL logic are exercised by the real routes without a running object
 * store. Production boot rejects this driver (config.ts), so it cannot become a
 * silent production fallback.
 */
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import type { MediaStorage } from './types'

interface StoredObject {
  bytes: Buffer
  mimeType: string
}

export interface MemoryStorage extends MediaStorage {
  objects: Map<string, StoredObject>
}

export function createMemoryStorage(bucket: string, secret: string): MemoryStorage {
  const objects = new Map<string, StoredObject>()
  return {
    bucket,
    objects,
    async put(objectKey, bytes, mimeType) {
      objects.set(objectKey, { bytes: Buffer.from(bytes), mimeType })
    },
    async get(objectKey) {
      const object = objects.get(objectKey)
      if (!object) throw new Error('object_not_found')
      return Buffer.from(object.bytes)
    },
    async remove(objectKey) {
      objects.delete(objectKey)
    },
    async signedGetUrl(objectKey, ttlSeconds) {
      const expires = Math.floor(Date.now() / 1000) + ttlSeconds
      const signature = createHmac('sha256', secret).update(`${objectKey}:${expires}`).digest('hex')
      return `memory://${bucket}/${encodeURIComponent(objectKey)}?expires=${expires}&signature=${signature}`
    },
  }
}

/** Test seam: verify a signed memory URL without trusting its query string. */
export function verifyMemorySignature(secret: string, objectKey: string, expires: number, signature: string): boolean {
  const expected = createHmac('sha256', secret).update(`${objectKey}:${expires}`).digest('hex')
  const left = Buffer.from(expected)
  const right = Buffer.from(signature)
  return left.length === right.length && timingSafeEqual(left, right)
}

export const memoryObjectId = (): string => randomUUID()
