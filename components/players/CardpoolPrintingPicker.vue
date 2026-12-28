<template>
  <Teleport to="body">
    <div v-if="cardName" class="printing-picker" role="dialog" aria-modal="true" :aria-label="skin ? `Choose a skin for ${cardName}` : `Choose a printing of ${cardName}`" @keydown.esc="emit('close')">
      <div class="printing-picker__backdrop" @click="emit('close')" />
      <section class="printing-picker__panel">
        <header class="printing-picker__head">
          <div>
            <p class="printing-picker__eyebrow">{{ skin ? 'Choose a skin' : 'Switch card printing' }}</p>
            <h2 class="printing-picker__title">{{ cardName }}</h2>
          </div>
          <button ref="closeButton" type="button" class="printing-picker__close" aria-label="Close" @click="emit('close')">✕</button>
        </header>

        <!-- Skins: only a look, the cardpool keeps the printing it holds. -->
        <div v-if="skin" class="printing-picker__skin-note">
          <p>
            Only a look: this deck shows the card in the printing you pick. You see it in the deck,
            and every player sees it at the table. Your cardpool keeps its own printing.
          </p>
          <button v-if="hasSkin" type="button" class="printing-picker__retry" :disabled="saving" @click="emit('clear')">
            Remove skin
          </button>
        </div>

        <p v-if="loading && !waiting" class="printing-picker__note">Loading printings…</p>
        <p v-else-if="waiting" class="printing-picker__note" role="status">
          Fetching the printings of this card from Scryfall. They appear here as soon as they arrive…
        </p>
        <div v-else-if="printings.length === 0" class="printing-picker__note">
          <p>{{ loadError || 'No printings have arrived yet. The card catalog may be busy with its daily update.' }}</p>
          <button type="button" class="printing-picker__retry" @click="load(cardName!)">Try again</button>
        </div>
        <ul v-else class="printing-picker__grid">
          <li v-for="printing in printings" :key="printing.id">
            <button
              type="button"
              class="printing-picker__option"
              :class="{ 'printing-picker__option--current': isCurrent(printing) }"
              :disabled="saving"
              :aria-pressed="isCurrent(printing)"
              @click="emit('select', printing)"
            >
              <img
                v-if="getCardImageUrl(printing, 'normal')"
                :src="getCardImageUrl(printing, 'normal')!"
                :alt="`${printing.name}, ${printing.set_name}`"
                loading="lazy"
                class="printing-picker__img"
              />
              <span class="printing-picker__meta">
                <span class="printing-picker__set">{{ printing.set_name }}</span>
                <span class="printing-picker__code">
                  {{ printing.set.toUpperCase() }}<template v-if="printing.collector_number"> · #{{ printing.collector_number }}</template>
                </span>
              </span>
              <span v-if="isCurrent(printing)" class="printing-picker__badge">{{ skin && hasSkin ? 'Skin' : 'Current' }}</span>
            </button>
          </li>
        </ul>

        <p v-if="error" class="printing-picker__error" role="alert">{{ error }}</p>
      </section>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { fetchCardPrintingsByName, getCardImageUrl, type ScryfallCard } from '~/services/scryfallService'
import type { CardPrinting } from '~/utils/cardpool'

type PrintingCard = ScryfallCard & { collector_number?: string }

const props = defineProps<{
  /** The card to choose a printing for; null keeps the picker closed. */
  cardName: string | null
  current?: CardPrinting
  /** The printing shown right now (when no printing is stored, the catalog's default). */
  currentId?: string
  saving?: boolean
  error?: string
  /** Picking a deck card's skin instead of switching the owned printing. */
  skin?: boolean
  /** The card has a skin already: offers taking it off. */
  hasSkin?: boolean
}>()

const emit = defineEmits<{
  select: [card: PrintingCard]
  /** Skin mode: take the skin off. */
  clear: []
  close: []
}>()

useScrollLock(() => Boolean(props.cardName))

const printings = ref<PrintingCard[]>([])
const loading = ref(false)
// The catalog fetches printings it has not seen yet in the background; keep asking
// for a while instead of sending the player away with an empty list.
const waiting = ref(false)
const loadError = ref('')
const closeButton = ref<HTMLButtonElement | null>(null)
const RETRY_EVERY = 3000
const RETRY_FOR = 60_000
let attempt = 0

async function load(name: string) {
  const run = ++attempt
  printings.value = []
  loadError.value = ''
  loading.value = true
  waiting.value = false
  const until = Date.now() + RETRY_FOR
  try {
    while (run === attempt && props.cardName === name) {
      const result = await fetchCardPrintingsByName(name, { throwOnError: true }) as PrintingCard[]
      if (run !== attempt) return
      if (result.length || Date.now() >= until) {
        printings.value = result
        break
      }
      waiting.value = true
      await new Promise(resolve => setTimeout(resolve, RETRY_EVERY))
    }
  } catch {
    if (run === attempt) loadError.value = 'Could not load the printings. Check your connection and try again.'
  } finally {
    if (run === attempt) {
      loading.value = false
      waiting.value = false
    }
  }
}

watch(() => props.cardName, (name) => {
  if (!name) {
    attempt++
    printings.value = []
    return
  }
  nextTick(() => closeButton.value?.focus())
  void load(name)
}, { immediate: true })
onBeforeUnmount(() => attempt++)

function isCurrent(printing: PrintingCard) {
  const id = props.current?.id ?? props.currentId
  if (id) return printing.id.toLowerCase() === id.toLowerCase()
  if (!props.current) return false
  return printing.set === props.current.set
    && (!props.current.collectorNumber || printing.collector_number === props.current.collectorNumber)
}
</script>

<style lang="scss" scoped>
.printing-picker {
  position: fixed;
  inset: 0;
  z-index: 10001;
  display: grid;
  place-items: center;
  padding: $spacing-4;
}

.printing-picker__backdrop {
  position: absolute;
  inset: 0;
  background: rgba(3, 3, 3, 0.75);
}

.printing-picker__panel {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: $spacing-4;
  width: min(960px, 100%);
  max-height: min(86vh, 900px);
  padding: $spacing-6;
  border: 1px solid rgba($color-accent, 0.25);
  background: #0d0b09;
  box-shadow: 0 30px 60px -20px rgba(0, 0, 0, 0.95);
}

.printing-picker__head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: $spacing-4;
}

.printing-picker__eyebrow {
  @include ui-label(0.64rem);
  letter-spacing: 0.22em;
  color: $color-text-muted;
}

.printing-picker__title {
  font-size: $font-size-xl;
}

.printing-picker__close {
  width: 34px;
  height: 34px;
  border: 1px solid $border-color-strong;
  background: transparent;
  color: $color-text-muted;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    border-color: $color-accent;
    color: $color-accent;
  }
}

.printing-picker__skin-note {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-4;
  padding: 10px 14px;
  border-left: 2px solid rgba($color-accent, 0.6);
  background: rgba($color-accent, 0.06);
  font-size: $font-size-sm;
  color: $color-text-muted;

  .printing-picker__retry {
    flex-shrink: 0;
    margin-top: 0;
  }
}

.printing-picker__note,
.printing-picker__error {
  font-size: $font-size-sm;
  color: $color-text-muted;
}

.printing-picker__error {
  color: #e0605a;
}

.printing-picker__retry {
  margin-top: 8px;
  padding: 5px 12px;
  border: 1px solid rgba($color-accent, 0.4);
  background: transparent;
  color: $color-accent;
  font: inherit;
  font-size: $font-size-xs;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  cursor: pointer;

  &:hover { border-color: $color-accent; color: $color-accent-light; }
}

.printing-picker__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: $spacing-4;
  overflow-y: auto;
  padding: 4px;
  list-style: none;
}

.printing-picker__option {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: $color-text;
  text-align: left;
  cursor: pointer;

  &:hover .printing-picker__img,
  &:focus-visible .printing-picker__img {
    outline: 2px solid rgba($color-accent, 0.7);
    outline-offset: 2px;
  }

  &:focus-visible {
    outline: none;
  }

  &:disabled {
    cursor: wait;
    opacity: 0.6;
  }

  &--current .printing-picker__img {
    outline: 2px solid $color-accent;
    outline-offset: 2px;
  }
}

.printing-picker__img {
  width: 100%;
  aspect-ratio: 63 / 88;
  border-radius: 4.5% / 3.2%;
  object-fit: cover;
  background: $color-bg-elevated;
}

.printing-picker__meta {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.printing-picker__set {
  font-size: $font-size-sm;
  line-height: 1.3;
}

.printing-picker__code {
  font-size: $font-size-xs;
  color: $color-text-muted;
  letter-spacing: 0.06em;
}

.printing-picker__badge {
  position: absolute;
  top: 6px;
  left: 6px;
  padding: 1px 7px;
  background: rgba(3, 3, 3, 0.85);
  color: $color-accent;
  @include ui-label(0.6rem);
}
</style>
