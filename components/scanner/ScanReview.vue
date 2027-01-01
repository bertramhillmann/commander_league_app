<template>
  <div class="scan-review" role="dialog" aria-modal="true" aria-labelledby="scan-review-title">
    <header class="scan-review__head">
      <p class="scan-review__eyebrow">{{ eyebrow }}</p>
      <h2 id="scan-review-title" class="scan-review__title">
        {{ cards.length ? `${cards.length} card${cards.length === 1 ? '' : 's'} scanned` : 'No cards scanned' }}
      </h2>
      <p class="scan-review__note">{{ summary }}</p>
    </header>

    <ul v-if="cards.length" class="scan-review__list">
      <li
        v-for="(card, index) in cards"
        :key="card.uid"
        class="scan-review__card"
        :class="{ 'scan-review__card--failed': card.status === 'failed', 'scan-review__card--banned': banned?.[card.uid] }"
      >
        <div class="scan-review__art">
          <img :src="card.imageUrl || card.thumbnail" :alt="card.name" draggable="false" />
          <span class="scan-review__index">{{ index + 1 }}</span>
          <span v-if="banned?.[card.uid]" class="scan-review__banned" aria-hidden="true">Banned</span>
        </div>

        <div class="scan-review__body">
          <strong class="scan-review__name">{{ card.name }}</strong>
          <span class="scan-review__set">{{ setLine(card) }}</span>
          <span v-if="debug && card.score !== undefined" class="scan-review__debug">
            picture {{ card.score.toFixed(2) }} vs {{ card.runnerUp?.toFixed(2) ?? '–' }}
          </span>
          <span class="scan-review__tags">
            <span v-if="excluded[card.uid]" class="scan-review__tag" :class="trade ? 'scan-review__tag--danger' : 'scan-review__tag--muted'">{{ excluded[card.uid] }}</span>
            <span v-if="card.status === 'ready' && !card.exact" class="scan-review__tag" title="The set could not be read from the card">Printing guessed</span>
            <span v-if="card.status === 'failed'" class="scan-review__tag scan-review__tag--danger">Printing not found</span>
          </span>
        </div>

        <div class="scan-review__actions">
          <button type="button" class="scan-review__action" @click="emit('rescan', card.uid)">
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 7.5h2.2l1.2-2h5.2l1.2 2H16v8H4z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" /><circle cx="10" cy="11.4" r="2.4" fill="none" stroke="currentColor" stroke-width="1.4" /></svg>
            Rescan
          </button>
          <button type="button" class="scan-review__action scan-review__action--printing" :disabled="card.status === 'resolving'" @click="emit('printing', card.uid)">
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 4h8v12H6z M8.5 7h3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" /></svg>
            Printing
          </button>
          <button type="button" class="scan-review__action scan-review__action--remove" :aria-label="`Remove ${card.name}`" @click="emit('remove', card.uid)">
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" /></svg>
            Remove
          </button>
        </div>
      </li>
    </ul>

    <footer class="scan-review__foot">
      <p v-if="error" class="scan-review__error" role="alert">{{ error }}</p>
      <div class="scan-review__buttons">
        <button type="button" class="scan-review__button" :disabled="saving" @click="discard">
          {{ discardArmed ? 'Tap again to discard' : cards.length ? 'Discard' : 'Close' }}
        </button>
        <button type="button" class="scan-review__button" :disabled="saving" @click="emit('more')">Scan more</button>
        <button
          type="button"
          class="scan-review__button scan-review__button--primary"
          :disabled="!canConfirm"
          @click="emit('confirm')"
        >
          {{ confirmLabel }}
        </button>
      </div>
    </footer>
  </div>
</template>

<script setup lang="ts">
import type { ScannedCard } from '~/utils/scanner/types'

const props = defineProps<{
  cards: ScannedCard[]
  /** By uid: why a card is left out, e.g. a basic land, which every cardpool holds already. */
  excluded: Record<string, string>
  /** By uid: cards from a banned set (with its code). Recognised, shown in grey, never added. */
  banned?: Record<string, string>
  /** The cards are handed to another player instead of added. */
  trade?: boolean
  eyebrow: string
  /** The deck being built, which the cards also go into. */
  deckLabel?: string
  /** Where the cards go instead of the cardpool, e.g. "the Looster": every card counts, basic lands too. */
  destination?: string
  saving?: boolean
  error?: string
  /** Shows the picture scores (localStorage scanner:debug = 1). */
  debug?: boolean
}>()

const METHOD_LABELS: Record<NonNullable<ScannedCard['method']>, string> = {
  collector: 'read from the card',
  image: 'matched by picture',
  only: 'only printing',
  owned: 'from your cardpool',
  set: 'from the set you chose',
  default: '',
  chosen: 'chosen',
}

const emit = defineEmits<{
  rescan: [uid: string]
  printing: [uid: string]
  remove: [uid: string]
  more: []
  discard: []
  confirm: []
}>()

const excludedCount = computed(() => props.cards.filter((card) => props.excluded[card.uid]).length)
const bannedCount = computed(() => props.cards.filter((card) => props.banned?.[card.uid]).length)
/** Left out for another reason than a banned set: basic lands. */
const landCount = computed(() => excludedCount.value - bannedCount.value)
const newCount = computed(() => props.cards.length - excludedCount.value)
const resolving = computed(() => props.cards.some((card) => card.status === 'resolving'))

const summary = computed(() => {
  if (!props.cards.length) return 'Scan more cards, or close the scanner.'
  if (props.trade) {
    return [
      newCount.value
        ? `${newCount.value} card${newCount.value === 1 ? '' : 's'} to hand over.`
        : 'None of these cards can be handed over.',
      excludedCount.value && newCount.value ? `${excludedCount.value} cannot and stay${excludedCount.value === 1 ? 's' : ''} out.` : '',
      'A card is wrong? Rescan just that one.',
    ].filter(Boolean).join(' ')
  }
  const parts = [
    newCount.value
      ? `${newCount.value} card${newCount.value === 1 ? '' : 's'} will be added to ${props.destination ?? 'your cardpool'}.`
      : bannedCount.value && !landCount.value ? 'Nothing can be added.' : 'Basic lands are in every cardpool already.',
  ]
  if (landCount.value && newCount.value) parts.push(`${landCount.value} basic land${landCount.value === 1 ? ' is' : 's are'} free already.`)
  if (bannedCount.value) {
    parts.push(`${bannedCount.value} card${bannedCount.value === 1 ? ' is' : 's are'} from a banned set: recognised, but illegal in the league, so ${bannedCount.value === 1 ? 'it is' : 'they are'} not added.`)
  }
  parts.push('A card is wrong? Rescan just that one.')
  return parts.join(' ')
})

const canConfirm = computed(() =>
  !props.saving && !resolving.value && props.cards.length > 0
  && (newCount.value > 0 || (Boolean(props.deckLabel) && bannedCount.value < props.cards.length)))

const confirmLabel = computed(() => {
  if (props.saving) return props.trade ? 'Handing over…' : 'Adding…'
  if (resolving.value) return 'Looking up cards…'
  if (props.trade) return newCount.value ? `Choose who gets ${newCount.value === 1 ? 'it' : `the ${newCount.value} cards`}` : 'Nothing to hand over'
  if (!newCount.value && bannedCount.value && !landCount.value) return 'Only banned cards scanned'
  if (props.deckLabel) return `Add to cardpool and ${props.deckLabel}`
  if (!newCount.value) return 'Only basic lands scanned'
  return `Add ${newCount.value} card${newCount.value === 1 ? '' : 's'} to ${props.destination ?? 'cardpool'}`
})

function setLine(card: ScannedCard) {
  if (card.status === 'resolving') return 'Finding the printing…'
  if (!card.printing) return 'Default printing'
  const number = card.printing.collectorNumber ? ` · #${card.printing.collectorNumber}` : ''
  const how = card.method ? METHOD_LABELS[card.method] : ''
  return `${card.setName ?? card.printing.set.toUpperCase()}${number}${how ? ` · ${how}` : ''}`
}

// Discarding a list of scanned cards takes a second tap.
const discardArmed = ref(false)
let disarmTimer: ReturnType<typeof setTimeout> | undefined
function discard() {
  if (!props.cards.length || discardArmed.value) {
    emit('discard')
    return
  }
  discardArmed.value = true
  clearTimeout(disarmTimer)
  disarmTimer = setTimeout(() => { discardArmed.value = false }, 3000)
}
onBeforeUnmount(() => clearTimeout(disarmTimer))
</script>

<style lang="scss" scoped>
.scan-review {
  position: absolute;
  inset: 0;
  z-index: 3;
  display: flex;
  flex-direction: column;
  background:
    radial-gradient(120% 50% at 50% 0%, rgba($color-accent, 0.08), transparent 60%),
    rgba(6, 5, 5, 0.97);
  color: $color-text;
}

.scan-review__head {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-2;
  padding: max($spacing-6, env(safe-area-inset-top)) $spacing-4 $spacing-3;
  text-align: center;
}

.scan-review__eyebrow {
  @include ui-label(0.68rem);
  letter-spacing: 0.3em;
  color: $color-accent;
}

.scan-review__title {
  font-size: $font-size-2xl;
}

.scan-review__note {
  max-width: 34rem;
  color: $color-text-muted;
  font-size: $font-size-sm;
}

.scan-review__list {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: $spacing-2;
  width: min(46rem, 100%);
  margin: 0 auto;
  padding: $spacing-2 $spacing-4;
  overflow-y: auto;
  list-style: none;
}

.scan-review__card {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr) auto;
  grid-template-areas: 'art body actions';
  align-items: center;
  gap: $spacing-3;
  padding: $spacing-2;
  border: 1px solid $border-color-strong;
  border-left: 3px solid rgba($color-accent, 0.7);
  background: rgba(3, 3, 3, 0.75);

  &--failed {
    border-left-color: $color-danger;
  }

  // On a phone the buttons get a row of their own, across the whole card and so under the picture.
  @media (max-width: 560px) {
    grid-template-columns: 56px minmax(0, 1fr);
    grid-template-areas:
      'art body'
      'actions actions';
    row-gap: $spacing-2;
  }
}

.scan-review__art {
  grid-area: art;
  position: relative;
  align-self: start;

  img {
    display: block;
    width: 100%;
    aspect-ratio: 63 / 88;
    object-fit: cover;
    border-radius: 4.5% / 3.2%;
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.9);
  }
}

// A card from a banned set: recognised, so it is shown, but in grey and stamped.
.scan-review__card--banned .scan-review__art img {
  filter: grayscale(1) brightness(0.7);
}

.scan-review__card--banned .scan-review__name {
  color: $color-text-muted;
}

.scan-review__banned {
  position: absolute;
  top: 50%;
  left: 50%;
  padding: 2px 6px;
  border: 2px solid $color-danger;
  background: rgba(0, 0, 0, 0.72);
  color: $color-danger;
  font-family: $font-family-ui;
  font-size: 0.72rem;
  font-weight: $font-weight-bold;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  transform: translate(-50%, -50%) rotate(-18deg);
  pointer-events: none;
}

.scan-review__index {
  position: absolute;
  top: -6px;
  left: -6px;
  display: grid;
  place-items: center;
  min-width: 20px;
  height: 20px;
  padding: 0 4px;
  border: 1px solid rgba($color-primary-light, 0.5);
  border-radius: $border-radius-full;
  background: linear-gradient(180deg, #7a0b0b, #4a0606);
  color: $color-accent;
  font-family: $font-family-ui;
  font-size: 0.66rem;
  font-weight: $font-weight-bold;
}

.scan-review__body {
  grid-area: body;
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.scan-review__name {
  overflow: hidden;
  font-family: $font-family-ui;
  font-weight: $font-weight-semibold;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.scan-review__set {
  color: $color-text-muted;
  font-size: $font-size-xs;
}

.scan-review__debug {
  color: $color-text-muted;
  font-family: monospace;
  font-size: 0.66rem;
}

.scan-review__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;

  &:empty {
    display: none;
  }
}

.scan-review__tag {
  padding: 1px 6px;
  border: 1px solid rgba($color-accent, 0.6);
  color: $color-accent;
  @include ui-label(0.56rem);

  &--muted {
    border-color: $border-color-strong;
    color: $color-text-muted;
  }

  &--danger {
    border-color: $color-danger;
    color: $color-danger;
  }
}

.scan-review__actions {
  grid-area: actions;
  display: flex;
  gap: 6px;
  min-width: 0;

  @media (max-width: 560px) {
    flex-wrap: wrap;
  }
}

// One tinted plate per action, each in its own colour: $tone fills and frames it, $ink letters it.
@mixin scan-review-action-tone($tone, $ink: $tone) {
  border-color: rgba($tone, 0.55);
  background: rgba($tone, 0.16);
  color: $ink;

  &:hover:not(:disabled),
  &:focus-visible {
    border-color: $ink;
    background: rgba($tone, 0.3);
  }
}

.scan-review__action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 7px 10px;
  border: 1px solid transparent;
  cursor: pointer;
  white-space: nowrap;
  @include ui-label(0.6rem);
  transition: border-color $transition-fast, background $transition-fast;
  @include scan-review-action-tone($color-accent);

  svg {
    flex: none;
    width: 15px;
    height: 15px;
  }

  &:focus-visible {
    outline: none;
  }

  &--printing {
    @include scan-review-action-tone($color-info);
  }

  &--remove {
    @include scan-review-action-tone($color-danger, $color-alert);
  }

  &:disabled {
    cursor: default;
    opacity: 0.5;
  }

  // Three equal plates across the card, tall enough for a thumb.
  @media (max-width: 560px) {
    flex: 1 1 0;
    min-height: 38px;
  }
}

.scan-review__foot {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-2;
  padding: $spacing-3 $spacing-4 max($spacing-4, env(safe-area-inset-bottom));
  border-top: 1px solid $border-color;
}

.scan-review__error {
  color: $color-danger;
  font-size: $font-size-sm;
}

.scan-review__buttons {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: $spacing-3;
}

.scan-review__button {
  padding: 9px 18px;
  border: 1px solid $border-color-strong;
  background: rgba(3, 3, 3, 0.7);
  color: $color-text;
  font-family: $font-family-ui;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
  cursor: pointer;
  transition: border-color $transition-fast, color $transition-fast, background $transition-fast;

  &:hover:not(:disabled),
  &:focus-visible {
    border-color: $color-accent;
    color: $color-accent;
    outline: none;
  }

  // The main action: the app's blood-red plate with gilt lettering.
  &--primary {
    @include button-major(0.72rem, 0.16em);
  }

  &:disabled {
    cursor: default;
    opacity: 0.55;
  }
}
</style>
