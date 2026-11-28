/**
 * Private media: validation, ownership, authorization and signed access
 * (ADR-0011, SECURITY-BASELINE §5, THREAT-MODEL T-12).
 *
 * Rules enforced here, not in the UI:
 *  - only JPEG/PNG/WebP, detected from magic bytes (the client-declared MIME is
 *    not trusted), max 5 MB by default, never SVG;
 *  - object keys are server-generated and opaque;
 *  - a community cover requires an active manager of that community, an event
 *    cover requires the event's organizer;
 *  - public visibility is derived from the attached community/event being
 *    published, never from a request flag;
 *  - signed URLs are short-lived, and the app proxy re-checks authorization for
 *    every byte served, so a leaked URL cannot expose another user's asset.
 */
import { randomUUID } from 'node:crypto'
import { and, desc, eq } from 'drizzle-orm'
import { imageSize } from 'image-size'
import type { Database } from '../../utils/db'
import { apiError, validationFailed } from '../../utils/errors'
import { communities, communityMemberships, events, mediaAssets, type MediaPurpose } from '../../../db/schema'
import { getAppConfig } from '../../utils/config'
import { getMediaStorage } from './storage'

export const ALLOWED_MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export type AllowedMediaType = (typeof ALLOWED_MEDIA_TYPES)[number]

const EXTENSIONS: Record<AllowedMediaType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

/** Content sniffing; the declared type only narrows an already-valid file. */
export function sniffImageType(bytes: Uint8Array): AllowedMediaType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png'
  }
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
  ) {
    return 'image/webp'
  }
  return null
}

export interface UploadInput {
  bytes: Buffer
  declaredType: string | undefined
  purpose: MediaPurpose
  eventId?: string | null
  communityId?: string | null
}

export interface MediaView {
  id: string
  purpose: MediaPurpose
  mimeType: string
  sizeBytes: number
  width: number | null
  height: number | null
  url: string
  expiresAt: string
}

export interface MediaAssetView {
  id: string
  purpose: MediaPurpose
  mimeType: string
  sizeBytes: number
  width: number | null
  height: number | null
}

async function requireCommunityManager(db: Database, communityId: string, userId: string): Promise<void> {
  const rows = await db
    .select({ role: communityMemberships.role, status: communityMemberships.status })
    .from(communityMemberships)
    .where(and(eq(communityMemberships.communityId, communityId), eq(communityMemberships.userId, userId)))
    .limit(1)
  if (rows[0]?.role !== 'manager' || rows[0]?.status !== 'active') {
    throw apiError(403, 'FORBIDDEN', { reason: 'community_manager_required' })
  }
}

export async function uploadMedia(db: Database, userId: string, input: UploadInput): Promise<MediaAssetView> {
  const config = getAppConfig()
  if (input.bytes.byteLength === 0) throw validationFailed({ file: 'empty' })
  if (input.bytes.byteLength > config.mediaMaxBytes) {
    throw apiError(413, 'PAYLOAD_TOO_LARGE', { maxBytes: config.mediaMaxBytes })
  }
  const detected = sniffImageType(input.bytes)
  if (!detected) throw validationFailed({ file: 'unsupported_image' })
  if (input.declaredType && !ALLOWED_MEDIA_TYPES.includes(input.declaredType as AllowedMediaType)) {
    throw validationFailed({ file: 'unsupported_image' })
  }
  let dimensions: ReturnType<typeof imageSize>
  try {
    dimensions = imageSize(input.bytes)
  } catch {
    throw validationFailed({ file: 'invalid_image' })
  }
  const width = dimensions.width ?? null
  const height = dimensions.height ?? null

  if (input.communityId) await requireCommunityManager(db, input.communityId, userId)
  if (input.eventId) {
    const owned = await db
      .select({ id: events.id })
      .from(events)
      .where(and(eq(events.id, input.eventId), eq(events.organizerId, userId), eq(events.deletedAt, events.deletedAt)))
      .limit(1)
    if (!owned[0]) throw apiError(404, 'NOT_FOUND')
  }
  if (input.purpose === 'community_cover' && !input.communityId) throw validationFailed({ communityId: 'required' })
  if (input.purpose === 'event_cover' && !input.eventId) throw validationFailed({ eventId: 'required' })
  if ((input.purpose === 'attachment' || input.purpose === 'avatar') && (input.communityId || input.eventId)) {
    throw validationFailed({ purpose: 'invalid' })
  }

  const storage = getMediaStorage()
  const objectKey = `${input.purpose}/${userId}/${randomUUID()}.${EXTENSIONS[detected]}`
  await storage.put(objectKey, input.bytes, detected)
  const rows = await db
    .insert(mediaAssets)
    .values({
      uploaderId: userId,
      bucket: storage.bucket,
      objectKey,
      mimeType: detected,
      sizeBytes: input.bytes.byteLength,
      width,
      height,
      purpose: input.purpose,
      eventId: input.eventId ?? null,
      communityId: input.communityId ?? null,
    })
    .returning()
  const row = rows[0]
  if (!row) throw apiError(500, 'INTERNAL')
  return {
    id: row.id,
    purpose: row.purpose,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    width: row.width,
    height: row.height,
  }
}

export interface MediaAccess {
  row: typeof mediaAssets.$inferSelect
  isPublic: boolean
}

/** Resolve an asset the viewer is allowed to see; otherwise `404` (no oracle). */
export async function resolveMediaAccess(
  db: Database,
  mediaId: string,
  viewerId?: string | null,
): Promise<MediaAccess> {
  const rows = await db
    .select()
    .from(mediaAssets)
    .where(and(eq(mediaAssets.id, mediaId), eq(mediaAssets.status, 'active')))
    .limit(1)
  const row = rows[0]
  if (!row) throw apiError(404, 'NOT_FOUND')
  if (viewerId && row.uploaderId === viewerId) return { row, isPublic: false }

  if (row.communityId) {
    const community = await db
      .select({ status: communities.publicationStatus, deletedAt: communities.deletedAt })
      .from(communities)
      .where(eq(communities.id, row.communityId))
      .limit(1)
    const value = community[0]
    if (value?.status === 'published' && !value.deletedAt) return { row, isPublic: true }
    if (viewerId) {
      const member = await db
        .select({ role: communityMemberships.role, status: communityMemberships.status })
        .from(communityMemberships)
        .where(and(eq(communityMemberships.communityId, row.communityId), eq(communityMemberships.userId, viewerId)))
        .limit(1)
      if (member[0]?.role === 'manager' && member[0]?.status === 'active') return { row, isPublic: false }
    }
    throw apiError(404, 'NOT_FOUND')
  }

  if (row.eventId) {
    const event = await db
      .select({
        status: events.publicationStatus,
        deletedAt: events.deletedAt,
        organizerId: events.organizerId,
      })
      .from(events)
      .where(eq(events.id, row.eventId))
      .limit(1)
    const value = event[0]
    if (value?.status === 'published' && !value.deletedAt) return { row, isPublic: true }
    if (viewerId && value?.organizerId === viewerId) return { row, isPublic: false }
    throw apiError(404, 'NOT_FOUND')
  }

  throw apiError(404, 'NOT_FOUND')
}

export async function mediaSignedView(db: Database, mediaId: string, viewerId?: string | null): Promise<MediaView> {
  const access = await resolveMediaAccess(db, mediaId, viewerId)
  const ttl = getAppConfig().mediaSignedUrlTtlSeconds
  const url = await getMediaStorage().signedGetUrl(access.row.objectKey, ttl)
  return {
    id: access.row.id,
    purpose: access.row.purpose,
    mimeType: access.row.mimeType,
    sizeBytes: access.row.sizeBytes,
    width: access.row.width,
    height: access.row.height,
    url,
    expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
  }
}

export async function readMediaBytes(
  db: Database,
  mediaId: string,
  viewerId?: string | null,
): Promise<{ bytes: Buffer; mimeType: string; isPublic: boolean; sizeBytes: number }> {
  const access = await resolveMediaAccess(db, mediaId, viewerId)
  const bytes = await getMediaStorage().get(access.row.objectKey)
  return { bytes, mimeType: access.row.mimeType, isPublic: access.isPublic, sizeBytes: access.row.sizeBytes }
}

export async function deleteMedia(db: Database, userId: string, mediaId: string): Promise<void> {
  const rows = await db
    .select()
    .from(mediaAssets)
    .where(and(eq(mediaAssets.id, mediaId), eq(mediaAssets.status, 'active')))
    .limit(1)
  const row = rows[0]
  if (!row || row.uploaderId !== userId) throw apiError(404, 'NOT_FOUND')
  await db.update(mediaAssets).set({ status: 'deleted', updatedAt: new Date() }).where(eq(mediaAssets.id, mediaId))
  await getMediaStorage()
    .remove(row.objectKey)
    .catch(() => undefined)
}

export async function latestCommunityCover(db: Database, communityId: string): Promise<string | null> {
  const rows = await db
    .select({ id: mediaAssets.id })
    .from(mediaAssets)
    .where(
      and(
        eq(mediaAssets.communityId, communityId),
        eq(mediaAssets.purpose, 'community_cover'),
        eq(mediaAssets.status, 'active'),
      ),
    )
    .orderBy(desc(mediaAssets.createdAt))
    .limit(1)
  return rows[0]?.id ?? null
}
