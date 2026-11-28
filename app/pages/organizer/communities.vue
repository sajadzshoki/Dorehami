<script setup lang="ts">
// Communities this organizer actually manages. The list is resource-scoped on the
// server by an active `manager` membership; owning an organizer profile alone
// grants no rights over someone else's community.
import type { ManagedCommunityView } from '~/types/admin'

const { t } = useI18n()
const localePath = useLocalePath()
const requestFetch = useRequestFetch()
const { authenticated, pending: sessionPending } = useSession()

useSeoMeta({ title: () => t('meta.organizer.communities'), robots: 'noindex, nofollow' })

const { data, error } = await useAsyncData(
  'organizer-managed-communities',
  async () => {
    if (!authenticated.value) return { items: [] as ManagedCommunityView[] }
    const response = await requestFetch<{ data: { items: ManagedCommunityView[] } }>('/api/v1/me/organizer/communities')
    return response.data
  },
  { watch: [authenticated] },
)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Not found' })
const communities = computed(() => data.value?.items ?? [])
</script>

<template>
  <div class="page-container py-8">
    <nav class="flex items-center gap-1.5 text-xs text-subtle">
      <NuxtLink :to="localePath('/organizer')" class="hover:text-ink">{{ t('organizer.title') }}</NuxtLink>
      <UiAppIcon name="chevron-right" :size="13" class="rtl:rotate-180" />
      <span class="text-muted">{{ t('organizer.communities.title') }}</span>
    </nav>

    <header class="mt-3 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-3xl font-black text-ink">{{ t('organizer.communities.title') }}</h1>
        <p class="mt-1 max-w-2xl text-sm text-muted">{{ t('organizer.communities.lead') }}</p>
      </div>
      <UiAppButton v-if="authenticated" :to="localePath('/communities/new')" icon="plus">
        {{ t('organizer.communities.create') }}
      </UiAppButton>
    </header>

    <UiAppEmptyState
      v-if="!sessionPending && !authenticated"
      class="mt-8"
      icon="user"
      :title="t('organizer.signInRequired')"
    >
      <UiAppButton :to="localePath('/login')">{{ t('auth.verify') }}</UiAppButton>
    </UiAppEmptyState>

    <template v-else>
      <UiAppEmptyState
        v-if="communities.length === 0"
        class="mt-8"
        icon="communities"
        :title="t('organizer.communities.empty')"
        :body="t('organizer.communities.emptyBody')"
      >
        <UiAppButton :to="localePath('/communities')">{{ t('nav.communities') }}</UiAppButton>
      </UiAppEmptyState>

      <ul v-else class="mt-6 grid gap-3 sm:grid-cols-2">
        <li
          v-for="community in communities"
          :key="community.id"
          class="rounded-xl bg-raised p-5 ring-1 ring-subtle-line/70"
        >
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div class="min-w-0">
              <h2 class="truncate text-lg font-extrabold text-ink">{{ community.name }}</h2>
              <p class="font-mono text-2xs text-subtle" dir="ltr">{{ community.slug }}</p>
            </div>
            <span
              class="rounded-pill px-2 py-0.5 text-2xs font-bold"
              :class="
                community.status === 'published'
                  ? 'bg-success-soft text-success'
                  : community.status === 'pending_review'
                    ? 'bg-warning-soft text-warning'
                    : 'bg-sunken text-muted'
              "
            >
              {{ t(`organizer.communities.status.${community.status}`) }}
            </span>
          </div>
          <p class="mt-3 text-xs text-muted">
            {{
              t('organizer.communities.stats', {
                members: community.memberCount,
                posts: community.postCount,
                events: community.eventCount,
              })
            }}
          </p>
          <div class="mt-4 flex flex-wrap gap-2">
            <UiAppButton size="sm" :to="localePath(`/communities/${community.slug}/manage`)" icon="settings">
              {{ t('organizer.communities.manage') }}
            </UiAppButton>
            <UiAppButton
              v-if="community.status === 'published'"
              size="sm"
              variant="secondary"
              :to="localePath(`/communities/${community.slug}`)"
            >
              {{ t('organizer.viewPublic') }}
            </UiAppButton>
          </div>
        </li>
      </ul>
    </template>
  </div>
</template>
