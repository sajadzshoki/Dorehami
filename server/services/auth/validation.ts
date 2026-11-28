/**
 * Input schemas shared by the HTTP routes and the service layer.
 *
 * One definition, used twice: the route parses the body (first line of defence,
 * stable 400 shape) and the service re-checks the invariants that matter for the
 * database (display-name bounds, visibility values). Unknown fields are rejected
 * rather than stripped, so a client cannot smuggle `userId`, `status` or
 * `isPlatformAdmin` into a payload that happens to be spread into an update.
 */
import { z } from 'zod'
import { foldDigits } from './phone'

/** Trimmed, single-line display name. No HTML: it is rendered as text. */
export const displayNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .refine((value) => !/[<>]/.test(value), { message: 'no markup' })

export const bioSchema = z
  .string()
  .trim()
  .max(500)
  .transform((value) => (value.length === 0 ? null : value))
  .nullable()

export const visibilitySchema = z.enum(['public', 'participants-only', 'hidden'])
export const localeSchema = z.enum(['fa', 'en'])

export const phoneSchema = z.string().trim().min(6).max(24)
export const otpCodeSchema = z
  .string()
  .trim()
  // A Persian or Arabic keyboard may produce non-ASCII digits; fold both forms
  // the same way the phone normalizer does, then keep only digits.
  .transform((value) => foldDigits(value).replace(/\D/g, ''))
  .refine((value) => value.length === 6, { message: 'six digits' })

export const otpRequestSchema = z
  .object({
    phone: phoneSchema,
    locale: localeSchema.optional(),
  })
  .strict()

export const otpVerifySchema = z
  .object({
    phone: phoneSchema,
    code: otpCodeSchema,
    locale: localeSchema.optional(),
  })
  .strict()

export const profileUpdateSchema = z
  .object({
    displayName: displayNameSchema.optional(),
    bio: bioSchema.optional(),
    /** `null` clears the city. */
    city: z.string().trim().max(60).nullable().optional(),
    locale: localeSchema.optional(),
  })
  .strict()

export const privacyUpdateSchema = z
  .object({
    profileVisibility: visibilitySchema.optional(),
    attendeeListVisibility: visibilitySchema.optional(),
  })
  .strict()

export const interestsUpdateSchema = z
  .object({
    /** Slugs; 1–10 (D-15). Order is preserved for display. */
    interests: z.array(z.string().trim().min(1).max(40)).min(0).max(10),
  })
  .strict()

export const onboardingSchema = z
  .object({
    displayName: displayNameSchema,
    bio: bioSchema.optional(),
    city: z.string().trim().max(60).nullable().optional(),
    locale: localeSchema.optional(),
    interests: z.array(z.string().trim().min(1).max(40)).min(1).max(10),
  })
  .strict()

export const passwordSetSchema = z
  .object({
    password: z.string().min(10).max(200),
  })
  .strict()

export const passwordChangeSchema = z
  .object({
    currentPassword: z.string().min(1).max(200),
    newPassword: z.string().min(10).max(200),
  })
  .strict()

export const passwordLoginSchema = z
  .object({
    phone: phoneSchema,
    password: z.string().min(1).max(200),
  })
  .strict()

export const accountDeleteSchema = z
  .object({
    /** Explicit confirmation; the consequences are shown before this is sent. */
    confirmation: z.literal('delete'),
    /** The current password when one is set; otherwise an OTP is required. */
    password: z.string().min(1).max(200).optional(),
  })
  .strict()

export const sessionRevokeSchema = z.object({ sessionId: z.uuid() }).strict()

export type OtpRequestInput = z.infer<typeof otpRequestSchema>
export type OtpVerifyInput = z.infer<typeof otpVerifySchema>
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>
export type PrivacyUpdateInput = z.infer<typeof privacyUpdateSchema>
export type InterestsUpdateInput = z.infer<typeof interestsUpdateSchema>
export type OnboardingInput = z.infer<typeof onboardingSchema>
