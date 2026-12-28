<template>
  <!-- Signed-out visitors on a public page (the rules). The league's pages need an account, so no links to them. -->
  <nav class="public-bar" aria-label="Account">
    <span class="public-bar__brand">
      <span class="public-bar__mark">LCL</span>
      <span class="public-bar__season">
        <span>2027</span>
        <span class="public-bar__roman">MMXXVII</span>
      </span>
    </span>
    <NuxtLink to="/login" class="public-bar__link">Sign in</NuxtLink>
  </nav>
</template>

<style lang="scss" scoped>
// The starter bar's frame and brand (UIStarterBar).
.public-bar {
  position: sticky;
  top: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-4;
  min-height: 66px;
  padding: $spacing-2 $spacing-6;
  background: linear-gradient(180deg, rgba(14, 13, 12, 0.97), rgba(11, 10, 9, 0.97));
  border-bottom: 1px solid rgba($color-accent, 0.18);
  box-shadow: 0 10px 24px -12px rgba(0, 0, 0, 0.9);

  @media (max-width: 1024px) {
    padding: $spacing-2 $spacing-3;
  }

  &__brand {
    display: inline-flex;
    align-items: center;
    gap: $spacing-3;
    color: $color-text;
    white-space: nowrap;
  }

  &__mark {
    font-family: $font-family-display;
    font-size: 1.55rem;
    line-height: 1;
    letter-spacing: 0.04em;
  }

  &__season {
    display: inline-flex;
    flex-direction: column;
    gap: 2px;
    @include ui-label(0.62rem);
    line-height: 1;
    color: $color-accent;
    letter-spacing: 0.28em;
  }

  &__roman {
    font-size: 0.5rem;
    letter-spacing: 0.22em;
    color: rgba($color-accent, 0.6);
  }

  &__link {
    padding: 8px 12px;
    border: 1px solid rgba($color-accent, 0.35);
    @include ui-label(0.68rem);
    color: $color-accent-light;
    text-decoration: none;
    transition: border-color $transition-fast;

    &:hover,
    &:focus-visible {
      border-color: $color-accent;
    }
  }
}
</style>
