<template>
  <!-- While the league is being started: the only menu a player sees before their starting display is complete.
       On the starting display page it floats over the page, without a bar of its own. -->
  <nav class="starter-bar" data-top-bar :class="{ 'starter-bar--floating': floating }" aria-label="Account">
    <NuxtLink :to="STARTING_DISPLAY_PATH" class="starter-bar__brand" aria-label="Your starting display">
      <span class="starter-bar__mark">LCL</span>
      <span class="starter-bar__season">
        <span>2027</span>
        <span class="starter-bar__roman">MMXXVII</span>
      </span>
    </NuxtLink>

    <!-- Desktop: the links in a row. -->
    <div class="starter-bar__links">
      <NuxtLink v-for="link in links" :key="link.to" :to="link.to" class="starter-bar__link" :class="{ 'starter-bar__link--active': isActive(link.to) }">
        {{ link.label }}
      </NuxtLink>
      <button type="button" class="starter-bar__link starter-bar__link--button" @click="signOut">Sign out</button>
    </div>

    <!-- Phones and tablets: the hamburger and its drawer, as in the top menu. -->
    <button
      type="button"
      class="starter-bar__hamburger"
      :aria-expanded="menuOpen"
      aria-controls="starter-bar-drawer"
      aria-label="Toggle navigation"
      @click="menuOpen = !menuOpen"
    >
      <span class="starter-bar__hamburger-line" :class="{ 'starter-bar__hamburger-line--open-1': menuOpen }" />
      <span class="starter-bar__hamburger-line" :class="{ 'starter-bar__hamburger-line--open-2': menuOpen }" />
      <span class="starter-bar__hamburger-line" :class="{ 'starter-bar__hamburger-line--open-3': menuOpen }" />
    </button>

    <Transition name="starter-drawer">
      <div v-if="menuOpen" id="starter-bar-drawer" class="starter-bar__drawer">
        <NuxtLink
          v-for="link in links"
          :key="link.to"
          :to="link.to"
          class="starter-bar__drawer-link"
          :class="{ 'starter-bar__drawer-link--active': isActive(link.to) }"
        >
          {{ link.label }}
        </NuxtLink>
        <div class="starter-bar__drawer-divider" />
        <button type="button" class="starter-bar__drawer-link starter-bar__drawer-link--button" @click="signOut">Sign out</button>
      </div>
    </Transition>
    <Teleport to="body">
      <Transition name="starter-fade">
        <div v-if="menuOpen" class="starter-bar-backdrop" aria-hidden="true" @click="menuOpen = false" />
      </Transition>
    </Teleport>
  </nav>
</template>

<script setup lang="ts">
import { STARTING_DISPLAY_PATH } from '~/composables/useStarterStatus'

const route = useRoute()
const { isAdmin, logout } = useAuth()
const { status } = useStarterStatus()

/** No bar of its own on the starting display page: the links float over its art. */
const floating = computed(() => route.path.replace(/\/+$/, '') === STARTING_DISPLAY_PATH)

const links = computed(() => [
  { to: STARTING_DISPLAY_PATH, label: 'Starting display' },
  { to: '/account', label: 'Account' },
  ...(isAdmin.value ? [{ to: '/admin/settings', label: 'Admin' }] : []),
])

function isActive(path: string) {
  return route.path.replace(/\/+$/, '') === path
}

const menuOpen = ref(false)
watch(() => route.fullPath, () => { menuOpen.value = false })
useScrollLock(menuOpen)

// Wider than the mobile breakpoint the drawer is not shown: do not leave it open.
let desktopQuery: MediaQueryList | undefined
const closeOnDesktop = (event: MediaQueryListEvent) => { if (event.matches) menuOpen.value = false }
onMounted(() => {
  desktopQuery = window.matchMedia('(min-width: 1025px)')
  desktopQuery.addEventListener('change', closeOnDesktop)
})
onBeforeUnmount(() => desktopQuery?.removeEventListener('change', closeOnDesktop))

async function signOut() {
  menuOpen.value = false
  await logout()
  status.value = null
  await navigateTo('/login')
}
</script>

<style lang="scss" scoped>
// The top menu's frame and brand, without the league's pages. Same breakpoint for the hamburger (1024px).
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

  // Free-floating over the starting display page: no bar, no border, and out of the
  // flow so the page's ground runs up behind the links.
  &--floating {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    background: none;
    border-bottom: 0;
    box-shadow: none;

    .starter-bar__brand,
    .starter-bar__link {
      text-shadow: 0 1px 8px rgba(0, 0, 0, 0.9);
    }
  }

  @media (max-width: 1024px) {
    padding: $spacing-2 $spacing-3;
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

  @media (max-width: 1024px) {
    display: none;
  }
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

// ── Phones and tablets ───────────────────────────────────────────────────────

.starter-bar__hamburger {
  display: none;
  flex-direction: column;
  justify-content: center;
  gap: 5px;
  padding: 8px;
  background: transparent;
  border: 1px solid rgba($border-color-strong, 0.8);
  cursor: pointer;

  @media (max-width: 1024px) {
    display: flex;
  }

  .starter-bar--floating & {
    background: rgba(5, 4, 4, 0.55);
  }
}

.starter-bar__hamburger-line {
  display: block;
  width: 20px;
  height: 2px;
  background: $color-text-muted;
  transition: transform $transition-fast, opacity $transition-fast;

  &--open-1 { transform: translateY(7px) rotate(45deg); }
  &--open-2 { opacity: 0; }
  &--open-3 { transform: translateY(-7px) rotate(-45deg); }
}

.starter-bar__drawer {
  display: flex;
  flex-direction: column;
  width: 100%;
  margin-top: $spacing-2;
  padding: $spacing-2 0 $spacing-1;
  border-top: 1px solid rgba($color-accent, 0.18);

  // Floating: a panel of its own, the page has no bar behind it.
  .starter-bar--floating & {
    background: rgba(8, 7, 6, 0.96);
    box-shadow: 0 1.5rem 3rem -1rem rgba(0, 0, 0, 0.9);
  }

  @media (min-width: 1025px) {
    display: none;
  }
}

.starter-bar__drawer-link {
  appearance: none;
  display: flex;
  align-items: center;
  width: 100%;
  padding: 10px $spacing-3;
  border: 0;
  border-left: 2px solid transparent;
  background: transparent;
  color: $color-text-muted;
  text-align: left;
  text-decoration: none;
  @include ui-label($font-size-sm);
  cursor: pointer;
  transition: color $transition-fast, background $transition-fast, border-color $transition-fast;

  &:hover {
    color: $color-text;
    background: rgba($color-primary, 0.08);
  }

  &--active {
    color: $color-accent;
    border-left-color: $color-primary-light;
    background: rgba($color-primary, 0.14);
  }
}

.starter-bar__drawer-divider {
  height: 1px;
  margin: $spacing-1 0;
  background: linear-gradient(90deg, rgba($color-accent, 0.3), transparent);
}

// Behind the open drawer: dims the page, a tap closes the menu.
.starter-bar-backdrop {
  position: fixed;
  inset: 0;
  z-index: 39;
  background: rgba(0, 0, 0, 0.55);
}

.starter-fade-enter-active,
.starter-fade-leave-active {
  transition: opacity 180ms ease;
}

.starter-fade-enter-from,
.starter-fade-leave-to {
  opacity: 0;
}

.starter-drawer-enter-active,
.starter-drawer-leave-active {
  transition: opacity 180ms ease, transform 180ms ease;
}

.starter-drawer-enter-from,
.starter-drawer-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
</style>
