<template>
  <div class="app-shell">
    <UITopMenu v-if="showTopMenu" />
    <!-- Signed out on a public page (the rules): only the brand and "Sign in". -->
    <UIPublicBar v-else-if="showPublicBar" />
    <!-- While the league is being started: only the account and the starting display. -->
    <UIStarterBar v-else-if="showStarterBar" />
    <div class="app-shell__main">
      <NuxtPage />
    </div>
    <UIAppFooter v-if="showTopMenu || showStarterBar || showPublicBar" />
    <!-- Missives, trades, the card scanner, chats and the Play lobby. -->
    <LazyUISignedInLayer v-if="user" :players-widget="showTopMenu" :chat="!standalone" />
    <ClientOnly>
      <!-- Every "are you sure?" question (useConfirmDialog), in place of window.confirm. -->
      <UIConfirmDialog />
      <!-- Hold Space to go to your own cardpool. -->
      <UICardpoolShortcut />
      <!-- Alt over an unlocked player icon: how it was found. -->
      <UIUnlockLore />
      <!-- A tape, a phone call, and seven days (unlock YOU ARE DEAD, composables/useSamara). -->
      <UISamaraCurse v-if="user" />
      <!-- Deadpool unlocks himself (unlock THE FOURTH WALL, utils/deadpool). -->
      <UIDeadpoolTerminal v-if="user" />
      <!-- One hornet, then four, then more (unlock HORNET QUEEN, server/utils/hornet). -->
      <UIHornetSwarm v-if="user" />
      <!-- The Narrator's yellow line through the cardpool (unlock THE STANLEY PARABLE, composables/useStanley). -->
      <UIStanleyTrail v-if="user" />
      <!-- Blood, once Vlad was let in (unlock LET THE RIGHT ONE IN, composables/useVlad). -->
      <UIVladBlood v-if="user" />
      <!-- Letters of KOZILEK go missing (unlock THE GREAT DISTORTION, composables/useKozilek). -->
      <UIKozilekDistortion v-if="user" />
      <!-- His verses in the text fields, and then him (unlock WHY CAN'T YOU BE NORMAL?!, composables/useBabadook). -->
      <UIBabadook v-if="user" />
      <!-- The screen goes black once it was answered (unlock THE QUIET PLACE, composables/useQuiet). -->
      <UIQuietDark v-if="user" />
    </ClientOnly>

    <Transition name="app-boot">
      <div v-if="showBootOverlay" class="app-boot" aria-live="polite" aria-busy="true">
        <div class="app-boot__backdrop">
          <span class="app-boot__orb app-boot__orb--primary" />
          <span class="app-boot__orb app-boot__orb--secondary" />
          <span class="app-boot__orb app-boot__orb--accent" />
        </div>

        <div class="app-boot__panel">
          <p class="app-boot__eyebrow">Season 2027</p>
          <div class="app-boot__sigil" aria-hidden="true">
            <span class="app-boot__ring app-boot__ring--outer" />
            <span class="app-boot__ring app-boot__ring--inner" />
            <span class="app-boot__core" />
          </div>
          <p class="app-boot__label">loooooading...</p>
          <div class="app-boot__meter" aria-hidden="true">
            <span class="app-boot__meter-fill" />
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue'

const route = useRoute()
const { user } = useAuth()
const { init, loaded, error } = useLeagueState()
// Messages, trades and invitations show in the tab's title while the player is away.
useTabAlertTitle()
// The keys that open the browser's developer tools (unlock HACKERMAN).
useHackerman()
// Every page of the app, one after another (unlock SUB PAGE RAIDER).
useSubPageRaider()
// Back after Herobrine closed the tab (unlock THE MISSING PLAYER).
useHerobrineReturn()
// Five page changes in a second, and you noclip out of reality (unlock THE BACKROOMS).
useBackrooms()
// The day's first visit may bring a Sol Ring in place of your picture (unlock FIRST TURN SOL RING).
useSolRing()
// Now and then the Narrator tells the player where to go (unlock THE STANLEY PARABLE).
useStanley()
// Vlad, new in the league, wants an invitation (unlock LET THE RIGHT ONE IN).
useVlad()
// Now and then the app starts to lose letters (unlock THE GREAT DISTORTION).
useKozilek()
// Now and then the Babadook knocks (unlock WHY CAN'T YOU BE NORMAL?!).
useBabadook()
// Now and then another player seems to write, and must not be answered (unlock THE QUIET PLACE).
useQuiet()

// Pages with `definePageMeta({ standalone: true })` (the introduction) fill the screen on their own:
// no bars, footer or chat, signed in or not.
const standalone = computed(() => route.meta.standalone === true)

function usesLeagueShell(path: string) {
  return !standalone.value && !path.startsWith('/admin') && path !== '/login' && !path.startsWith('/play/table/')
}

const { locked: starterLocked } = useStarterStatus()
const showStarterBar = computed(() => !standalone.value && Boolean(user.value) && starterLocked.value && isOpenWhileStarting(route.path))
const showPublicBar = computed(() => !standalone.value && !user.value && route.meta.public === true)
const showTopMenu = computed(() => usesLeagueShell(route.path) && !showStarterBar.value && !showPublicBar.value)
// League data is computed in the browser, so protected pages start behind this
// overlay. It is part of the server render too, which avoids a flash of empty pages
// and keeps server and client markup identical during hydration.
const showBootOverlay = computed(() =>
  showTopMenu.value &&
  Boolean(user.value) &&
  !loaded.value &&
  !error.value,
)

// On the server this only loads the league settings (see useLeagueState().init).
if (import.meta.server && usesLeagueShell(route.path)) {
  await init()
}

if (import.meta.client) {
  onMounted(startChat)
  onMounted(startRealtimeNotifications)
  onMounted(startLiveLeagueData)
  onMounted(startPushNotifications)
  watch(
    () => route.path,
    (path) => {
      // Signed out on a public page: no league to compute.
      if (usesLeagueShell(path) && !showPublicBar.value) void init()
    },
    { immediate: true },
  )
}
</script>

<style lang="scss" scoped>
.app-shell {
  min-height: 100vh;
  // Column layout so the footer sits at the bottom on short pages.
  display: flex;
  flex-direction: column;

  // Plain block wrapper: pages centre themselves with margin: auto, which would
  // shrink them to their content as direct flex items.
  &__main {
    flex: 1 0 auto;
    min-width: 0;
    // Glows and sparks reach past the page's edge (EmberBar); on phones that
    // would widen the whole page. clip, unlike hidden, keeps sticky parts working.
    overflow-x: clip;
  }
}

.app-boot {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: grid;
  place-items: center;
  overflow: hidden;
  // Opaque instead of a full-screen backdrop blur: the overlay is up while the
  // league is computed, exactly when slow machines can least afford blur repaints.
  background:
    radial-gradient(90% 60% at 50% 0%, rgba($color-primary-dark, 0.45), transparent 60%),
    radial-gradient(circle at center, rgba(16, 13, 11, 0.6), rgba(5, 4, 4, 0.98)),
    rgb(6, 5, 4);

  &__backdrop {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }

  &__orb {
    position: absolute;
    border-radius: 50%;
    mix-blend-mode: screen;
    // Soft-edged gradients instead of filter: blur(90px) on animated layers.
    opacity: 0.3;

    &--primary {
      top: -10%;
      left: -8%;
      width: 28rem;
      height: 28rem;
      background: radial-gradient(circle, rgba($color-primary-light, 0.78), rgba($color-primary-dark, 0.12) 45%, transparent 70%);
      animation: boot-drift 13s ease-in-out infinite;
    }

    &--secondary {
      right: -10%;
      bottom: -12%;
      width: 24rem;
      height: 24rem;
      background: radial-gradient(circle, rgba($color-primary, 0.45), rgba($color-primary, 0.06) 45%, transparent 70%);
      animation: boot-drift-alt 16s ease-in-out infinite;
    }

    &--accent {
      top: 18%;
      right: 20%;
      width: 14rem;
      height: 14rem;
      background: radial-gradient(circle, rgba($color-accent, 0.48), rgba($color-accent, 0.04) 45%, transparent 70%);
      animation: boot-pulse 7s ease-in-out infinite;
    }
  }

  &__panel {
    position: relative;
    z-index: 1;
    width: min(calc(100vw - $spacing-8 * 2), 20rem);
    padding: $spacing-6 $spacing-6 $spacing-4;
    text-align: center;
  }

  &__eyebrow,
  &__label {
    @include ui-label;
    color: $color-text-muted;
  }

  &__eyebrow {
    color: $color-accent;
    margin-bottom: $spacing-4;
  }

  &__label {
    margin: 0 0 $spacing-2;
    letter-spacing: 0.18em;
  }

  &__sigil {
    position: relative;
    width: 7rem;
    height: 7rem;
    margin: 0 auto $spacing-4;
  }

  // Two counter-rotating squares form an eight-pointed rune; the core is a
  // smouldering diamond.
  &__ring--outer {
    position: absolute;
    inset: 50%;
    transform: translate(-50%, -50%);
    width: 72%;
    height: 72%;
    border: 1px solid rgba($color-accent, 0.6);
    box-shadow: 0 0 1.4rem rgba($color-primary, 0.25), inset 0 0 1rem rgba($color-primary, 0.2);
    animation: boot-spin 9s linear infinite;
  }

  &__ring--inner {
    position: absolute;
    inset: 50%;
    transform: translate(-50%, -50%) rotate(45deg);
    width: 72%;
    height: 72%;
    border: 1px solid rgba($color-primary-light, 0.55);
    animation: boot-spin-reverse 9s linear infinite;
  }

  &__core {
    position: absolute;
    inset: 50%;
    transform: translate(-50%, -50%) rotate(45deg);
    width: 18%;
    height: 18%;
    background: linear-gradient(135deg, $color-accent, $color-primary-light 55%, $color-primary-dark);
    box-shadow: 0 0 1.6rem rgba($color-primary-light, 0.55);
    animation: boot-pulse 2.2s ease-in-out infinite;
  }

  &__meter {
    position: relative;
    overflow: hidden;
    height: 2px;
    background: rgba($color-accent, 0.12);
  }

  &__meter-fill {
    position: absolute;
    inset: 0;
    width: 42%;
    background: linear-gradient(90deg, transparent, rgba($color-primary-light, 0.9), rgba($color-accent, 0.95), transparent);
    box-shadow: 0 0 1rem rgba($color-primary-light, 0.45);
    animation: boot-meter 1.8s ease-in-out infinite;
  }
}

.app-boot-enter-active,
.app-boot-leave-active {
  transition: opacity 220ms ease;
}

.app-boot-enter-from,
.app-boot-leave-to {
  opacity: 0;
}

@keyframes boot-spin {
  from { transform: translate(-50%, -50%) rotate(0deg); }
  to { transform: translate(-50%, -50%) rotate(360deg); }
}

@keyframes boot-spin-reverse {
  from { transform: translate(-50%, -50%) rotate(405deg); }
  to { transform: translate(-50%, -50%) rotate(45deg); }
}

@keyframes boot-pulse {
  0%, 100% { transform: translate(-50%, -50%) rotate(45deg) scale(0.9); opacity: 0.8; }
  50% { transform: translate(-50%, -50%) rotate(45deg) scale(1.1); opacity: 1; }
}

@keyframes boot-drift {
  0%, 100% { transform: translate3d(0, 0, 0); }
  50% { transform: translate3d(2.5rem, 2rem, 0); }
}

@keyframes boot-drift-alt {
  0%, 100% { transform: translate3d(0, 0, 0); }
  50% { transform: translate3d(-2rem, -2.5rem, 0); }
}

@keyframes boot-meter {
  0% { transform: translateX(-120%); }
  100% { transform: translateX(340%); }
}

@media (prefers-reduced-motion: reduce) {
  .app-boot__orb,
  .app-boot__ring--outer,
  .app-boot__ring--inner,
  .app-boot__core,
  .app-boot__meter-fill {
    animation: none;
  }
}

@media (max-width: $breakpoint-sm) {
  .app-boot {
    &__panel {
      width: min(calc(100vw - $spacing-6 * 2), 18rem);
      padding: $spacing-4;
    }

    &__sigil {
      width: 5.5rem;
      height: 5.5rem;
    }
  }
}
</style>
