/** Strict wire schemas for Phase 6 notification and push endpoints. */
import { z } from 'zod'
import { NOTIFICATION_TYPES } from './notifications'

const notificationType = z.enum(NOTIFICATION_TYPES)

export const notificationPreferencesSchema = z
  .object({
    preferences: z
      .array(z.object({ type: notificationType, push: z.boolean() }).strict())
      .min(1)
      .max(NOTIFICATION_TYPES.length)
      .refine((items) => new Set(items.map((item) => item.type)).size === items.length, {
        message: 'duplicate_type',
      }),
  })
  .strict()

export const pushSubscriptionSchema = z
  .object({
    endpoint: z
      .url()
      .max(2048)
      .refine((value) => value.startsWith('https://'), { message: 'must be https' }),
    keys: z
      .object({
        p256dh: z.string().min(20).max(255),
        auth: z.string().min(8).max(255),
      })
      .strict(),
  })
  .strict()

export const pushUnsubscribeSchema = z.object({ endpoint: z.url().max(2048) }).strict()

export type NotificationPreferenceInput = z.infer<typeof notificationPreferencesSchema>
