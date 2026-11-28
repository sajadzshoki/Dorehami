/** Storage port for private media (ADR-0011). */
export interface MediaStorage {
  readonly bucket: string
  put(objectKey: string, bytes: Buffer, mimeType: string): Promise<void>
  get(objectKey: string): Promise<Buffer>
  remove(objectKey: string): Promise<void>
  /** Short-lived signed GET URL; the bucket itself is never public. */
  signedGetUrl(objectKey: string, ttlSeconds: number): Promise<string>
}

export type MediaDriver = 'minio' | 'memory'
