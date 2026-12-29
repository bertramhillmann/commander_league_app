<template>
  <!-- A deck another player let you look at once ("@deck: [Commander]" in the chat). -->
  <Teleport to="body">
    <Transition name="shared-deck">
      <!-- The backdrop does not close it: there is no second look. -->
      <div v-if="sharedDeck" class="shared-deck">
        <section ref="panel" class="shared-deck__panel" role="dialog" aria-modal="true" aria-labelledby="shared-deck-title" tabindex="-1">
          <span v-for="corner in ['tl', 'tr', 'bl', 'br']" :key="corner" :class="`shared-deck__corner shared-deck__corner--${corner}`" aria-hidden="true" />
          <button type="button" class="shared-deck__close" aria-label="Close deck" @click="close">×</button>

          <div class="shared-deck__scroll">
            <header class="shared-deck__head">
              <p class="shared-deck__eyebrow">{{ displayName(sharedDeck.owner) }}'s deck</p>
              <h2 id="shared-deck-title" class="shared-deck__title">{{ sharedDeck.label }}</h2>
              <p class="shared-deck__status">
                <template v-if="sharedDeck.commander !== sharedDeck.label">{{ sharedDeck.commander }} · </template>{{ total }} cards · gone once you close it
              </p>
            </header>

            <section v-for="group in sharedDeck.groups" :key="group.name" class="shared-deck__group">
              <h3 class="shared-deck__group-title">{{ group.name }} <span>{{ group.count }}</span></h3>
              <ul class="shared-deck__cards">
                <li v-for="card in group.cards" :key="card.name" class="shared-deck__card" :title="card.name">
                  <img v-if="card.image" :src="card.image" :alt="card.name" loading="lazy" draggable="false" />
                  <span v-else class="shared-deck__plate">{{ card.name }}</span>
                  <span v-if="card.quantity > 1" class="shared-deck__quantity">{{ card.quantity }}×</span>
                </li>
              </ul>
            </section>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { MAYBEBOARD_GROUP } from '~/utils/cardpool'

const { sharedDeck } = useSharedDeck()
const { displayName } = usePlayerNames()
const { question, askConfirm } = useConfirmDialog()
const { user } = useAuth()

const panel = ref<HTMLElement | null>(null)
const total = computed(() => sharedDeck.value?.groups
  .filter((group) => group.name !== MAYBEBOARD_GROUP)
  .reduce((sum, group) => sum + group.count, 0) ?? 0)

useScrollLock(() => Boolean(sharedDeck.value))
watch(user, () => { sharedDeck.value = null })

async function close() {
  if (await askConfirm({
    title: 'Close this deck?',
    message: 'You could look at it once: it cannot be opened again.',
    confirmLabel: 'Close deck',
    cancelLabel: 'Keep looking',
  })) sharedDeck.value = null
}

function onKey(event: KeyboardEvent) {
  // The question about closing it handles its own Escape.
  if (event.key !== 'Escape' || question.value) return
  event.preventDefault()
  void close()
}

watch(sharedDeck, async (deck) => {
  document.removeEventListener('keydown', onKey)
  if (!deck) return
  document.addEventListener('keydown', onKey)
  await nextTick()
  panel.value?.focus()
})
onBeforeUnmount(() => document.removeEventListener('keydown', onKey))
</script>

<style lang="scss" scoped>
.shared-deck {
  position: fixed;
  inset: 0;
  z-index: 1300;
  display: grid;
  place-items: center;
  padding: $spacing-6;
  background:
    radial-gradient(80% 60% at 50% 0%, rgba($color-primary-dark, 0.35), transparent 70%),
    rgba(3, 3, 3, 0.82);
}

.shared-deck__panel {
  position: relative;
  display: flex;
  flex-direction: column;
  width: min(100%, 980px);
  max-height: calc(100vh - #{$spacing-6 * 2});
  border: 1px solid rgba($color-accent, 0.28);
  background:
    radial-gradient(120% 50% at 50% 0%, rgba($color-accent, 0.07), transparent 60%),
    linear-gradient(180deg, #14110e, #0a0908 40%);
  box-shadow:
    0 2rem 5rem rgba(0, 0, 0, 0.7),
    inset 0 0 0 4px rgba(10, 9, 8, 0.9),
    inset 0 0 0 5px rgba($color-accent, 0.12);
  outline: none;
}

.shared-deck__scroll {
  min-height: 0;
  margin: 36px 14px 36px 0;
  overflow-y: auto;
  padding: 0 calc(#{$spacing-8} - 14px) 0 $spacing-8;
  scrollbar-width: thin;
  scrollbar-color: rgba($color-accent, 0.3) transparent;
}

.shared-deck__corner {
  position: absolute;
  z-index: 2;
  width: 22px;
  height: 22px;
  border: 0 solid rgba($color-accent, 0.65);
  pointer-events: none;

  &--tl { top: 8px; left: 8px; border-top-width: 1px; border-left-width: 1px; }
  &--tr { top: 8px; right: 8px; border-top-width: 1px; border-right-width: 1px; }
  &--bl { bottom: 8px; left: 8px; border-bottom-width: 1px; border-left-width: 1px; }
  &--br { right: 8px; bottom: 8px; border-right-width: 1px; border-bottom-width: 1px; }
}

.shared-deck__close {
  position: absolute;
  top: $spacing-3;
  right: $spacing-4;
  z-index: 3;
  width: 34px;
  height: 34px;
  border: 1px solid transparent;
  background: transparent;
  color: $color-text-muted;
  font-size: 1.5rem;
  line-height: 1;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    border-color: rgba($color-accent, 0.4);
    color: $color-accent;
  }
}

.shared-deck__head {
  margin-bottom: $spacing-6;
  text-align: center;
}

.shared-deck__eyebrow {
  color: $color-accent;
  @include ui-label;
  letter-spacing: 0.2em;
}

.shared-deck__title {
  color: $color-text;
  font-family: $font-family-ornament;
  font-size: $font-size-3xl;
  font-weight: $font-weight-normal;
}

.shared-deck__status {
  color: $color-text-muted;
  font-size: $font-size-sm;
}

.shared-deck__group {
  margin-bottom: $spacing-6;
}

.shared-deck__group-title {
  margin-bottom: $spacing-2;
  color: $color-accent;
  @include ui-label(0.78rem);

  span { color: $color-text-muted; }
}

.shared-deck__cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
  gap: $spacing-2;
  margin: 0;
  padding: 0;
  list-style: none;
}

.shared-deck__card {
  position: relative;
  aspect-ratio: 488 / 680;

  img {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: 7px;
  }
}

.shared-deck__plate {
  display: grid;
  place-items: center;
  height: 100%;
  padding: $spacing-2;
  border: 1px solid $border-color-strong;
  border-radius: 7px;
  color: $color-text;
  font-size: $font-size-sm;
  text-align: center;
}

.shared-deck__quantity {
  position: absolute;
  right: 6px;
  bottom: 6px;
  padding: 0 6px;
  background: rgba(3, 3, 3, 0.9);
  color: $color-accent-light;
  font-size: $font-size-sm;
  font-weight: $font-weight-bold;
}

.shared-deck-enter-active,
.shared-deck-leave-active {
  transition: opacity 0.2s ease;

  .shared-deck__panel { transition: transform 0.2s ease; }
}

.shared-deck-enter-from,
.shared-deck-leave-to {
  opacity: 0;

  .shared-deck__panel { transform: translateY(12px) scale(0.985); }
}

@media (prefers-reduced-motion: reduce) {
  .shared-deck-enter-active,
  .shared-deck-leave-active,
  .shared-deck__panel {
    transition: none;
  }
}

@media (max-width: $breakpoint-md) {
  .shared-deck { padding: 0; }

  .shared-deck__panel {
    height: 100dvh;
    max-height: none;
  }

  .shared-deck__scroll { padding-left: $spacing-4; }
  .shared-deck__cards { grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); }
}
</style>
