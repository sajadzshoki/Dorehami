/** MinIO/S3-compatible private-bucket adapter (ADR-0011). */
import { Client } from 'minio'
import type { MediaStorage } from './types'

export interface MinioOptions {
  endpoint: string
  port: number
  useSsl: boolean
  accessKey: string
  secretKey: string
  bucket: string
}

export function createMinioStorage(options: MinioOptions): MediaStorage {
  const client = new Client({
    endPoint: options.endpoint,
    port: options.port,
    useSSL: options.useSsl,
    accessKey: options.accessKey,
    secretKey: options.secretKey,
  })
  let ensured: Promise<void> | undefined
  async function ensureBucket(): Promise<void> {
    ensured ??= (async () => {
      if (!(await client.bucketExists(options.bucket))) {
        await client.makeBucket(options.bucket)
      }
    })()
    return ensured
  }
  return {
    bucket: options.bucket,
    async put(objectKey, bytes, mimeType) {
      await ensureBucket()
      await client.putObject(options.bucket, objectKey, bytes, bytes.byteLength, { 'Content-Type': mimeType })
    },
    async get(objectKey) {
      const stream = await client.getObject(options.bucket, objectKey)
      const chunks: Buffer[] = []
      for await (const chunk of stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
      return Buffer.concat(chunks)
    },
    async remove(objectKey) {
      await client.removeObject(options.bucket, objectKey)
    },
    async signedGetUrl(objectKey, ttlSeconds) {
      return client.presignedGetObject(options.bucket, objectKey, ttlSeconds)
    },
  }
}
