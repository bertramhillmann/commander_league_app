<template>
  <!-- While the league is being started: the only menu a player sees before their starting display is complete. -->
  <nav class="starter-bar" aria-label="Account">
    <NuxtLink :to="STARTING_DISPLAY_PATH" class="starter-bar__brand" aria-label="Your starting display">
      <span class="starter-bar__mark">LCL</span>
      <span class="starter-bar__season">
        <span>2027</span>
        <span class="starter-bar__roman">MMXXVII</span>
      </span>
    </NuxtLink>

    <div class="starter-bar__links">
      <NuxtLink :to="STARTING_DISPLAY_PATH" class="starter-bar__link" active-class="starter-bar__link--active">Starting display</NuxtLink>
      <NuxtLink to="/account" class="starter-bar__link" active-class="starter-bar__link--active">Account</NuxtLink>
      <NuxtLink v-if="isAdmin" to="/admin/settings" class="starter-bar__link">Admin</NuxtLink>
      <button type="button" class="starter-bar__link starter-bar__link--button" @click="signOut">Sign out</button>
    </div>
  </nav>
</template>

<script setup lang="ts">
import { STARTING_DISPLAY_PATH } from '~/composables/useStarterStatus'

const { isAdmin, logout } = useAuth()
const { status } = useStarterStatus()

async function signOut() {
  await logout()
  status.value = null
  await navigateTo('/login')
}
</script>

<style lang="scss" scoped>
// The top menu's frame and brand, without the league's pages.
.starter-bar {
  position: sticky;
  top: 0;
  z-index: 40;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-4;
  min-height: 66px;
  padding: $spacing-2 $spacing-6;
  background: linear-gradient(180deg, rgba(14, 13, 12, 0.97), rgba(11, 10, 9, 0.97));
  border-bottom: 1px solid rgba($color-accent, 0.18);
  box-shadow: 0 10px 24px -12px rgba(0, 0, 0, 0.9);

  @media (max-width: $breakpoint-sm) {
    padding: $spacing-2 $spacing-4;
  }
}

.starter-bar__brand {
  display: inline-flex;
  align-items: center;
  gap: $spacing-3;
  color: $color-text;
  text-decoration: none;
  white-space: nowrap;
}

.starter-bar__mark {
  font-family: $font-family-display;
  font-size: 1.55rem;
  line-height: 1;
  letter-spacing: 0.04em;
}

.starter-bar__season {
  display: inline-flex;
  flex-direction: column;
  gap: 2px;
  @include ui-label(0.62rem);
  line-height: 1;
  color: $color-accent;
  letter-spacing: 0.28em;
}

.starter-bar__roman {
  font-size: 0.5rem;
  letter-spacing: 0.22em;
  color: rgba($color-accent, 0.6);
}

.starter-bar__links {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-1;
}

.starter-bar__link {
  padding: 8px 12px;
  border: 1px solid transparent;
  background: transparent;
  @include ui-label(0.68rem);
  color: $color-text-muted;
  text-decoration: none;
  cursor: pointer;
  transition: color $transition-fast, border-color $transition-fast;

  &:hover,
  &:focus-visible,
  &--active {
    color: $color-accent-light;
    border-color: rgba($color-accent, 0.35);
  }

  &--button {
    font: inherit;
    @include ui-label(0.68rem);
  }
}
</style>
