<script setup lang="ts">
// Private conversations. The selected id is in the query, so refresh/back keeps
// the conversation; the API decides access and marks incoming messages read.
import type { ConversationListResponse, MessageListResponse, MessageView } from '~/types/communities'

const { t, locale } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const requestFetch = useRequestFetch()
const { authenticated, pending: sessionPending, user } = useSession()

useSeoMeta({ title: () => t('messages.title'), robots: 'noindex, nofollow' })

const selectedId = computed(() => (typeof route.query.c === 'string' ? route.query.c : ''))
const { data: conversations, refresh: refreshConversations } = await useAsyncData(
  'conversations',
  async () => {
    if (!authenticated.value) return []
    const response = await requestFetch<ConversationListResponse>('/api/v1/conversations')
    return response.data.conversations
  },
  { watch: [authenticated] },
)
const { data: messages, refresh: refreshMessages } = await useAsyncData(
  `messages-${selectedId.value}`,
  async () => {
    if (!selectedId.value || !authenticated.value) return [] as MessageView[]
    const response = await requestFetch<MessageListResponse>(`/api/v1/conversations/${selectedId.value}`)
    return response.data.items
  },
  { watch: [selectedId, authenticated] },
)
const list = computed(() => conversations.value ?? [])
const thread = computed(() => messages.value ?? [])
const selected = computed(() => list.value.find((conversation) => conversation.id === selectedId.value) ?? null)
const draft = ref('')
const sending = ref(false)
const error = ref('')

async function send() {
  if (!draft.value.trim() || !selectedId.value) return
  sending.value = true
  error.value = ''
  try {
    await $fetch(`/api/v1/conversations/${selectedId.value}/messages`, {
      method: 'POST',
      body: { body: draft.value.trim() },
    })
    draft.value = ''
    await refreshMessages()
    await refreshConversations()
  } catch (failure) {
    const reason = (failure as { data?: { error?: { details?: { reason?: string } } } })?.data?.error?.details?.reason
    error.value = reason === 'interaction_blocked' ? t('messages.blocked') : t('community.errors.generic')
  } finally {
    sending.value = false
  }
}

function time(value: string): string {
  return new Intl.DateTimeFormat(locale.value === 'fa' ? 'fa-IR' : 'en-GB', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(value))
}

async function startFirst() {
  await navigateTo(localePath('/communities'))
}
</script>

<template>
  <div class="page-container py-10">
    <h1 class="text-3xl font-black tracking-tight text-ink">{{ t('messages.title') }}</h1>
    <p class="mt-2 text-sm text-muted">{{ t('messages.lead') }}</p>

    <p v-if="sessionPending" class="mt-6 text-sm text-muted">{{ t('common.loading') }}</p>
    <div v-else-if="!authenticated" class="mt-6 rounded-xl bg-raised p-6 ring-1 ring-subtle-line">
      <p class="text-sm text-muted">{{ t('messages.loginRequired') }}</p>
      <UiAppButton class="mt-4" :to="localePath('/login')">{{ t('auth.loginCta') }}</UiAppButton>
    </div>

    <div v-else class="mt-6 grid gap-4 lg:grid-cols-[20rem_1fr]">
      <aside class="rounded-xl bg-raised p-2 ring-1 ring-subtle-line">
        <p v-if="list.length === 0" class="p-4 text-sm text-muted">{{ t('messages.empty') }}</p>
        <NuxtLink
          v-for="conversation in list"
          :key="conversation.id"
          :to="{ path: localePath('/messages'), query: { c: conversation.id } }"
          class="block rounded-lg p-3 transition-colors"
          :class="conversation.id === selectedId ? 'bg-brand-soft' : 'hover:bg-sunken'"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="truncate text-sm font-bold text-ink">{{
              conversation.other.displayName || t('community.deletedUser')
            }}</span>
            <span v-if="conversation.unreadCount" class="rounded-pill bg-brand px-1.5 text-2xs font-bold text-brand-on">{{
              conversation.unreadCount
            }}</span>
          </div>
          <p class="mt-1 line-clamp-1 text-2xs text-muted">
            {{ conversation.lastMessage || t('messages.noMessages') }}
          </p>
        </NuxtLink>
      </aside>

      <section class="flex min-h-[28rem] flex-col rounded-xl bg-raised ring-1 ring-subtle-line">
        <template v-if="selected">
          <header class="border-b border-subtle-line px-4 py-3">
            <h2 class="text-sm font-bold text-ink">{{ selected.other.displayName || t('community.deletedUser') }}</h2>
          </header>
          <div class="flex-1 overflow-y-auto p-4">
            <ul class="flex flex-col gap-2">
              <li
                v-for="message in thread"
                :key="message.id"
                class="max-w-[80%] rounded-lg px-3 py-2 text-sm"
                :class="message.senderId === user?.id ? 'self-end bg-brand text-brand-on' : 'bg-sunken text-ink'"
              >
                <p class="whitespace-pre-wrap">{{ message.body }}</p>
                <p class="mt-1 text-2xs opacity-70">{{ time(message.createdAt) }}</p>
              </li>
            </ul>
          </div>
          <div class="border-t border-subtle-line p-3">
            <p v-if="error" role="alert" class="mb-2 text-xs font-semibold text-danger">{{ error }}</p>
            <div class="flex gap-2">
              <input
                v-model="draft"
                type="text"
                :placeholder="t('messages.placeholder')"
                class="h-10 min-w-0 flex-1 rounded-md border border-strong bg-raised px-3 text-sm text-ink focus:border-brand focus:outline-none"
                @keyup.enter="send"
              />
              <UiAppButton :loading="sending" :disabled="!draft.trim()" @click="send">
                {{ sending ? t('messages.sending') : t('messages.send') }}
              </UiAppButton>
            </div>
          </div>
        </template>
        <div v-else class="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
          <p class="text-xl font-extrabold text-ink">
            {{ list.length === 0 ? t('messages.empty') : t('messages.select') }}
          </p>
          <p class="max-w-[46ch] text-sm text-muted">
            {{ list.length === 0 ? t('messages.emptyBody') : t('messages.selectBody') }}
          </p>
          <UiAppButton v-if="list.length === 0" variant="secondary" @click="startFirst">
            {{ t('communities.title') }}
          </UiAppButton>
        </div>
      </section>
    </div>
  </div>
</template>
