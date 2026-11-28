<script setup lang="ts">
// Framework placeholder route (not a product screen): it exists only to prove
// SSR, routing and the production build work. Discovery/home is Phase 4+ scope.
// Health and readiness are documented at /api/health and /api/ready.
const { public: publicConfig } = useRuntimeConfig()
</script>

<template>
  <main>
    <h1>Dorehami — technical foundation</h1>
    <p>Phase 1 scaffold. No product features are implemented in this build.</p>
    <p>
      Environment: <code>{{ publicConfig.appEnvironment }}</code>
    </p>
  </main>
</template>
