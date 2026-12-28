<template>
  <footer class="app-footer">
    <div class="app-footer__inner">
      <span class="app-footer__mark">Season 2027</span>
      <nav class="app-footer__links" aria-label="Footer">
        <NuxtLink to="/rules" class="app-footer__link" active-class="app-footer__link--active">Rules</NuxtLink>
        <NuxtLink v-if="user" to="/tickets" class="app-footer__link" active-class="app-footer__link--active">Tickets</NuxtLink>
        <NuxtLink v-if="isAdmin" to="/prize-pool" class="app-footer__link" active-class="app-footer__link--active">Prize Pool</NuxtLink>
      </nav>
    </div>
  </footer>
</template>

<script setup lang="ts">
const { user, isAdmin } = useAuth()
</script>

<style lang="scss" scoped>
.app-footer {
  margin-top: auto;
  border-top: 1px solid rgba($color-accent, 0.14);
  background: #000;

  &__inner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: $spacing-4;
    max-width: 1445px;
    margin: 0 auto;
    padding: $spacing-3 $spacing-8;
  }

  &__mark {
    @include ui-label(0.62rem);
    color: rgba($color-text-muted, 0.6);
  }

  &__links {
    display: flex;
    gap: $spacing-4;
  }

  &__link {
    @include ui-label(0.66rem);
    color: $color-text-muted;
    text-decoration: none;
    transition: color $transition-fast;

    &:hover,
    &--active {
      color: $color-accent;
    }
  }
}

@media (max-width: $breakpoint-md) {
  .app-footer__inner {
    padding: $spacing-3 $spacing-4;
  }
}
</style>
