<script setup lang="ts">
// Create a community: POST /communities then POST /communities/:id/publish.
// Established organizers publish immediately; others enter review. The response
// status from the API decides the message, never a client-side guess.
import type { CommunityDetail } from '~/types/communities'

const { t, locale } = useI18n()
const localePath = useLocalePath()
const requestFetch = useRequestFetch()
const { authenticated, pending: sessionPending } = useSession()

useSeoMeta({ title: () => t('createCommunity.title'), robots: 'noindex, nofollow' })

const form = reactive({
  name: '',
  description: '',
  city: '',
  categories: [] as string[],
  joinPolicy: 'open' as 'open' | 'approval',
})
const busy = ref(false)
const error = ref('')

const catalog = await useAsyncData('catalog', () =>
  requestFetch<{
    data: {
      cities: { slug: string; nameFa: string; nameEn: string }[]
      categories: { slug: string; nameFa: string; nameEn: string }[]
    }
  }>('/api/v1/catalog'),
)
const ja = computed(() => locale.value === 'fa')
const cityOptions = computed(() => [
  { value: '', label: t('discover.anyCity') },
  ...(catalog.data.value?.data.cities ?? []).map((city) => ({
    value: city.slug,
    label: ja.value ? city.nameFa : city.nameEn,
  })),
])
const categoryList = computed(() => catalog.data.value?.data.categories ?? [])

function toggleCategory(slug: string) {
  const index = form.categories.indexOf(slug)
  if (index >= 0) form.categories.splice(index, 1)
  else if (form.categories.length < 3) form.categories.push(slug)
}

async function submit() {
  if (!authenticated.value) {
    await navigateTo({ path: localePath('/login'), query: { redirect: localePath('/communities/new') } })
    return
  }
  error.value = ''
  if (form.name.trim().length < 2 || form.description.trim().length < 10) {
    error.value = t('createCommunity.error')
    return
  }
  if (form.categories.length === 0) {
    error.value = t('createCommunity.error')
    return
  }
  busy.value = true
  try {
    const created = await $fetch<{ data: { community: CommunityDetail } }>('/api/v1/communities', {
      method: 'POST',
      body: {
        name: form.name.trim(),
        description: form.description.trim(),
        ...(form.city ? { city: form.city } : { city: null }),
        categories: form.categories,
        joinPolicy: form.joinPolicy,
      },
    })
    const community = created.data.community
    const published = await $fetch<{ data: { community: CommunityDetail } }>(
      `/api/v1/communities/${community.id}/publish`,
      { method: 'POST', body: {} },
    )
    await navigateTo(localePath(`/communities/${published.data.community.slug}`))
  } catch (failure) {
    const code = (failure as { data?: { error?: { code?: string } } })?.data?.error?.code
    error.value = code === 'VALIDATION_FAILED' ? t('createCommunity.error') : t('community.errors.generic')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="page-container max-w-2xl py-10">
    <h1 class="text-3xl font-black tracking-tight text-ink">{{ t('createCommunity.title') }}</h1>
    <p class="mt-2 text-sm text-muted">{{ t('createCommunity.lead') }}</p>

    <p v-if="sessionPending" class="mt-6 text-sm text-muted">{{ t('common.loading') }}</p>
    <div v-else-if="!authenticated" class="mt-6 rounded-xl bg-raised p-6 ring-1 ring-subtle-line">
      <p class="text-sm text-muted">{{ t('createCommunity.loginRequired') }}</p>
      <UiAppButton class="mt-4" :to="localePath('/login')">{{ t('auth.loginCta') }}</UiAppButton>
    </div>

    <form
      v-else
      class="mt-6 flex flex-col gap-4 rounded-xl bg-raised p-5 ring-1 ring-subtle-line"
      @submit.prevent="submit"
    >
      <UiAppInput v-model="form.name" :label="t('createCommunity.name')" required :hint="t('createCommunity.lead')" />
      <div class="flex flex-col gap-1.5">
        <label for="community-description" class="text-sm font-medium text-ink">{{
          t('createCommunity.description')
        }}</label>
        <textarea
          id="community-description"
          v-model="form.description"
          rows="5"
          required
          class="rounded-md border border-strong bg-raised p-3 text-sm text-ink focus:border-brand focus:outline-none"
        />
      </div>
      <UiAppSelect v-model="form.city" :label="t('createCommunity.city')" :options="cityOptions" />
      <fieldset>
        <legend class="text-sm font-medium text-ink">{{ t('createCommunity.categories') }}</legend>
        <div class="mt-2 flex flex-wrap gap-2">
          <button
            v-for="category in categoryList"
            :key="category.slug"
            type="button"
            class="rounded-pill px-3 py-1.5 text-xs font-semibold ring-1 transition-colors"
            :class="
              form.categories.includes(category.slug)
                ? 'bg-brand-soft text-brand-strong ring-brand'
                : 'bg-raised text-muted ring-subtle-line hover:text-ink'
            "
            :aria-pressed="form.categories.includes(category.slug)"
            @click="toggleCategory(category.slug)"
          >
            {{ ja ? category.nameFa : category.nameEn }}
          </button>
        </div>
      </fieldset>
      <UiAppSelect
        v-model="form.joinPolicy"
        :label="t('createCommunity.joinPolicy')"
        :options="[
          { value: 'open', label: t('communities.joinPolicyOpen') },
          { value: 'approval', label: t('communities.joinPolicyApproval') },
        ]"
      />
      <p v-if="error" role="alert" class="rounded-md bg-danger/10 px-3 py-2 text-sm text-danger">{{ error }}</p>
      <UiAppButton type="submit" :loading="busy" :disabled="busy">
        {{ busy ? t('createCommunity.submitting') : t('createCommunity.submit') }}
      </UiAppButton>
    </form>
  </div>
</template>
