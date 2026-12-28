<template>
  <div class="login-page">
    <UIFirestormBackground />

    <div class="login-page__inner">
      <UIOrnateHeading
        class="login-page__heading"
        tag="h1"
        eyebrow="Season 2027"
        title="Limited Commander League"
        subtitle="Enter your player credentials to take your seat at the table."
      >
        <span class="login-page__lockup">
          <span class="login-page__title-line">Limited</span>
          <span class="login-page__title-line">Commander League</span>
        </span>
      </UIOrnateHeading>

      <div class="login-card">
        <form class="login-card__form" @submit.prevent="submit">
          <label class="login-card__field">
            <span class="login-card__label">Username</span>
            <input v-model="username" class="login-card__input" autocomplete="username" />
          </label>

          <label class="login-card__field">
            <span class="login-card__label">Password</span>
            <input v-model="password" type="password" class="login-card__input" autocomplete="current-password" />
          </label>

          <p v-if="errorMessage" class="login-card__error">{{ errorMessage }}</p>

          <button type="submit" class="login-card__submit" :disabled="submitting">
            {{ submitting ? 'Signing In...' : 'Sign In' }}
          </button>
        </form>
      </div>
    </div>

    <!-- A few cinders blow past in front of the cards. -->
    <UIFirestormForeground />
  </div>
</template>

<script setup lang="ts">
const username = ref('')
const password = ref('')
const errorMessage = ref('')
const submitting = ref(false)

const { ensureSession, login } = useAuth()

onMounted(async () => {
  const user = await ensureSession()
  if (user) {
    await navigateTo('/dashboard')
  }
})

async function submit() {
  errorMessage.value = ''
  submitting.value = true

  try {
    await login(username.value, password.value)
    await navigateTo('/dashboard')
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage ?? error?.statusMessage ?? 'Login failed'
  } finally {
    submitting.value = false
  }
}
</script>

<style lang="scss" scoped>
// Mirrors the /players header (OrnateHeading sigil) and the player-hero /
// podium plates: near-black #050404 ground, gold hairlines, metal top bar.
.login-page {
  position: relative;
  display: grid;
  place-items: center;
  min-height: 100vh;
  padding: $spacing-6;
  overflow: hidden;
  isolation: isolate;
  background:
    radial-gradient(60% 55% at 50% 0%, rgba($color-primary-dark, 0.16), transparent 70%),
    radial-gradient(70% 50% at 50% 100%, rgba($color-primary-dark, 0.2), transparent 70%),
    #050404;

  &__inner {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    width: min(100%, 30rem);
  }

  // Larger sigil than on list pages: it is the only ornament on this screen.
  // Nested under .login-page so it outranks OrnateHeading's own scoped rules.
  & &__heading {
    width: 100%;
    margin-bottom: $spacing-8;
    padding-top: 5.2rem;
    // Lets the title size itself against the heading's width (cqi below).
    container-type: inline-size;

    :deep(.ornate-heading__sigil) {
      width: min(460px, 110%);
      color: rgba($color-accent, 0.32);
    }

    :deep(.ornate-heading__title) {
      // The card is min(100%, 25rem) wide. "COMMANDER LEAGUE" in Jost 600 is
      // ~11.7em wide, so dividing by 12.2 keeps the lockup inside the card's frame.
      font-size: calc(min(25rem, 100cqi) / 12.2);
      line-height: 1.08;
      // The base text-shadow would paint over the clipped gradient fill.
      text-shadow: none;
      // Cast metal: a top-edge highlight, three stacked 1px dark steps for
      // depth (drop-shadows compound), then a soft cast shadow.
      filter:
        drop-shadow(0 -1px 0 rgba(255, 236, 190, 0.35))
        drop-shadow(0 1px 0 #6b4415)
        drop-shadow(0 1px 0 #4a2d0c)
        drop-shadow(0 1px 0 #2e1b06)
        drop-shadow(0 6px 8px rgba(0, 0, 0, 0.85));
    }
  }

  // Two rows at the same letter size, centred on each other.
  &__lockup {
    display: inline-grid;
    justify-items: center;
  }

  &__title-line {
    display: block;
    white-space: nowrap;
    // Polished gilt with a hard bevel break across the middle of the caps.
    background: linear-gradient(
      180deg,
      #fff3d1 0%,
      #f6d28a 24%,
      #e3a654 47%,
      #8f5218 52%,
      #c4843a 66%,
      #f0c27a 82%,
      #8a5520 100%
    );
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
    -webkit-text-stroke: 0.5px rgba(70, 38, 8, 0.55);
    // Drops the trailing letter-spacing so each word is optically centred.
    margin-right: -0.06em;
  }
}

.login-card {
  position: relative;
  width: min(100%, 25rem);
  padding: $spacing-8 $spacing-8 $spacing-6;
  // Borderless dark plate: only the gilt bar on top frames it.
  background: rgba(#050404, 0.9);
  box-shadow: 0 2.5rem 5rem -1rem rgba(0, 0, 0, 0.9);

  // Metal bar along the top, as on the podium cards.
  &::before {
    content: '';
    position: absolute;
    top: -2px;
    left: 0;
    right: 0;
    height: 3px;
    background: linear-gradient(90deg, $color-accent-dark, $color-accent 50%, $color-accent-dark);
  }

  // Centre diamond on the top bar, echoing the sigil's diamond.
  &::after {
    content: '';
    position: absolute;
    top: -6px;
    left: 50%;
    width: 10px;
    height: 10px;
    background: $color-accent;
    box-shadow: 0 0 0 3px #050404;
    transform: translateX(-50%) rotate(45deg);
  }

  &__form {
    display: flex;
    flex-direction: column;
    gap: $spacing-6;
  }

  &__field {
    display: flex;
    flex-direction: column;
    gap: $spacing-2;
  }

  &__label {
    @include ui-label(0.72rem);
    color: $color-text-muted;
  }

  &__input {
    padding: 13px 12px;
    border: 1px solid rgba($color-accent, 0.75);
    border-radius: 0;
    background: #020101;
    color: $color-text;
    font: inherit;
    transition: border-color $transition-fast, box-shadow $transition-fast;

    &:focus {
      outline: none;
      border-color: $color-accent-light;
      box-shadow: 0 0 0 1px rgba($color-accent, 0.35), 0 0 14px -2px rgba($color-accent, 0.4);
    }
  }

  &__error {
    color: $color-primary-light;
    font-size: $font-size-sm;
    text-align: center;
  }

  &__submit {
    margin-top: $spacing-2;
    padding: 14px $spacing-4;
    // Blood-red plate with gilt lettering (shared with every major action).
    @include button-major(0.86rem, 0.24em);

    &:disabled {
      opacity: 0.6;
      cursor: progress;
    }
  }
}
</style>
