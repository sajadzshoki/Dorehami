<script setup lang="ts">
// Resource-scoped community management. Every action is checked again by the
// server; this page only exposes buttons for the viewer's current role.
import type { CommunityDetail, CommunityDetailResponse, CommunityMember } from '~/types/communities'

const { t } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const requestFetch = useRequestFetch()
const { show } = useAppToast()
const slug = computed(() => String(route.params.id ?? ''))

const { data, error, refresh } = await useAsyncData(
  `community-manage-${slug.value}`,
  async () => {
    const response = await requestFetch<CommunityDetailResponse>(`/api/v1/communities/by-slug/${slug.value}`)
    return response.data.community
  },
  { watch: [slug] },
)
const community = computed<CommunityDetail | null>(() => data.value ?? null)
if (error.value || !community.value) {
  throw createError({ statusCode: 404, statusMessage: 'Community not found', fatal: true })
}
if (!community.value.viewer.canManage) {
  throw createError({
    statusCode: community.value.viewer.authenticated ? 403 : 404,
    statusMessage: 'Community managers only',
    fatal: true,
  })
}

const { data: membersData, refresh: refreshMembers } = await useAsyncData(
  `community-members-${slug.value}`,
  async () => {
    if (!community.value?.viewer.canManage) return [] as CommunityMember[]
    const response = await requestFetch<{ data: { members: CommunityMember[] } }>(
      `/api/v1/communities/${community.value.id}/members`,
    )
    return response.data.members
  },
  { watch: [() => community.value?.viewer.canManage] },
)
const members = computed(() => membersData.value ?? [])
const activeMembers = computed(() => members.value.filter((member) => member.status === 'active'))
const pendingMembers = computed(() => members.value.filter((member) => member.status === 'pending'))

const form = reactive({ name: '', description: '', joinPolicy: 'open' as 'open' | 'approval' })
watchEffect(() => {
  if (!community.value) return
  form.name = community.value.name
  form.description = community.value.description
  form.joinPolicy = community.value.joinPolicy
})
const busy = ref(false)
const actionError = ref('')
const archiveOpen = ref(false)
const coverInput = ref<HTMLInputElement | null>(null)
const coverBusy = ref(false)
const coverVersion = ref(0)

function errorText(failure: unknown): string {
  const reason = (failure as { data?: { error?: { code?: string; details?: { reason?: string } } } })?.data?.error
  if (reason?.details?.reason === 'sole_manager_must_appoint_successor') return t('community.errors.successor')
  if (reason?.details?.reason === 'last_manager') return t('community.errors.lastManager')
  if (reason?.code === 'FORBIDDEN') return t('community.errors.manager')
  return t('community.errors.generic')
}

async function run(action: () => Promise<unknown>, success?: string) {
  busy.value = true
  actionError.value = ''
  try {
    await action()
    await refresh()
    await refreshMembers()
    if (success) show(success, { tone: 'success' })
  } catch (failure) {
    actionError.value = errorText(failure)
  } finally {
    busy.value = false
  }
}

async function save() {
  if (!community.value) return
  await run(
    () =>
      $fetch(`/api/v1/communities/${community.value?.id}`, {
        method: 'PATCH',
        body: {
          name: form.name.trim(),
          description: form.description.trim(),
          joinPolicy: form.joinPolicy,
        },
      }),
    t('community.saved'),
  )
}

function decide(userId: string, decision: 'approve' | 'reject') {
  if (!community.value) return
  void run(() =>
    $fetch(`/api/v1/communities/${community.value?.id}/members/decide`, {
      method: 'POST',
      body: { userId, decision },
    }),
  )
}

function setManager(userId: string, makeManager: boolean) {
  if (!community.value) return
  void run(() =>
    $fetch(`/api/v1/communities/${community.value?.id}/members/${userId}/manager`, {
      method: makeManager ? 'POST' : 'DELETE',
      body: makeManager ? {} : undefined,
    }),
  )
}

function transfer(userId: string) {
  if (!community.value) return
  void run(
    () => $fetch(`/api/v1/communities/${community.value?.id}/transfer`, { method: 'POST', body: { userId } }),
    t('community.saved'),
  )
}

async function leave() {
  if (!community.value) return
  busy.value = true
  actionError.value = ''
  try {
    await $fetch(`/api/v1/communities/${community.value.id}/leave`, { method: 'POST', body: {} })
    await navigateTo(localePath('/communities'))
  } catch (failure) {
    actionError.value = errorText(failure)
  } finally {
    busy.value = false
  }
}

async function archive() {
  if (!community.value) return
  busy.value = true
  try {
    await $fetch(`/api/v1/communities/${community.value.id}`, { method: 'DELETE', body: {} })
    await navigateTo(localePath('/communities'))
  } catch (failure) {
    actionError.value = errorText(failure)
  } finally {
    busy.value = false
    archiveOpen.value = false
  }
}

async function uploadCover(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file || !community.value) return
  coverBusy.value = true
  actionError.value = ''
  try {
    const body = new FormData()
    body.set('file', file)
    body.set('purpose', 'community_cover')
    body.set('communityId', community.value.id)
    await $fetch('/api/v1/media', { method: 'POST', body })
    await refresh()
    coverVersion.value += 1
    show(t('community.coverUpdated'), { tone: 'success' })
  } catch (failure) {
    actionError.value =
      errorText(failure) === t('community.errors.generic') ? t('community.errors.upload') : errorText(failure)
  } finally {
    coverBusy.value = false
    if (coverInput.value) coverInput.value.value = ''
  }
}

const coverUrl = computed(() =>
  community.value?.coverMediaId
    ? `/api/v1/media/${community.value.coverMediaId}/content?v=${coverVersion.value}`
    : null,
)
</script>

<template>
  <div v-if="community" class="page-container max-w-4xl py-10">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p class="text-2xs font-bold uppercase tracking-[var(--tracking-wide)] text-subtle">
          {{ t('community.manage') }}
        </p>
        <h1 class="text-3xl font-black tracking-tight text-ink">{{ community.name }}</h1>
      </div>
      <UiAppButton variant="secondary" :to="localePath(`/communities/${community.slug}`)">
        {{ t('community.backToCommunities') }}
      </UiAppButton>
    </div>

    <p
      v-if="!community.viewer.canManage"
      role="alert"
      class="mt-4 rounded-md bg-danger/10 px-3 py-2 text-sm text-danger"
    >
      {{ t('community.errors.manager') }}
    </p>
    <p v-if="actionError" role="alert" class="mt-4 rounded-md bg-danger/10 px-3 py-2 text-sm text-danger">
      {{ actionError }}
    </p>

    <div class="mt-6 grid gap-6 lg:grid-cols-[1fr_18rem]">
      <form class="flex flex-col gap-4 rounded-xl bg-raised p-5 ring-1 ring-subtle-line" @submit.prevent="save">
        <h2 class="text-xl font-extrabold text-ink">{{ t('community.editTitle') }}</h2>
        <UiAppInput v-model="form.name" :label="t('createCommunity.name')" required />
        <div class="flex flex-col gap-1.5">
          <label for="manage-description" class="text-sm font-medium text-ink">{{
            t('createCommunity.description')
          }}</label>
          <textarea
            id="manage-description"
            v-model="form.description"
            rows="6"
            class="rounded-md border border-strong bg-raised p-3 text-sm text-ink focus:border-brand focus:outline-none"
          />
        </div>
        <UiAppSelect
          v-model="form.joinPolicy"
          :label="t('createCommunity.joinPolicy')"
          :options="[
            { value: 'open', label: t('communities.joinPolicyOpen') },
            { value: 'approval', label: t('communities.joinPolicyApproval') },
          ]"
        />
        <UiAppButton type="submit" :loading="busy" :disabled="busy">{{ t('common.save') }}</UiAppButton>
      </form>

      <div class="flex flex-col gap-4">
        <div class="rounded-xl bg-raised p-4 ring-1 ring-subtle-line">
          <h2 class="text-sm font-bold text-ink">{{ t('community.cover') }}</h2>
          <img v-if="coverUrl" :src="coverUrl" :alt="community.name" class="mt-2 h-28 w-full rounded-md object-cover" />
          <p class="mt-2 text-2xs text-subtle">{{ t('community.coverHint') }}</p>
          <input
            ref="coverInput"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            class="mt-2 block text-xs"
            @change="uploadCover"
          />
          <p v-if="coverBusy" class="mt-1 text-2xs text-muted">{{ t('common.loading') }}</p>
        </div>

        <div class="rounded-xl bg-raised p-4 ring-1 ring-subtle-line">
          <h2 class="text-sm font-bold text-ink">{{ t('community.leaveCta') }}</h2>
          <p class="mt-1 text-2xs text-muted">{{ t('community.leaveHint') }}</p>
          <UiAppButton variant="secondary" class="mt-3" :loading="busy" @click="leave">
            {{ t('community.leaveCta') }}
          </UiAppButton>
        </div>

        <div class="rounded-xl bg-raised p-4 ring-1 ring-subtle-line">
          <h2 class="text-sm font-bold text-ink">{{ t('community.archive') }}</h2>
          <p class="mt-1 text-2xs text-muted">{{ t('community.archiveConfirm') }}</p>
          <UiAppButton variant="danger" class="mt-3" @click="archiveOpen = true">{{
            t('community.archive')
          }}</UiAppButton>
        </div>
      </div>
    </div>

    <section class="mt-8">
      <h2 class="text-xl font-extrabold text-ink">{{ t('community.pendingRequests') }}</h2>
      <p v-if="pendingMembers.length === 0" class="mt-2 text-sm text-muted">{{ t('common.empty') }}</p>
      <ul v-else class="mt-3 flex flex-col gap-2">
        <li
          v-for="member in pendingMembers"
          :key="member.userId"
          class="flex flex-wrap items-center justify-between gap-2 rounded-md bg-raised p-3 ring-1 ring-subtle-line"
        >
          <span class="text-sm font-semibold text-ink">{{ member.displayName || t('community.deletedUser') }}</span>
          <span class="flex gap-2">
            <UiAppButton size="sm" @click="decide(member.userId, 'approve')">{{ t('community.approve') }}</UiAppButton>
            <UiAppButton size="sm" variant="secondary" @click="decide(member.userId, 'reject')">{{
              t('community.reject')
            }}</UiAppButton>
          </span>
        </li>
      </ul>
    </section>

    <section class="mt-8">
      <h2 class="text-xl font-extrabold text-ink">{{ t('community.membersTitle') }}</h2>
      <ul class="mt-3 flex flex-col gap-2">
        <li
          v-for="member in activeMembers"
          :key="member.userId"
          class="flex flex-wrap items-center justify-between gap-2 rounded-md bg-raised p-3 ring-1 ring-subtle-line"
        >
          <span class="text-sm font-semibold text-ink">
            {{ member.displayName || t('community.deletedUser') }}
            <span
              v-if="community.managers.some((manager) => manager.userId === member.userId)"
              class="ms-2 rounded-pill bg-brand-soft px-2 py-0.5 text-2xs font-bold text-brand-strong"
            >
              {{ t('community.manager') }}
            </span>
          </span>
          <span class="flex flex-wrap gap-2">
            <UiAppButton
              v-if="!community.managers.some((manager) => manager.userId === member.userId)"
              size="sm"
              variant="secondary"
              @click="setManager(member.userId, true)"
            >
              {{ t('community.manager') }}
            </UiAppButton>
            <UiAppButton v-else size="sm" variant="secondary" @click="setManager(member.userId, false)">
              {{ t('community.demote') }}
            </UiAppButton>
            <UiAppButton
              v-if="member.userId !== community.founder.userId"
              size="sm"
              variant="ghost"
              @click="transfer(member.userId)"
            >
              {{ t('community.transfer') }}
            </UiAppButton>
          </span>
        </li>
      </ul>
    </section>

    <UiAppDialog
      v-model:open="archiveOpen"
      :title="t('community.archive')"
      :description="t('community.archiveConfirm')"
    >
      <template #footer>
        <UiAppButton variant="secondary" @click="archiveOpen = false">{{ t('common.cancel') }}</UiAppButton>
        <UiAppButton variant="danger" :loading="busy" @click="archive">{{ t('community.archive') }}</UiAppButton>
      </template>
    </UiAppDialog>
  </div>
</template>
