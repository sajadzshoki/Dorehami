/** AC-P5 / SECURITY-BASELINE §5: type detection is by bytes, not by filename. */
import { describe, expect, it } from 'vitest'
import { createHmac } from 'node:crypto'
import { sniffImageType } from '../../server/services/media/media'
import { verifyMemorySignature } from '../../server/services/media/memory'

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
const WEBP = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'binary')

describe('media type detection and signed URLs', () => {
  it('detects JPEG, PNG and WebP from magic bytes', () => {
    expect(sniffImageType(PNG)).toBe('image/png')
    expect(sniffImageType(JPEG)).toBe('image/jpeg')
    expect(sniffImageType(WEBP)).toBe('image/webp')
  })

  it('rejects SVG, HTML and empty buffers even when named .png', () => {
    expect(sniffImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull()
    expect(sniffImageType(Buffer.from('<html><script>alert(1)</script>'))).toBeNull()
    expect(sniffImageType(Buffer.alloc(0))).toBeNull()
  })

  it('verifies a memory signed URL with a timing-safe HMAC', () => {
    const secret = 'test-only-media-secret'
    const key = 'community_cover/user/one.png'
    const expires = 1_900_000_000
    const signature = createHmac('sha256', secret).update(`${key}:${expires}`).digest('hex')
    expect(verifyMemorySignature(secret, key, expires, signature)).toBe(true)
    expect(verifyMemorySignature(secret, key, expires + 1, signature)).toBe(false)
    expect(verifyMemorySignature(secret, key, expires, `${signature.slice(0, -1)}0`)).toBe(false)
  })
})
