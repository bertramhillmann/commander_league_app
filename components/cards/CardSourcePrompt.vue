<template>
  <!-- Where the cards being added came from. One for the whole app, above the scanner too. -->
  <Teleport to="body">
    <Transition name="source-prompt">
    <div
      v-if="question"
      class="source-prompt"
      role="dialog"
      aria-modal="true"
      aria-labelledby="source-prompt-title"
      @mousedown.self="cancel"
      @keydown.esc="cancel"
    >
      <form class="source-prompt__panel" @submit.prevent="confirm">
        <span class="source-prompt__corner source-prompt__corner--tl" aria-hidden="true" />
        <span class="source-prompt__corner source-prompt__corner--tr" aria-hidden="true" />
        <span class="source-prompt__corner source-prompt__corner--bl" aria-hidden="true" />
        <span class="source-prompt__corner source-prompt__corner--br" aria-hidden="true" />

        <button type="button" class="source-prompt__close" aria-label="Cancel" @click="cancel">×</button>

        <header class="source-prompt__head">
          <p class="source-prompt__eyebrow">{{ question.context || 'Cardpool' }}</p>
          <h2 id="source-prompt-title" class="source-prompt__title">
            Where {{ question.count === 1 ? 'does this card' : `do ${question.count ? `these ${question.count} cards` : 'these cards'}` }} come from?
          </h2>
        </header>

        <p v-if="loading" class="source-prompt__note">Loading your Loosters…</p>
        <p v-else-if="loadError" class="source-prompt__error" role="alert">{{ loadError }}</p>

        <div class="source-prompt__options" role="radiogroup" aria-labelledby="source-prompt-title">
          <label
            v-for="option in visibleOptions"
            :key="option.kind"
            class="source-option"
            :class="{ 'source-option--active': kind === option.kind, 'source-option--disabled': option.disabled }"
          >
            <input
              v-model="kind"
              type="radio"
              name="card-source"
              class="source-option__radio"
              :value="option.kind"
              :disabled="option.disabled"
            />
            <span class="source-option__mark" aria-hidden="true">{{ option.mark }}</span>
            <span class="source-option__body">
              <span class="source-option__title">{{ option.title }}</span>
              <span class="source-option__text">{{ option.text }}</span>
            </span>
          </label>
        </div>

        <!-- Looster: which one. -->
        <label v-if="kind === 'looster' && options?.loosters.length" class="source-prompt__field">
          <span>Looster</span>
          <select v-model="purchaseId" class="source-prompt__input">
            <option v-for="looster in options.loosters" :key="looster.id" :value="looster.id" :disabled="!loosterAllowed(looster)">
              {{ looster.setName || looster.set.toUpperCase() || 'Looster' }}{{ looster.date ? ` · ${looster.date}` : '' }} · {{ looster.cards }} card{{ looster.cards === 1 ? '' : 's' }} so far{{ loosterBlockedLabel(looster) }}
            </option>
          </select>
        </label>

        <!-- Event-Set: which league draft or sealed event. Every addition is one of its boosters. -->
        <label v-if="kind === 'draft' && events.length" class="source-prompt__field">
          <span>League event</span>
          <select v-model="eventId" class="source-prompt__input">
            <option v-for="event in events" :key="event.id" :value="event.id" :disabled="!eventOpen(event)">
              {{ eventSetEventLabel(event) }} · {{ eventBoosterText(event) }}
            </option>
          </select>
        </label>

        <!-- Event-Set of an event without a set, before scanning: the set, if the player knows it, makes
             the cards quicker to recognise. With only Standard sets allowed it is always asked, and required. -->
        <label v-if="kind === 'draft' && askDraftSet" class="source-prompt__field">
          <span>{{ restricted ? 'Set of the event (only sets that were once Standard legal)' : 'Set of the event (optional: its cards are recognised faster)' }}</span>
          <input
            v-model="draftSet"
            class="source-prompt__input"
            type="text"
            maxlength="6"
            autocapitalize="characters"
            autocomplete="off"
            spellcheck="false"
            placeholder="Set code, e.g. FDN"
            :list="restricted ? 'source-prompt-standard-sets' : undefined"
            :required="restricted"
          />
          <datalist v-if="restricted" id="source-prompt-standard-sets">
            <option v-for="set in openStandardSets" :key="set.code" :value="set.code.toUpperCase()">{{ set.name }}</option>
          </datalist>
        </label>
        <p v-if="kind === 'draft' && draftSetLock" class="source-prompt__error" role="alert">
          {{ draftLockMessage(draftSetLock) }}
        </p>
        <p v-if="kind === 'draft' && restricted && draftSetCode && !isStandardSet(draftSetCode)" class="source-prompt__error" role="alert">
          {{ draftSetCode.toUpperCase() }} was never Standard legal: Event-Sets have to be from a core set or Standard expansion.
        </p>
        <p v-if="kind === 'draft'" class="source-prompt__note source-prompt__note--warn">
          Event-Set cards stay pending until an admin confirms them, and the admins are notified. Until then they cannot go into a deck.
        </p>

        <!-- Starting set without a chosen display: the last cards close it by hand.
             With a display, its last booster closes it. -->
        <label v-if="kind === 'initial' && !initialDisplay" class="source-prompt__check">
          <input v-model="finalize" type="checkbox" />
          <span>
            These are the last cards of my booster display: finalize my starting set.
            <small>No more cards can be added as your starting set afterwards.</small>
          </span>
        </label>

        <p v-if="kind === 'irregular'" class="source-prompt__note source-prompt__note--warn">
          Irregular cards are flagged until an admin confirms them, and the admins are notified. Until then they cannot go into a deck.
        </p>

        <div class="source-prompt__actions">
          <button type="button" class="source-prompt__button source-prompt__button--quiet" @click="cancel">Cancel</button>
          <button type="submit" class="source-prompt__button source-prompt__button--primary" :disabled="!canConfirm">
            {{ question.confirmLabel ?? 'Add cards' }}
          </button>
        </div>
      </form>
    </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import type { CardSource } from '~/utils/cardpool'
import type { CardSourceOptions } from '~/utils/cardSourceOptions'
import { isStandardSet, STANDARD_SETS } from '~/utils/standardSets'
import { draftLockMessage, eventSetEventLabel, findDraftLockedSet } from '~/utils/leagueEvents'
import type { EventSetOption } from '~/utils/cardSourceOptions'

const { question } = useCardSourcePrompt()
useScrollLock(() => Boolean(question.value))
const { user } = useAuth()

const options = ref<CardSourceOptions | null>(null)
const loading = ref(false)
const loadError = ref('')
const kind = ref<CardSource | null>(null)
const purchaseId = ref('')
const finalize = ref(false)
const draftSet = ref('')
const eventId = ref('')

watch(question, async (current) => {
  if (!current) return
  kind.value = null
  finalize.value = false
  draftSet.value = ''
  loadError.value = ''
  if (!user.value) return
  loading.value = true
  try {
    options.value = await $fetch<CardSourceOptions>(`/api/players/${encodeURIComponent(user.value)}/card-sources`)
    purchaseId.value = options.value.loosters.find(loosterAllowed)?.id ?? ''
    // The latest event with boosters left.
    eventId.value = (options.value.events ?? []).find(eventOpen)?.id ?? ''
  } catch (error: any) {
    loadError.value = error?.data?.statusMessage ?? 'Could not load your Loosters.'
  } finally {
    loading.value = false
  }
}, { immediate: true })

/** League drafts and sealed events that have begun: the ones an Event-Set can be for. */
const events = computed(() => options.value?.events ?? [])
const chosenEvent = computed(() => events.value.find((event) => event.id === eventId.value) ?? null)

function eventOpen(event: EventSetOption) {
  return event.boostersAdded < event.boosters
}

/** "booster 3 of 6": the one this addition will be; "all 6 boosters added" once the Event-Set is full. */
function eventBoosterText(event: EventSetOption) {
  return eventOpen(event)
    ? `booster ${event.boostersAdded + 1} of ${event.boosters}`
    : `all ${event.boosters} boosters added`
}

/** The shop setting: Loosters, Event-Sets and starting sets only from sets that were once Standard legal. */
const restricted = computed(() => options.value?.standardSetsOnly === true)
/** The set is asked only for an event that names none: an event's set is the league's choice. */
const askDraftSet = computed(() => Boolean(chosenEvent.value) && !chosenEvent.value!.set && (Boolean(question.value?.askSet) || restricted.value))
const draftSetCode = computed(() => (askDraftSet.value ? draftSet.value.trim().toLowerCase() : ''))

/** Sets whose league draft is still to come: no cards of them count yet. */
const lockedSets = computed(() => options.value?.draftLockedSets ?? [])
const draftSetLock = computed(() => findDraftLockedSet(lockedSets.value, draftSetCode.value))
const openStandardSets = computed(() => STANDARD_SETS.filter((set) => !findDraftLockedSet(lockedSets.value, set.code)))

function loosterAllowed(looster: { set: string }) {
  return (!restricted.value || isStandardSet(looster.set)) && !findDraftLockedSet(lockedSets.value, looster.set)
}

function loosterBlockedLabel(looster: { set: string }) {
  if (findDraftLockedSet(lockedSets.value, looster.set)) return ' · its set waits for the league draft'
  return loosterAllowed(looster) ? '' : ' · not a Standard set'
}

const visibleOptions = computed(() => {
  const loosters = options.value?.loosters.filter(loosterAllowed).length ?? 0
  const initial = options.value?.initialSet
  return [
    {
      kind: 'looster' as const,
      mark: '✦',
      title: 'Looster',
      text: loosters
        ? 'Opened from a Looster you bought in the shop.'
        : options.value?.loosters.length
          ? (restricted.value ? 'None of your Loosters is from an open set that was once Standard legal.' : 'None of your Loosters is from a set whose league draft has been played.')
          : 'You have no Looster yet: buy one in the shop first.',
      disabled: !loosters,
    },
    {
      kind: 'draft' as const,
      mark: '⇶',
      title: 'Event-Set',
      text: !events.value.length
        ? 'No league draft or sealed event has taken place yet.'
        : events.value.some(eventOpen)
          ? `Boosters from a league draft or sealed event: ${events.value[0]!.boosters} per event. An admin confirms them.`
          : `You added all ${events.value[0]!.boosters} boosters of every league event already.`,
      disabled: !events.value.some(eventOpen),
    },
    // Only while the starting set is not finalized: after the display's last booster it is gone.
    ...(initial?.open
      ? [{
          kind: 'initial' as const,
          mark: '◈',
          title: initialDisplay.value
            ? `Initial set · booster ${Math.min(initialDisplay.value.boostersAdded + 1, initialDisplay.value.boosters)} of ${initialDisplay.value.boosters}`
            : 'Initial set',
          text: initial.needsDisplay
            ? 'Choose your starting display first (Starting display, on the dashboard).'
            : initialDisplay.value
              ? `The next booster of your ${initial.setName || initial.set.toUpperCase()} display: ${boostersLeftText(initialDisplay.value)}.`
              : initial.setName ? `Your starting booster display (${initial.setName}).` : 'The booster display you start the league with.',
          disabled: Boolean(initial.needsDisplay),
        }]
      : []),
    {
      kind: 'irregular' as const,
      mark: '!',
      title: 'Irregular',
      text: 'From anywhere else. An admin has to confirm the cards.',
      disabled: false,
    },
  ]
})

const initialDisplay = computed(() => options.value?.initialSet.display ?? null)

/** "36 boosters left": counted down with every booster added. */
function boostersLeftText(display: { boosters: number, boostersAdded: number }) {
  const left = Math.max(0, display.boosters - display.boostersAdded)
  return `${left} booster${left === 1 ? '' : 's'} left${left === 1 ? ', this is the last one' : ''}`
}

const canConfirm = computed(() => {
  if (!kind.value || loading.value) return false
  if (kind.value === 'draft') {
    if (!chosenEvent.value || !eventOpen(chosenEvent.value)) return false
    if (draftSetLock.value) return false
    if (askDraftSet.value && restricted.value) return isStandardSet(draftSetCode.value)
    return true
  }
  return kind.value !== 'looster' || Boolean(purchaseId.value)
})

/** The set the cards come from, when the source tells it: the Looster's, the starting set's, the event's or the one typed for it. */
function chosenSet(): { set: string, setName?: string } | null {
  if (kind.value === 'looster') {
    const looster = options.value?.loosters.find((entry) => entry.id === purchaseId.value)
    return looster?.set ? { set: looster.set, ...(looster.setName ? { setName: looster.setName } : {}) } : null
  }
  if (kind.value === 'initial') {
    const initial = options.value?.initialSet
    return initial?.set ? { set: initial.set, ...(initial.setName ? { setName: initial.setName } : {}) } : null
  }
  if (kind.value === 'draft') {
    const event = chosenEvent.value
    if (event?.set) return { set: event.set, ...(event.setName ? { setName: event.setName } : {}) }
    const code = draftSetCode.value
    return askDraftSet.value && /^[a-z0-9]{2,6}$/.test(code) ? { set: code } : null
  }
  return null
}

function confirm() {
  if (!question.value || !kind.value || !canConfirm.value) return
  question.value.resolve({
    kind: kind.value,
    ...(kind.value === 'looster' ? { purchaseId: purchaseId.value } : {}),
    ...(kind.value === 'draft' ? { eventId: eventId.value } : {}),
    ...(kind.value === 'initial' && finalize.value && !initialDisplay.value ? { finalize: true } : {}),
    ...(chosenSet() ?? {}),
  })
}

function cancel() {
  question.value?.resolve(null)
}
</script>

<style lang="scss" scoped>
// Framed like the trade dialog; the choices are red plates like the "Play a game" button.

$flame-hot: #f48034;

// Above the card scanner (10001) and the cardpool dialogs.
.source-prompt {
  position: fixed;
  inset: 0;
  z-index: 10050;
  display: grid;
  place-items: center;
  padding: $spacing-4;
  overflow-y: auto;
  background:
    radial-gradient(80% 60% at 50% 0%, rgba($color-primary-dark, 0.35), transparent 70%),
    rgba(3, 3, 3, 0.82);
}

.source-prompt__panel {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: $spacing-3;
  width: min(540px, 100%);
  padding: 36px $spacing-8;
  border: 1px solid rgba($color-accent, 0.28);
  background:
    radial-gradient(120% 50% at 50% 0%, rgba($color-accent, 0.07), transparent 60%),
    linear-gradient(180deg, #14110e, #0a0908 40%);
  box-shadow:
    0 2rem 5rem rgba(0, 0, 0, 0.7),
    inset 0 0 0 4px rgba(10, 9, 8, 0.9),
    inset 0 0 0 5px rgba($color-accent, 0.12);
  color: $color-text;

  @media (max-width: 480px) {
    padding: 32px $spacing-4;
  }
}

.source-prompt__corner {
  position: absolute;
  width: 22px;
  height: 22px;
  border-color: rgba($color-accent, 0.65);
  border-style: solid;
  border-width: 0;
  pointer-events: none;

  &--tl { top: 8px; left: 8px; border-top-width: 1px; border-left-width: 1px; }
  &--tr { top: 8px; right: 8px; border-top-width: 1px; border-right-width: 1px; }
  &--bl { bottom: 8px; left: 8px; border-bottom-width: 1px; border-left-width: 1px; }
  &--br { bottom: 8px; right: 8px; border-bottom-width: 1px; border-right-width: 1px; }
}

.source-prompt__close {
  position: absolute;
  top: $spacing-3;
  right: $spacing-4;
  width: 34px;
  height: 34px;
  border: 1px solid transparent;
  background: transparent;
  color: $color-text-muted;
  font-size: 1.5rem;
  line-height: 1;
  cursor: pointer;
  transition: color $transition-fast, border-color $transition-fast;

  &:hover,
  &:focus-visible {
    color: $color-accent;
    border-color: rgba($color-accent, 0.4);
  }
}

.source-prompt__head {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-1;
  margin-bottom: $spacing-2;
  text-align: center;
}

.source-prompt__eyebrow {
  @include ui-label;
  letter-spacing: 0.2em;
  color: $color-accent;
}

.source-prompt__title {
  font-family: $font-family-ornament;
  font-size: $font-size-2xl;
  font-weight: $font-weight-normal;
  color: $color-text;
  letter-spacing: 0.03em;
  text-transform: none;
}

.source-prompt__note {
  color: $color-text-muted;
  font-size: $font-size-sm;

  &--warn {
    padding: $spacing-2 $spacing-3;
    border-left: 3px solid $color-warning;
    background: rgba($color-warning, 0.08);
    color: $color-text;
  }
}

.source-prompt__error {
  color: $color-danger;
  font-size: $font-size-sm;
}

.source-prompt__options {
  display: flex;
  flex-direction: column;
  gap: $spacing-2;
}

// A gilt-edged plate like the "Play a game" button: blood-red glass, fire round the chosen one.
.source-option {
  position: relative;
  display: flex;
  align-items: center;
  gap: $spacing-3;
  padding: $spacing-3;
  border: 1px solid rgba($color-primary-light, 0.45);
  background: linear-gradient(180deg, rgba($color-primary, 0.26), rgba($color-primary-dark, 0.32));
  box-shadow: inset 0 1px 0 rgba($color-accent-light, 0.1);
  color: $color-accent-light;
  cursor: pointer;
  isolation: isolate;
  transition: background $transition-fast, border-color $transition-fast, box-shadow $transition-fast;

  // The tongue of fire running round the border, only on the chosen plate.
  &::before {
    content: '';
    position: absolute;
    inset: -1px;
    z-index: 2;
    padding: 1px;
    background: conic-gradient(
      from var(--source-flame-angle),
      transparent 0deg,
      transparent 160deg,
      rgba($color-primary-dark, 0.6) 230deg,
      rgba($color-primary, 0.9) 290deg,
      $color-primary-light 330deg,
      $flame-hot 352deg,
      transparent 360deg
    );
    -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
    -webkit-mask-composite: xor;
    mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
    opacity: 0;
    transition: opacity $transition-fast;
    pointer-events: none;
  }

  &:not(.source-option--disabled):hover,
  &:focus-within {
    border-color: rgba($color-primary-light, 0.75);
    background: linear-gradient(180deg, rgba($color-primary-light, 0.3), rgba($color-primary, 0.36));
    box-shadow:
      inset 0 1px 0 rgba($color-accent-light, 0.14),
      0 0 14px -4px rgba($color-primary-light, 0.6);
  }

  &--active {
    border-color: $flame-hot;
    background: linear-gradient(180deg, rgba($color-primary-light, 0.36), rgba($color-primary, 0.46));
    animation: source-smoulder 2.4s ease-in-out infinite;

    &::before {
      opacity: 1;
      animation: source-flame 2.6s linear infinite;
    }
  }

  &--disabled {
    cursor: not-allowed;
    opacity: 0.45;
  }
}

.source-option__radio {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}

.source-option__mark {
  display: grid;
  flex-shrink: 0;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 1px solid rgba($color-accent, 0.45);
  background: rgba(0, 0, 0, 0.35);
  color: $color-accent-light;
  font-size: $font-size-base;
  font-weight: $font-weight-bold;
  transition: background $transition-fast, color $transition-fast, border-color $transition-fast;

  .source-option--active & {
    border-color: $color-accent-light;
    background: linear-gradient(180deg, $color-accent-light, $color-accent);
    color: $color-text-inverse;
    box-shadow: 0 0 10px rgba($flame-hot, 0.5);
  }
}

.source-option__body {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  text-shadow: 0 0 6px rgba(0, 0, 0, 0.8);
}

.source-option__title {
  @include ui-label(0.72rem);
  color: $color-accent-light;
}

.source-option__text {
  color: rgba($color-text, 0.75);
  font-size: $font-size-xs;
}

.source-prompt__field {
  display: flex;
  flex-direction: column;
  gap: 4px;

  > span {
    @include ui-label(0.62rem);
    color: $color-text-muted;
  }
}

.source-prompt__input {
  width: 100%;
  padding: 9px 12px;
  border: 1px solid rgba($color-accent, 0.3);
  background: rgba(3, 3, 3, 0.85);
  color: $color-text;
  font: inherit;
  font-size: $font-size-sm;

  &:focus {
    outline: none;
    border-color: $color-accent;
  }
}

.source-prompt__check {
  display: flex;
  align-items: flex-start;
  gap: $spacing-2;
  font-size: $font-size-sm;
  cursor: pointer;

  input {
    margin-top: 3px;
    accent-color: $color-primary-light;
  }

  small {
    display: block;
    color: $color-text-muted;
    font-size: $font-size-xs;
  }
}

.source-prompt__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: $spacing-2;
  margin-top: $spacing-2;
  padding-top: $spacing-4;
  border-top: 1px solid $border-color;
}

// Same buttons as the trade dialog.
.source-prompt__button {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 9px 18px;
  border: 1px solid rgba($border-color, 0.8);
  border-radius: $border-radius-md;
  background: rgba($color-bg-elevated, 0.7);
  color: $color-text-muted;
  font: inherit;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
  cursor: pointer;
  transition: background $transition-fast, color $transition-fast, border-color $transition-fast;

  &:hover:not(:disabled),
  &:focus-visible {
    color: $color-text;
    border-color: rgba($color-accent, 0.4);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  &--quiet {
    background: transparent;
    border-color: rgba($border-color, 0.6);
  }

  &--primary {
    padding: 11px 22px;
    @include button-major;
  }
}

@property --source-flame-angle {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}

@keyframes source-flame {
  to { --source-flame-angle: 360deg; }
}

@keyframes source-smoulder {
  0%, 100% {
    box-shadow: inset 0 0 6px rgba($color-primary-light, 0.25), 0 0 6px rgba($color-primary, 0.3);
  }
  30% {
    box-shadow: inset 0 0 10px rgba($color-primary-light, 0.45), 0 0 14px rgba($color-primary-light, 0.45);
  }
  45% {
    box-shadow: inset 0 0 7px rgba($color-primary-light, 0.3), 0 0 8px rgba($color-primary, 0.35);
  }
  70% {
    box-shadow: inset 0 0 12px rgba($flame-hot, 0.35), 0 0 16px rgba($color-primary-light, 0.5);
  }
}

// ── Motion ───────────────────────────────────────────────────────────────────

.source-prompt-enter-active,
.source-prompt-leave-active {
  transition: opacity 180ms ease;

  .source-prompt__panel {
    transition: transform 220ms ease;
  }
}

.source-prompt-enter-from,
.source-prompt-leave-to {
  opacity: 0;

  .source-prompt__panel {
    transform: translateY(12px) scale(0.985);
  }
}

@media (prefers-reduced-motion: reduce) {
  .source-prompt-enter-active .source-prompt__panel,
  .source-prompt-leave-active .source-prompt__panel {
    transition: none;
  }

  .source-option--active,
  .source-option--active::before {
    animation: none;
  }
}
</style>
