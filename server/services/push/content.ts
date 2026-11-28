/**
 * Server-side push copy. The service worker receives already-localized text and
 * never invents content. Only context the recipient already had access to is
 * used; message bodies and attendee identities never appear here.
 */
import type { NotificationType } from '../notifications'

export type PushLocale = 'fa' | 'en'

function context(payload: Record<string, unknown> | null): string {
  const candidate = payload?.eventTitle ?? payload?.communityName ?? payload?.name
  return typeof candidate === 'string' ? candidate.trim().slice(0, 120) : ''
}

const copy: Record<
  PushLocale,
  Record<
    NotificationType,
    { title: string; body: (context: string, payload: Record<string, unknown> | null) => string }
  >
> = {
  fa: {
    'registration.confirmed': {
      title: 'ثبت‌نام تأیید شد',
      body: (name) =>
        name ? `ثبت‌نام شما در «${name}» تأیید شد؛ جزئیات در دورهمی.` : 'ثبت‌نام شما تأیید شد؛ جزئیات در دورهمی.',
    },
    'registration.cancelled': {
      title: 'ثبت‌نام لغو شد',
      body: (name) => (name ? `ثبت‌نام شما در «${name}» لغو شد.` : 'ثبت‌نام شما لغو شد.'),
    },
    'registration.new': {
      title: 'ثبت‌نام تازه',
      body: (name) => (name ? `یک نفر برای «${name}» ثبت‌نام کرد.` : 'یک ثبت‌نام تازه دارید.'),
    },
    'registration.attendee_cancelled': {
      title: 'لغو ثبت‌نام',
      body: (name) => (name ? `یک ثبت‌نام برای «${name}» لغو شد.` : 'یک ثبت‌نام لغو شد.'),
    },
    'event.material_change': {
      title: 'رویداد به‌روزرسانی شد',
      body: (name) =>
        name
          ? `جزئیات «${name}» تغییر کرد. ثبت‌نام شما حفظ شده است.`
          : 'جزئیات یک رویداد تغییر کرد. ثبت‌نام شما حفظ شده است.',
    },
    'occurrence.cancelled': {
      title: 'یک جلسه لغو شد',
      body: (name) => (name ? `یک جلسه از «${name}» لغو شد.` : 'یک جلسه از رویداد شما لغو شد.'),
    },
    'event.cancelled': {
      title: 'رویداد لغو شد',
      body: (name) => (name ? `«${name}» لغو شد.` : 'یک رویداد شما لغو شد.'),
    },
    'event.unpublished': {
      title: 'رویداد از انتشار خارج شد',
      body: (name) => (name ? `«${name}» پس از بازبینی از دید عمومی خارج شد.` : 'رویداد شما از دید عمومی خارج شد.'),
    },
    'community.join_request': {
      title: 'درخواست عضویت',
      body: (name) => (name ? `درخواست عضویت تازه‌ای برای «${name}» دارید.` : 'درخواست عضویت تازه‌ای دارید.'),
    },
    'community.membership_decided': {
      title: 'نتیجه عضویت',
      body: (name) => (name ? `نتیجه عضویت شما در «${name}» اعلام شد.` : 'نتیجه عضویت شما اعلام شد.'),
    },
    'community.role_changed': {
      title: 'نقش جامعه تغییر کرد',
      body: () => 'نقش شما در یک جامعه تغییر کرد.',
    },
    'community.approved': {
      title: 'جامعه منتشر شد',
      body: (name) => (name ? `«${name}» تأیید و منتشر شد.` : 'جامعه شما تأیید و منتشر شد.'),
    },
    'community.rejected': {
      title: 'جامعه تأیید نشد',
      body: (name) => (name ? `«${name}» در بازبینی تأیید نشد.` : 'جامعه شما در بازبینی تأیید نشد.'),
    },
    'organizer.verification_decided': {
      title: 'وضعیت میزبانی',
      body: () => 'نتیجهٔ بررسی حساب میزبانی شما در دورهمی اعلام شد.',
    },
    'organizer.suspended': {
      title: 'دسترسی میزبانی متوقف شد',
      body: () => 'امکان ساخت و مدیریت رویدادها فعلاً متوقف شده است.',
    },
    'post.comment': {
      title: 'دیدگاه تازه',
      body: (name) => (name ? `دیدگاه تازه‌ای در «${name}» دارید.` : 'دیدگاه تازه‌ای دارید.'),
    },
    'post.reaction': {
      title: 'واکنش تازه',
      body: (name) => (name ? `به نوشته شما در «${name}» واکنش داده شد.` : 'به نوشته شما واکنش داده شد.'),
    },
    'message.received': {
      title: 'پیام تازه',
      body: () => 'یک پیام خصوصی تازه دارید. برای خواندن، دورهمی را باز کنید.',
    },
  },
  en: {
    'registration.confirmed': {
      title: 'Registration confirmed',
      body: (name) =>
        name ? `Your place at “${name}” is confirmed. Open Dorehami for details.` : 'Your registration is confirmed.',
    },
    'registration.cancelled': {
      title: 'Registration cancelled',
      body: (name) => (name ? `Your registration for “${name}” was cancelled.` : 'Your registration was cancelled.'),
    },
    'registration.new': {
      title: 'New registration',
      body: (name) => (name ? `Someone registered for “${name}”.` : 'You have a new registration.'),
    },
    'registration.attendee_cancelled': {
      title: 'A registration was cancelled',
      body: (name) => (name ? `A registration for “${name}” was cancelled.` : 'A registration was cancelled.'),
    },
    'event.material_change': {
      title: 'Event updated',
      body: (name) =>
        name
          ? `Details for “${name}” changed. Your registration is preserved.`
          : 'An event you registered for changed. Your registration is preserved.',
    },
    'occurrence.cancelled': {
      title: 'A session was cancelled',
      body: (name) => (name ? `One session of “${name}” was cancelled.` : 'One session of your event was cancelled.'),
    },
    'event.cancelled': {
      title: 'Event cancelled',
      body: (name) => (name ? `“${name}” was cancelled.` : 'An event you registered for was cancelled.'),
    },
    'event.unpublished': {
      title: 'Event unpublished',
      body: (name) =>
        name
          ? `“${name}” was removed from public discovery after review.`
          : 'Your event was removed from public discovery.',
    },
    'community.join_request': {
      title: 'Membership request',
      body: (name) =>
        name ? `You have a new membership request for “${name}”.` : 'You have a new membership request.',
    },
    'community.membership_decided': {
      title: 'Membership decision',
      body: (name) => (name ? `Your membership in “${name}” was decided.` : 'Your membership was decided.'),
    },
    'community.role_changed': {
      title: 'Community role changed',
      body: () => 'Your role in a community changed.',
    },
    'community.approved': {
      title: 'Community published',
      body: (name) => (name ? `“${name}” was approved and published.` : 'Your community was approved and published.'),
    },
    'community.rejected': {
      title: 'Community not approved',
      body: (name) => (name ? `“${name}” was not approved in review.` : 'Your community was not approved in review.'),
    },
    'organizer.verification_decided': {
      title: 'Organizer review',
      body: () => 'Your organizer verification decision is available on Dorehami.',
    },
    'organizer.suspended': {
      title: 'Organizer access suspended',
      body: () => 'Creating and managing events is currently unavailable.',
    },
    'post.comment': {
      title: 'New comment',
      body: (name) => (name ? `There is a new comment in “${name}”.` : 'There is a new comment.'),
    },
    'post.reaction': {
      title: 'New reaction',
      body: (name) => (name ? `Someone reacted to your post in “${name}”.` : 'Someone reacted to your post.'),
    },
    'message.received': {
      title: 'New message',
      body: () => 'You have a new private message. Open Dorehami to read it.',
    },
  },
}

export function buildPushContent(
  type: string,
  payload: Record<string, unknown> | null,
  locale: string | null | undefined,
): { title: string; body: string } {
  const language: PushLocale = locale === 'en' ? 'en' : 'fa'
  const table = copy[language] as Record<
    string,
    { title: string; body: (context: string, payload: Record<string, unknown> | null) => string }
  >
  const entry = table[type]
  if (!entry) {
    return language === 'fa'
      ? { title: 'اعلان تازه', body: 'به‌روزرسانی تازه‌ای در دورهمی دارید.' }
      : { title: 'New notification', body: 'There is a new update on Dorehami.' }
  }
  return { title: entry.title, body: entry.body(context(payload), payload) }
}
