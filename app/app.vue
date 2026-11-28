<script setup lang="ts">
// Root component. The brand identity and theme colour are wired here once, from
// configuration, so no page has to repeat them.
const { brand } = useBrand()
const colorMode = useColorMode()

useHead({
  titleTemplate: (title) => title || brand.nameEn,
  meta: [
    {
      name: 'theme-color',
      content: () => (colorMode.value === 'dark' ? brand.themeColorDark : brand.themeColorLight),
      key: 'theme-color',
    },
  ],
})
</script>

<template>
  <NuxtLoadingIndicator color="var(--accent)" :height="3" />
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>
