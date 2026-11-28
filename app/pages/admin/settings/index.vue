<script setup lang="ts">
// System settings and taxonomy. The settings registry is an explicit allow-list
// of non-secret booleans; secrets remain environment variables and are never
// editable here. Categories and cities are deactivated, never deleted, because
// events and communities reference them.
import type { AdminSettingRow, TaxonomyRow } from '~/types/admin'

const { t } = useI18n()
const requestFetch = useRequestFetch()
const toast = useAppToast()

definePageMeta({ layout: 'admin' })
useSeoMeta({ title: () => t('meta.admin.settings'), robots: 'noindex' })

const [settingsResult, taxonomyResult] = await Promise.all([
  useAsyncData('admin-settings', () =>
    requestFetch<{ data: { settings: AdminSettingRow[] } }>('/api/v1/admin/settings'),
  ),
  useAsyncData('admin-taxonomy', () =>
    requestFetch<{ data: { categories: TaxonomyRow[]; cities: TaxonomyRow[] } }>('/api/v1/admin/taxonomy'),
  ),
])
if (settingsResult.error.value || taxonomyResult.error.value) {
  throw createError({ statusCode: 404, statusMessage: 'Not found' })
}

const settings = computed(() => settingsResult.data.value?.data.settings ?? [])
const categories = computed(() => taxonomyResult.data.value?.data.categories ?? [])
const cities = computed(() => taxonomyResult.data.value?.data.cities ?? [])
const tab = ref('categories')
const settingKey = (key: string) => `admin.settings.keys.${key.replaceAll('.', '_')}`
const busy = ref(false)

const tabs = computed(() => [
  { id: 'categories', label: t('admin.settings.categories') },
  { id: 'cities', label: t('admin.settings.cities') },
])

async function toggleSetting(row: AdminSettingRow) {
  busy.value = true
  try {
    await $fetch('/api/v1/admin/settings', {
      method: 'PATCH',
      body: { key: row.key, value: !row.value },
    })
    await settingsResult.refresh()
    toast.show(t('admin.settings.saved'), { tone: 'success' })
  } catch {
    toast.show(t('admin.errors.generic'), { tone: 'danger' })
  } finally {
    busy.value = false
  }
}

const categoryForm = reactive({ slug: '', nameFa: '', nameEn: '' })
const cityForm = reactive({ slug: '', nameFa: '', nameEn: '', province: '' })
const formError = ref<string | null>(null)
const creating = ref(false)

async function createCategory() {
  creating.value = true
  formError.value = null
  try {
    await $fetch('/api/v1/admin/categories', { method: 'POST', body: { ...categoryForm } })
    Object.assign(categoryForm, { slug: '', nameFa: '', nameEn: '' })
    await taxonomyResult.refresh()
    toast.show(t('admin.settings.created'), { tone: 'success' })
  } catch (caught) {
    const code = (caught as { data?: { error?: { code?: string } } }).data?.error?.code
    formError.value = t(`admin.errors.${code ?? 'generic'}`)
  } finally {
    creating.value = false
  }
}

async function createCity() {
  creating.value = true
  formError.value = null
  try {
    await $fetch('/api/v1/admin/cities', {
      method: 'POST',
      body: { ...cityForm, province: cityForm.province.trim() || null },
    })
    Object.assign(cityForm, { slug: '', nameFa: '', nameEn: '', province: '' })
    await taxonomyResult.refresh()
    toast.show(t('admin.settings.created'), { tone: 'success' })
  } catch (caught) {
    const code = (caught as { data?: { error?: { code?: string } } }).data?.error?.code
    formError.value = t(`admin.errors.${code ?? 'generic'}`)
  } finally {
    creating.value = false
  }
}

async function toggleTaxonomy(row: TaxonomyRow, type: 'categories' | 'cities') {
  busy.value = true
  try {
    await $fetch(`/api/v1/admin/${type}/${row.id}`, {
      method: 'PATCH',
      body: { isActive: !row.isActive },
    })
    await taxonomyResult.refresh()
    toast.show(t('admin.settings.saved'), { tone: 'success' })
  } catch {
    toast.show(t('admin.errors.generic'), { tone: 'danger' })
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <header>
      <h1 class="text-3xl font-black tracking-tight text-ink">{{ t('admin.settings.title') }}</h1>
      <p class="mt-1 text-sm text-muted">{{ t('admin.settings.lead') }}</p>
    </header>

    <section aria-labelledby="settings-review" class="rounded-xl bg-raised p-5 ring-1 ring-subtle-line/70">
      <h2 id="settings-review" class="text-lg font-extrabold text-ink">{{ t('admin.settings.review') }}</h2>
      <p class="mt-1 text-sm text-muted">{{ t('admin.settings.reviewLead') }}</p>
      <ul class="mt-4 flex flex-col gap-3">
        <li
          v-for="row in settings"
          :key="row.key"
          class="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-subtle-line p-3"
        >
          <div class="min-w-0 flex-1">
            <p class="font-semibold text-ink">{{ t(settingKey(row.key)) }}</p>
            <p class="font-mono text-2xs text-subtle" dir="ltr">{{ row.key }}</p>
            <p v-if="row.updatedBy" class="mt-1 text-2xs text-subtle">
              {{ t('admin.settings.updatedBy', { name: row.updatedBy.displayName }) }}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            :aria-checked="Boolean(row.value)"
            :disabled="busy"
            class="relative h-7 w-12 rounded-pill transition-colors disabled:opacity-60"
            :class="row.value ? 'bg-success' : 'bg-strong'"
            @click="toggleSetting(row)"
          >
            <span class="sr-only">{{ t(settingKey(row.key)) }}</span>
            <span
              class="absolute top-1 size-5 rounded-full bg-raised transition-[inset-inline-start]"
              :class="row.value ? 'start-6' : 'start-1'"
            />
          </button>
        </li>
      </ul>
    </section>

    <section aria-labelledby="taxonomy-heading">
      <h2 id="taxonomy-heading" class="mb-3 text-lg font-extrabold text-ink">{{ t('admin.settings.taxonomy') }}</h2>
      <UiAppTabs v-model="tab" :items="tabs" :label="t('admin.settings.taxonomy')">
        <template #categories>
          <form
            class="mb-4 grid gap-3 rounded-xl bg-raised p-4 ring-1 ring-subtle-line/70 sm:grid-cols-4"
            @submit.prevent="createCategory"
          >
            <UiAppInput v-model="categoryForm.slug" :label="t('admin.settings.slug')" required />
            <UiAppInput v-model="categoryForm.nameFa" :label="t('admin.settings.nameFa')" required />
            <UiAppInput v-model="categoryForm.nameEn" :label="t('admin.settings.nameEn')" required />
            <div class="flex items-end">
              <UiAppButton type="submit" :loading="creating" block>{{ t('admin.settings.create') }}</UiAppButton>
            </div>
          </form>
          <TaxonomyTable :rows="categories" :type="'categories'" :busy="busy" @toggle="toggleTaxonomy" />
        </template>
        <template #cities>
          <form
            class="mb-4 grid gap-3 rounded-xl bg-raised p-4 ring-1 ring-subtle-line/70 sm:grid-cols-5"
            @submit.prevent="createCity"
          >
            <UiAppInput v-model="cityForm.slug" :label="t('admin.settings.slug')" required />
            <UiAppInput v-model="cityForm.nameFa" :label="t('admin.settings.nameFa')" required />
            <UiAppInput v-model="cityForm.nameEn" :label="t('admin.settings.nameEn')" required />
            <UiAppInput v-model="cityForm.province" :label="t('admin.settings.province')" />
            <div class="flex items-end">
              <UiAppButton type="submit" :loading="creating" block>{{ t('admin.settings.create') }}</UiAppButton>
            </div>
          </form>
          <TaxonomyTable :rows="cities" :type="'cities'" :busy="busy" @toggle="toggleTaxonomy" />
        </template>
      </UiAppTabs>
      <UiAppAlert v-if="formError" class="mt-3" tone="danger" :title="formError" />
    </section>
  </div>
</template>
