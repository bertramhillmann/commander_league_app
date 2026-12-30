<template>
  <article class="game-night" :class="{ 'game-night--past': past }">
    <p class="game-night__eyebrow">
      <span class="game-night__tag">Player proposal</span>
      <span>Game night · not an official event</span>
    </p>
    <h3 class="game-night__title">{{ night.title }}</h3>
    <p class="game-night__when">
      {{ formatDay(night.date, { weekday: 'long', day: 'numeric', month: 'long' }) }} · from {{ night.from }}
      <span class="game-night__relative">{{ relativeDay(days) }}</span>
    </p>
    <p class="game-night__by">Proposed by {{ displayName(night.author) }}</p>

    <p class="game-night__count">{{ registeredText(night.attendees.length) }}</p>
    <ul class="game-night__attendees" aria-label="Registered players">
      <li
        v-for="attendee in attendees"
        :key="attendee.name"
        class="game-night__attendee"
        :class="{ 'game-night__attendee--me': isMe(attendee.name) }"
      >
        <span class="game-night__name">{{ isMe(attendee.name) ? 'You' : displayName(attendee.name) }}</span>
        <span class="game-night__from">from {{ attendee.from }}</span>
      </li>
    </ul>

    <div v-if="!past" class="game-night__actions">
      <button v-if="!own" type="button" class="game-night__btn game-night__btn--primary" :disabled="busy" @click="editing = true">
        I'm in
      </button>
      <template v-else>
        <button type="button" class="game-night__btn" :disabled="busy" @click="editing = true">Change my time</button>
        <button v-if="!isAuthor" type="button" class="game-night__btn" :disabled="busy" @click="leave">Withdraw</button>
      </template>
      <button v-if="isAuthor" type="button" class="game-night__btn game-night__btn--danger" :disabled="busy" @click="drop">
        Cancel proposal
      </button>
      <button v-else-if="isAdmin" type="button" class="game-night__btn game-night__btn--danger" :disabled="busy" @click="drop">
        Remove
      </button>
    </div>
    <div v-else-if="past && isAdmin" class="game-night__actions">
      <button type="button" class="game-night__btn game-night__btn--danger" :disabled="busy" @click="drop">Remove</button>
    </div>
    <p v-if="error" class="game-night__error" role="alert">{{ error }}</p>

    <DatesGameNightDialog :open="editing" :night="night" @close="editing = false" />
  </article>
</template>

<script setup lang="ts">
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { attendeesByTime, registeredText, type GameNight } from '~/utils/gameNights'
import { formatDay, relativeDay } from '~/utils/leagueTimeline'

// A game night a player proposed, on the Events timeline: kept apart from the official events
// by its dashed jade frame and its label. `days`: from today to its day.
const props = defineProps<{ night: GameNight, days: number, past?: boolean }>()

const { user, isAdmin } = useAuth()
const { displayName } = usePlayerNames()
const { withdraw, remove } = useGameNights()
const { askConfirm } = useConfirmDialog()

const editing = ref(false)
const busy = ref(false)
const error = ref('')

const isMe = (name: string) => !!user.value && normalizeDeckIdentityKey(name) === normalizeDeckIdentityKey(user.value)
const attendees = computed(() => attendeesByTime(props.night))
const own = computed(() => props.night.attendees.find((attendee) => isMe(attendee.name)) ?? null)
const isAuthor = computed(() => isMe(props.night.author))

async function run(action: () => Promise<unknown>) {
  busy.value = true
  error.value = ''
  try {
    await action()
  } catch (failure) {
    error.value = gameNightError(failure)
  } finally {
    busy.value = false
  }
}

function leave() {
  return run(() => withdraw(props.night.id))
}

async function drop() {
  const ok = await askConfirm(isAuthor.value
    ? {
        title: `Cancel “${props.night.title}”?`,
        message: 'It disappears from the Events page for everyone who registered.',
        confirmLabel: 'Cancel proposal',
        danger: true,
      }
    : {
        title: `Remove “${props.night.title}”?`,
        message: `${displayName(props.night.author)}'s game night disappears from the Events page, with everyone's registration.`,
        confirmLabel: 'Remove game night',
        danger: true,
      })
  if (ok) await run(() => remove(props.night.id))
}
</script>

<style lang="scss" scoped>
// Unofficial on purpose: no artwork, no gilt plate, a dashed jade frame instead.
.game-night {
  position: relative;
  padding: $spacing-4 $spacing-6;
  border: 1px dashed rgba($color-secondary, 0.55);
  background:
    radial-gradient(90% 120% at 100% 0%, rgba($color-secondary, 0.1), transparent 65%),
    rgba(6, 10, 9, 0.82);
  text-shadow: 0 1px 8px rgba(0, 0, 0, 0.9);

  &__eyebrow {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: $spacing-1 $spacing-3;
    @include ui-label(0.62rem);
    letter-spacing: 0.18em;
    color: rgba($color-secondary, 0.85);
  }

  &__tag {
    padding: 1px 6px;
    border: 1px solid rgba($color-secondary, 0.6);
    color: $color-secondary;
  }

  &__title {
    margin-top: $spacing-2;
    font-family: $font-family-display;
    font-size: clamp(1.15rem, 2.6vw, 1.5rem);
    font-weight: $font-weight-semibold;
    line-height: 1.2;
    color: $color-text;
    overflow-wrap: anywhere;
  }

  &__when {
    display: flex;
    flex-wrap: wrap;
    gap: 0 $spacing-3;
    margin-top: 2px;
    color: $color-text;
    font-size: $font-size-sm;
  }

  &__relative { color: rgba($color-secondary, 0.75); }

  &__by {
    color: $color-text-muted;
    font-size: $font-size-xs;
  }

  &__count {
    margin-top: $spacing-3;
    @include ui-label(0.66rem);
    letter-spacing: 0.14em;
    color: $color-secondary;
  }

  &__attendees {
    display: flex;
    flex-wrap: wrap;
    gap: $spacing-2;
    margin: $spacing-2 0 0;
    padding: 0;
    list-style: none;
  }

  &__attendee {
    display: inline-flex;
    gap: 6px;
    padding: 2px 10px;
    border: 1px solid rgba($color-secondary, 0.25);
    border-radius: $border-radius-full;
    background: rgba(0, 0, 0, 0.35);
    font-size: $font-size-sm;

    &--me { border-color: rgba($color-secondary, 0.7); }
  }

  &__name { color: $color-text; }

  &__from { color: $color-text-muted; }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    gap: $spacing-2;
    margin-top: $spacing-4;
  }

  &__btn {
    padding: 5px 10px;
    border: 1px solid $border-color-strong;
    border-radius: 0;
    background: $color-bg-sunken;
    color: $color-text-muted;
    @include ui-label(0.6rem);
    cursor: pointer;
    transition: color $transition-fast, border-color $transition-fast, background $transition-fast;

    &:hover:not(:disabled),
    &:focus-visible {
      color: $color-text;
      border-color: $color-secondary;
      outline: none;
    }

    &:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }

    &--primary {
      border-color: rgba($color-secondary, 0.6);
      color: $color-secondary;
    }

    &--danger {
      border-color: rgba($color-danger, 0.55);
      color: #f18a8a;

      &:hover:not(:disabled),
      &:focus-visible {
        color: #fff;
        border-color: $color-danger;
        background: rgba($color-danger, 0.2);
      }
    }
  }

  &__error {
    margin-top: $spacing-2;
    color: #f18a8a;
    font-size: $font-size-sm;
  }
}

@media (max-width: $breakpoint-sm) {
  .game-night { padding: $spacing-3 $spacing-4; }
}
</style>
