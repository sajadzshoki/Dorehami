<script setup lang="ts">
// Public community page backed entirely by the API: membership, events, posts,
// comments, reactions, reporting and blocking. No demo community data is read.
import type {
  CommunityDetail,
  CommunityDetailResponse,
  CommentView,
  PostDetail,
  PostDetailResponse,
  PostListResponse,
  PostView,
} from '~/types/communities'
import type { EventSummary } from '~/types/events'
import { toEventCard } from '~/utils/event-view'

const { t, locale } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const requestFetch = useRequestFetch()
const { user, authenticated } = useSession()
const { show } = useAppToast()
const ja = computed(() => locale.value === 'fa')
const slug = computed(() => String(route.params.id ?? ''))

const { data, error, refresh } = await useAsyncData(
  `community-${slug.value}`,
  async () => {
    const [community, events] = await Promise.all([
      requestFetch<CommunityDetailResponse>(`/api/v1/communities/by-slug/${slug.value}`),
      requestFetch<{ data: { items: EventSummary[] } }>(`/api/v1/communities/by-slug/${slug.value}/events`),
    ])
    return { community: community.data.community, events: events.data.items }
  },
  { watch: [slug] },
)

// The community id is needed for the posts endpoint; fetch the feed after the
// detail resolves so anonymous and signed-in readers see the same list.
const { data: feed, refresh: refreshFeed } = await useAsyncData(
  `community-posts-${slug.value}`,
  async () => {
    const community = data.value?.community
    if (!community) return { items: [] as PostView[] }
    return (await requestFetch<PostListResponse>(`/api/v1/communities/${community.id}/posts`)).data
  },
  { watch: [slug, () => data.value?.community.id] },
)

const community = computed<CommunityDetail | null>(() => data.value?.community ?? null)
const events = computed(() =>
  (data.value?.events ?? [])
    .map((event) => toEventCard(event))
    .filter((event): event is NonNullable<typeof event> => Boolean(event)),
)
const posts = computed<PostView[]>(() => feed.value?.items ?? [])
const isAuthenticated = computed(() => authenticated.value)
const busy = ref(false)
const actionError = ref('')
const composer = ref('')
const posting = ref(false)
const openPostId = ref<string | null>(null)
const openPost = ref<PostDetail | null>(null)
const comments = ref<Record<string, string>>({})
const reportOpen = ref(false)
const reportTarget = ref<{ type: 'post' | 'comment'; id: string } | null>(null)
const reportReason = ref('spam')
const reportDetails = ref('')

const location = computed(() => {
  if (!community.value) return ''
  return community.value.city ? (ja.value ? community.value.city.nameFa : community.value.city.nameEn) : ''
})
const coverUrl = computed(() =>
  community.value?.coverMediaId ? `/api/v1/media/${community.value.coverMediaId}/content` : null,
)
const joinLabel = computed(() => {
  const membership = community.value?.viewer.membership
  if (membership === 'active') return t('community.joinedCta')
  if (membership === 'pending') return t('community.pending')
  if (community.value?.joinPolicy === 'approval') return t('communities.joinPolicyApproval')
  return t('community.joinCta')
})

if (error.value) throw createError({ statusCode: 404, statusMessage: 'Community not found', fatal: true })

useSeoMeta({
  title: () => (community.value ? `${community.value.name} — ${t('communities.title')}` : t('meta.communities.title')),
  description: () => community.value?.summary ?? t('meta.communities.description'),
})

function errorText(failure: unknown): string {
  const code = (failure as { data?: { error?: { code?: string; details?: { reason?: string } } } })?.data?.error
  if (code?.details?.reason === 'sole_manager_must_appoint_successor') return t('community.errors.successor')
  if (code?.details?.reason === 'interaction_blocked') return t('community.errors.blocked')
  if (code?.details?.reason === 'membership_required') return t('community.errors.member')
  if (code?.code === 'FORBIDDEN') return t('community.errors.manager')
  return t('community.errors.generic')
}

async function join() {
  if (!community.value) return
  if (!isAuthenticated.value) {
    await navigateTo({ path: localePath('/login'), query: { redirect: route.fullPath } })
    return
  }
  busy.value = true
  actionError.value = ''
  try {
    const response = await $fetch<{ data: { membership: { status: string } } }>(
      `/api/v1/communities/${community.value.id}/join`,
      {
        method: 'POST',
        body: {},
      },
    )
    show(response.data.membership.status === 'pending' ? t('community.joinPending') : t('community.joinedCta'), {
      tone: 'success',
    })
    await refresh()
  } catch (failure) {
    actionError.value = errorText(failure)
  } finally {
    busy.value = false
  }
}

async function leave() {
  if (!community.value) return
  busy.value = true
  actionError.value = ''
  try {
    await $fetch(`/api/v1/communities/${community.value.id}/leave`, { method: 'POST', body: {} })
    show(t('community.leaveCta'), { tone: 'success' })
    await refresh()
  } catch (failure) {
    actionError.value = errorText(failure)
  } finally {
    busy.value = false
  }
}

async function createPost() {
  if (!community.value || composer.value.trim().length === 0) return
  if (!isAuthenticated.value) {
    await navigateTo({ path: localePath('/login'), query: { redirect: route.fullPath } })
    return
  }
  posting.value = true
  actionError.value = ''
  try {
    await $fetch(`/api/v1/communities/${community.value.id}/posts`, {
      method: 'POST',
      body: { body: composer.value.trim() },
    })
    composer.value = ''
    await refreshFeed()
  } catch (failure) {
    actionError.value = errorText(failure)
  } finally {
    posting.value = false
  }
}

async function requireLogin() {
  if (isAuthenticated.value) return false
  await navigateTo({ path: localePath('/login'), query: { redirect: route.fullPath } })
  return true
}

async function toggleReaction(post: PostView) {
  if (await requireLogin()) return
  try {
    await $fetch(`/api/v1/posts/${post.id}/reactions`, { method: 'POST', body: {} })
    await refreshFeed()
  } catch (failure) {
    actionError.value = errorText(failure)
  }
}

async function loadPost(id: string) {
  if (openPostId.value === id) {
    openPostId.value = null
    openPost.value = null
    return
  }
  openPostId.value = id
  openPost.value = null
  try {
    const response = await $fetch<PostDetailResponse>(`/api/v1/posts/${id}`)
    openPost.value = response.data.post
  } catch (failure) {
    actionError.value = errorText(failure)
  }
}

async function addComment(post: PostView) {
  const body = comments.value[post.id]?.trim()
  if (!body) return
  try {
    await $fetch(`/api/v1/posts/${post.id}/comments`, { method: 'POST', body: { body } })
    comments.value[post.id] = ''
    await loadPost(post.id)
    await refreshFeed()
  } catch (failure) {
    actionError.value = errorText(failure)
  }
}

async function openReport(type: 'post' | 'comment', id: string) {
  if (await requireLogin()) return
  reportTarget.value = { type, id }
  reportReason.value = 'spam'
  reportDetails.value = ''
  reportOpen.value = true
}

async function submitReport() {
  if (!reportTarget.value) return
  try {
    await $fetch('/api/v1/reports', {
      method: 'POST',
      body: {
        targetType: reportTarget.value.type,
        targetId: reportTarget.value.id,
        reason: reportReason.value,
        ...(reportDetails.value.trim() ? { details: reportDetails.value.trim() } : {}),
      },
    })
    reportOpen.value = false
    show(t('community.reportThanks'), { tone: 'success' })
  } catch (failure) {
    actionError.value = errorText(failure)
  }
}

async function blockAuthor(userId: string) {
  if (!isAuthenticated.value) return
  try {
    await $fetch('/api/v1/blocks', { method: 'POST', body: { userId } })
    await refreshFeed()
    show(t('community.blocked'), { tone: 'success' })
  } catch (failure) {
    actionError.value = errorText(failure)
  }
}

async function messageAuthor(userId: string) {
  if (!isAuthenticated.value || !user.value || user.value.id === userId) return
  try {
    const response = await $fetch<{ data: { id: string } }>('/api/v1/conversations', {
      method: 'POST',
      body: { userId },
    })
    await navigateTo(localePath(`/messages?c=${response.data.id}`))
  } catch (failure) {
    const reason = (failure as { data?: { error?: { details?: { reason?: string } } } })?.data?.error?.details?.reason
    show(reason === 'shared_context_required' ? t('messages.noContext') : errorText(failure), { tone: 'danger' })
  }
}

async function moderate(post: PostView, action: 'hide' | 'remove' | 'restore') {
  try {
    await $fetch(`/api/v1/posts/${post.id}/moderate`, { method: 'POST', body: { action } })
    await refreshFeed()
  } catch (failure) {
    actionError.value = errorText(failure)
  }
}

async function moderateComment(comment: CommentView, action: 'hide' | 'remove' | 'restore') {
  try {
    await $fetch(`/api/v1/comments/${comment.id}/moderate`, { method: 'POST', body: { action } })
    await loadPost(comment.postId)
    await refreshFeed()
  } catch (failure) {
    actionError.value = errorText(failure)
  }
}

function dateLabel(value: string): string {
  return new Intl.DateTimeFormat(ja.value ? 'fa-IR' : 'en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}
</script>

<template>
  <div v-if="community" class="pb-10">
    <section
      class="relative overflow-hidden bg-brand-soft"
      :class="coverUrl ? 'h-40 sm:h-56' : 'h-28 sm:h-40'"
      :style="{
        backgroundImage: coverUrl
          ? undefined
          : 'linear-gradient(135deg, var(--surface-accent-soft), var(--surface-warm))',
      }"
    >
      <img v-if="coverUrl" :src="coverUrl" :alt="community.name" class="size-full object-cover" />
      <template v-else>
        <span
          class="pointer-events-none absolute inset-y-0 start-0 grid w-40 place-items-center text-[7rem] font-black leading-none text-brand-strong/15 sm:w-56 sm:text-[9rem]"
          aria-hidden="true"
        >
          {{ community.name.trim().charAt(0) }}
        </span>
        <span
          class="pointer-events-none absolute -bottom-12 end-8 size-36 rounded-pill border-[1.25rem] border-brand/10 sm:size-48"
          aria-hidden="true"
        />
      </template>
    </section>

    <div class="page-container">
      <div class="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <span
              v-for="category in community.categories"
              :key="category"
              class="rounded-pill bg-raised px-2.5 py-1 text-2xs font-bold text-muted ring-1 ring-subtle-line"
            >
              {{ t(`category.${category}`) }}
            </span>
            <span v-if="location" class="text-xs font-semibold text-muted">{{ location }}</span>
          </div>
          <h1 class="mt-2 text-3xl font-black leading-tight tracking-tight text-ink sm:text-4xl">
            {{ community.name }}
          </h1>
          <p class="mt-1.5 max-w-[60ch] text-sm text-muted sm:text-base">{{ community.summary }}</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <UiAppButton
            v-if="community.viewer.canManage"
            :to="localePath(`/communities/${community.slug}/manage`)"
            variant="secondary"
            icon="sliders"
          >
            {{ t('community.manage') }}
          </UiAppButton>
          <UiAppButton
            v-else-if="community.viewer.membership === 'active'"
            variant="secondary"
            icon="check"
            :loading="busy"
            @click="leave"
          >
            {{ t('community.joinedCta') }}
          </UiAppButton>
          <UiAppButton
            v-else
            icon="plus"
            :loading="busy"
            :disabled="community.viewer.membership === 'pending'"
            @click="join"
          >
            {{ joinLabel }}
          </UiAppButton>
        </div>
      </div>

      <p v-if="actionError" role="alert" class="mt-3 rounded-md bg-danger/10 px-3 py-2 text-sm text-danger">
        {{ actionError }}
      </p>
      <p v-if="!community.viewer.canPost && community.viewer.membership !== 'active'" class="mt-3 text-xs text-subtle">
        {{ t('community.membersOnly') }}
      </p>

      <div class="mt-8 grid gap-8 lg:grid-cols-[1fr_19rem] lg:items-start">
        <div class="flex flex-col gap-8">
          <section aria-labelledby="community-events">
            <div class="mb-4 flex items-baseline gap-2">
              <h2 id="community-events" class="text-2xl font-extrabold text-ink">{{ t('community.upcoming') }}</h2>
              <span class="text-xs font-semibold text-subtle">
                {{ formatNumber(events.length, locale as 'fa' | 'en') }} {{ t('community.stats.events') }}
              </span>
            </div>
            <div v-if="events.length" class="flex flex-col gap-3">
              <UiAppEventCard v-for="event in events" :key="event.id" :event="event" variant="wide" />
            </div>
            <UiAppEmptyState
              v-else
              icon="calendar"
              :title="t('community.noUpcoming')"
              :body="t('community.noUpcomingBody')"
            />
          </section>

          <section aria-labelledby="community-posts">
            <h2 id="community-posts" class="text-2xl font-extrabold text-ink">{{ t('community.posts') }}</h2>

            <div v-if="community.viewer.canPost" class="mt-4 rounded-xl bg-raised p-4 ring-1 ring-subtle-line">
              <label for="post-body" class="sr-only">{{ t('community.postPlaceholder') }}</label>
              <textarea
                id="post-body"
                v-model="composer"
                rows="3"
                :placeholder="t('community.postPlaceholder')"
                class="w-full resize-y rounded-md border border-strong bg-raised p-3 text-sm text-ink placeholder:text-subtle focus:border-brand focus:outline-none"
              />
              <div class="mt-2 flex justify-end">
                <UiAppButton :loading="posting" :disabled="!composer.trim()" @click="createPost">
                  {{ posting ? t('community.posting') : t('community.postCta') }}
                </UiAppButton>
              </div>
            </div>

            <UiAppEmptyState
              v-if="posts.length === 0"
              class="mt-4"
              icon="communities"
              :title="t('community.noPosts')"
              :body="t('community.noPostsBody')"
            />

            <ul v-else class="mt-4 flex flex-col gap-3">
              <li v-for="post in posts" :key="post.id" class="rounded-xl bg-raised p-4 ring-1 ring-subtle-line">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2">
                    <span
                      class="grid size-8 place-items-center rounded-pill bg-brand-soft text-xs font-bold text-brand-strong"
                    >
                      {{ post.author.displayName.slice(0, 2) || '؟' }}
                    </span>
                    <div>
                      <p class="text-sm font-bold text-ink">
                        {{ post.author.displayName || t('community.deletedUser') }}
                      </p>
                      <p class="text-2xs text-subtle">{{ dateLabel(post.createdAt) }}</p>
                    </div>
                  </div>
                  <div class="flex items-center gap-1">
                    <button
                      v-if="user && user.id !== post.author.userId"
                      type="button"
                      class="rounded-pill px-2 py-1 text-2xs font-semibold text-muted hover:bg-sunken hover:text-ink"
                      @click="messageAuthor(post.author.userId)"
                    >
                      {{ t('community.message') }}
                    </button>
                    <button
                      v-if="user && user.id !== post.author.userId"
                      type="button"
                      class="rounded-pill px-2 py-1 text-2xs font-semibold text-muted hover:bg-sunken hover:text-ink"
                      @click="blockAuthor(post.author.userId)"
                    >
                      {{ t('community.block') }}
                    </button>
                    <button
                      type="button"
                      class="rounded-pill px-2 py-1 text-2xs font-semibold text-muted hover:bg-sunken hover:text-ink"
                      @click="openReport('post', post.id)"
                    >
                      {{ t('community.report') }}
                    </button>
                  </div>
                </div>

                <p class="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-ink">{{ post.body }}</p>
                <p v-if="post.status !== 'published'" class="mt-2 text-2xs font-bold text-warning">
                  {{ t(`community.${post.status}`) }}
                </p>

                <div class="mt-3 flex flex-wrap items-center gap-2 border-t border-subtle-line pt-3">
                  <button
                    type="button"
                    class="rounded-pill px-3 py-1.5 text-xs font-semibold ring-1 ring-subtle-line"
                    :class="post.reactedByViewer ? 'bg-brand-soft text-brand-strong' : 'text-muted hover:bg-sunken'"
                    :aria-pressed="post.reactedByViewer"
                    :aria-label="isAuthenticated ? undefined : t('messages.loginRequired')"
                    @click="toggleReaction(post)"
                  >
                    {{ post.reactedByViewer ? t('community.unreact') : t('community.react') }} ·
                    {{ formatNumber(post.reactionCount, locale as 'fa' | 'en') }}
                  </button>
                  <button
                    type="button"
                    class="rounded-pill px-3 py-1.5 text-xs font-semibold text-muted hover:bg-sunken"
                    @click="loadPost(post.id)"
                  >
                    {{ t('community.comments') }} ·
                    {{ formatNumber(post.commentCount, locale as 'fa' | 'en') }}
                  </button>
                  <template v-if="post.canModerate">
                    <button
                      type="button"
                      class="rounded-pill px-2 py-1 text-2xs font-semibold text-muted hover:bg-sunken"
                      @click="moderate(post, post.status === 'published' ? 'hide' : 'restore')"
                    >
                      {{ post.status === 'published' ? t('community.hide') : t('community.restore') }}
                    </button>
                    <button
                      v-if="post.status !== 'removed'"
                      type="button"
                      class="rounded-pill px-2 py-1 text-2xs font-semibold text-danger hover:bg-sunken"
                      @click="moderate(post, 'remove')"
                    >
                      {{ t('community.remove') }}
                    </button>
                  </template>
                </div>

                <div v-if="openPostId === post.id" class="mt-4 border-t border-subtle-line pt-3">
                  <p v-if="!openPost" class="text-xs text-muted">{{ t('common.loading') }}</p>
                  <template v-else>
                    <ul v-if="openPost.comments.length" class="flex flex-col gap-2">
                      <li v-for="comment in openPost.comments" :key="comment.id" class="rounded-md bg-sunken p-3">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                          <p class="text-xs font-bold text-ink">
                            {{ comment.author.displayName || t('community.deletedUser') }}
                          </p>
                          <span class="flex items-center gap-2">
                            <button
                              v-if="comment.canModerate"
                              type="button"
                              class="text-2xs font-semibold text-muted hover:text-ink"
                              @click="moderateComment(comment, comment.status === 'published' ? 'hide' : 'restore')"
                            >
                              {{ comment.status === 'published' ? t('community.hide') : t('community.restore') }}
                            </button>
                            <button
                              type="button"
                              class="text-2xs font-semibold text-muted hover:text-ink"
                              @click="openReport('comment', comment.id)"
                            >
                              {{ t('community.report') }}
                            </button>
                          </span>
                        </div>
                        <p class="mt-1 whitespace-pre-wrap text-sm text-ink">{{ comment.body }}</p>
                      </li>
                    </ul>
                    <div v-if="community.viewer.canPost" class="mt-3 flex gap-2">
                      <input
                        v-model="comments[post.id]"
                        type="text"
                        :placeholder="t('community.commentPlaceholder')"
                        class="h-10 min-w-0 flex-1 rounded-md border border-strong bg-raised px-3 text-sm text-ink placeholder:text-subtle focus:border-brand focus:outline-none"
                        @keyup.enter="addComment(post)"
                      />
                      <UiAppButton size="sm" @click="addComment(post)">{{ t('community.commentCta') }}</UiAppButton>
                    </div>
                  </template>
                </div>
              </li>
            </ul>
          </section>
        </div>

        <aside class="flex flex-col gap-4 lg:sticky lg:top-[calc(var(--layout-header)+1rem)]">
          <div class="rounded-xl bg-raised p-4 ring-1 ring-subtle-line/70">
            <dl class="grid grid-cols-2 gap-3">
              <div class="rounded-md bg-sunken p-3">
                <dt class="text-2xs font-semibold text-subtle">{{ t('community.stats.members') }}</dt>
                <dd class="mt-0.5 text-lg font-extrabold text-ink tabular-nums">
                  {{ formatNumber(community.memberCount, locale as 'fa' | 'en') }}
                </dd>
              </div>
              <div class="rounded-md bg-sunken p-3">
                <dt class="text-2xs font-semibold text-subtle">{{ t('community.stats.events') }}</dt>
                <dd class="mt-0.5 text-lg font-extrabold text-ink tabular-nums">
                  {{ formatNumber(community.upcomingEventCount, locale as 'fa' | 'en') }}
                </dd>
              </div>
            </dl>
            <p class="mt-4 text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-subtle">
              {{ t('community.members') }}
            </p>
            <ul class="mt-2 flex flex-col gap-2">
              <li v-for="manager in community.managers" :key="manager.userId" class="flex items-center gap-2">
                <UiAppAvatar :name="manager.displayName.slice(0, 2) || '؟'" size="sm" ring />
                <span class="truncate text-sm font-semibold text-ink">{{
                  manager.displayName || t('community.deletedUser')
                }}</span>
              </li>
            </ul>
            <p class="mt-4 text-2xs text-subtle">{{ t('community.membersNote') }}</p>
          </div>
        </aside>
      </div>
    </div>

    <UiAppDialog v-model:open="reportOpen" :title="t('community.reportTitle')" :description="t('community.reportBody')">
      <label for="report-reason" class="text-sm font-medium text-ink">{{ t('community.reportReason') }}</label>
      <select
        id="report-reason"
        v-model="reportReason"
        class="mt-1 h-10 w-full rounded-md border border-strong bg-raised px-2 text-sm text-ink"
      >
        <option
          v-for="reason in ['spam', 'harassment', 'hate', 'violence', 'sexual', 'misinformation', 'other']"
          :key="reason"
          :value="reason"
        >
          {{ t(`report.reasons.${reason}`) }}
        </option>
      </select>
      <label for="report-details" class="mt-3 block text-sm font-medium text-ink">{{
        t('community.reportDetails')
      }}</label>
      <textarea
        id="report-details"
        v-model="reportDetails"
        rows="3"
        class="mt-1 w-full rounded-md border border-strong bg-raised p-2 text-sm text-ink"
      />
      <template #footer>
        <UiAppButton variant="secondary" @click="reportOpen = false">{{ t('common.cancel') }}</UiAppButton>
        <UiAppButton @click="submitReport">{{ t('community.reportSubmit') }}</UiAppButton>
      </template>
    </UiAppDialog>
  </div>
</template>
