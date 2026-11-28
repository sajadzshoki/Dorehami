<script setup lang="ts">
import type { TaxonomyRow } from '~/types/admin'

const { t } = useI18n()
const props = defineProps<{ rows: TaxonomyRow[]; type: 'categories' | 'cities'; busy: boolean }>()
const emit = defineEmits<{ toggle: [TaxonomyRow, 'categories' | 'cities'] }>()
</script>

<template>
  <div class="overflow-x-auto rounded-xl bg-raised ring-1 ring-subtle-line/70">
    <table class="w-full min-w-[40rem] text-sm">
      <thead class="bg-sunken text-2xs uppercase tracking-wide text-subtle">
        <tr>
          <th class="p-3 text-start font-bold">{{ t('admin.settings.slug') }}</th>
          <th class="p-3 text-start font-bold">{{ t('admin.settings.nameFa') }}</th>
          <th class="p-3 text-start font-bold">{{ t('admin.settings.nameEn') }}</th>
          <th class="p-3 text-start font-bold">{{ t('admin.settings.usage') }}</th>
          <th class="p-3 text-end font-bold">{{ t('admin.settings.state') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in props.rows" :key="row.id" class="border-t border-subtle-line/60">
          <td class="p-3 font-mono text-xs text-ink" dir="ltr">{{ row.slug }}</td>
          <td class="p-3 text-ink">{{ row.nameFa }}</td>
          <td class="p-3 text-ink">{{ row.nameEn }}</td>
          <td class="p-3 tabular-nums text-muted">{{ row.usageCount }}</td>
          <td class="p-3 text-end">
            <UiAppButton
              size="sm"
              :variant="row.isActive ? 'secondary' : 'primary'"
              :disabled="props.busy"
              @click="emit('toggle', row, props.type)"
            >
              {{ row.isActive ? t('admin.settings.deactivate') : t('admin.settings.activate') }}
            </UiAppButton>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
