<template>
  <nav class="admin-nav" aria-label="Admin">
    <NuxtLink
      v-for="link in links"
      :key="link.to"
      :to="link.to"
      class="admin-nav__link"
      :class="{ 'admin-nav__link--active': route.path === link.to }"
      :aria-current="route.path === link.to ? 'page' : undefined"
    >
      {{ link.label }}
    </NuxtLink>
  </nav>
</template>

<script setup lang="ts">
import { isUnlockEditor } from '~/utils/unlocks'

const route = useRoute()
// "Admin Options" in the top menu opens League Settings; the others are a tab away.
const { user } = useAuth()
const links = computed(() => [
  { to: '/admin/settings', label: 'League Settings' },
  { to: '/admin/dates', label: 'Dates' },
  { to: '/admin/shop', label: 'Shop' },
  { to: '/admin/players', label: 'Players & Passwords' },
  { to: '/admin/log', label: 'Cardpool Log' },
  { to: '/admin/returns', label: 'Returns' },
  // Only the unlock editor sees this one.
  ...(isUnlockEditor(user.value) ? [{ to: '/admin/unlocks', label: 'Unlocks' }] : []),
])
</script>

<style lang="scss" scoped>
.admin-nav {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-1;
  border-bottom: 1px solid $border-color;
}

.admin-nav__link {
  padding: $spacing-2 $spacing-4;
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
  color: $color-text-muted;
  text-decoration: none;
  @include ui-label(0.72rem);
  transition: color $transition-fast, border-color $transition-fast;

  &:hover,
  &:focus-visible {
    color: $color-text;
    outline: none;
  }

  &--active {
    color: $color-accent;
    border-bottom-color: $color-accent;
  }
}
</style>
