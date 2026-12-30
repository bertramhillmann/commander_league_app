<template>
  <article class="game-night" :class="{ 'game-night--past': past }">
    <NuxtLink :to="playerPath(night.author)" class="game-night__portrait" :aria-label="`${displayName(night.author)}'s page`" tabindex="-1">
      <PlayersPlayerPortrait :name="night.author" :size="44" />
    </NuxtLink>

    <div class="game-night__main">
      <p class="game-night__head">
        <span>
          <NuxtLink :to="playerPath(night.author)" class="game-night__author">{{ isAuthor ? 'You' : displayName(night.author) }}</NuxtLink>
          <span class="game-night__proposes">{{ isAuthor ? 'propose' : 'proposes' }} a game night</span>
        </span>
        <span class="game-night__tag" title="Proposed by a player, not organised by the league">Unofficial</span>
      </p>
      <h3 class="game-night__title">{{ night.title }}</h3>
      <p class="game-night__when">
        {{ formatDay(night.date, { weekday: 'short', day: 'numeric', month: 'short' }) }} · from {{ night.from }}
        <span class="game-night__relative">{{ relativeDay(days) }}</span>
      </p>

      <div class="game-night__people">
        <span class="game-night__count">{{ registeredText(night.attendees.length) }}</span>
        <ul class="game-night__attendees" aria-label="Registered players">
          <li
            v-for="attendee in attendees"
            :key="attendee.name"
            class="game-night__attendee"
            :class="{ 'game-night__attendee--me': isMe(attendee.name) }"
          >
            <span class="game-night__name">{{ isMe(attendee.name) ? 'You' : displayName(attendee.name) }}</span>
            <span class="game-night__from">{{ attendee.from }}</span>
          </li>
        </ul>
      </div>

      <div v-if="!past" class="game-night__actions">
        <button v-if="!own" type="button" class="game-night__btn game-night__btn--join" :disabled="busy" @click="editing = true">
          I'm in
        </button>
        <template v-else>
          <button type="button" class="game-night__btn" :disabled="busy" @click="editing = true">Change my time</button>
          <button v-if="!isAuthor" type="button" class="game-night__btn game-night__btn--quiet" :disabled="busy" @click="leave">Withdraw</button>
        </template>
        <button v-if="isAuthor" type="button" class="game-night__btn game-night__btn--danger" :disabled="busy" @click="drop">
          Cancel proposal
        </button>
        <button v-else-if="isAdmin" type="button" class="game-night__btn game-night__btn--danger" :disabled="busy" @click="drop">
          Remove
        </button>
      </div>
      <div v-else-if="isAdmin" class="game-night__actions">
        <button type="button" class="game-night__btn game-night__btn--danger" :disabled="busy" @click="drop">Remove</button>
      </div>
      <p v-if="error" class="game-night__error" role="alert">{{ error }}</p>
    </div>

    <DatesGameNightDialog :open="editing" :night="night" @close="editing = false" />
  </article>
</template>

<script setup lang="ts">
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { attendeesByTime, registeredText, type GameNight } from '~/utils/gameNights'
import { formatDay, relativeDay } from '~/utils/leagueTimeline'

// A game night a player proposed, on the Events timeline. Lighter than the official events on
// purpose: narrower, smaller, in jade instead of gilt, led by the player who proposed it.
// `days`: from today to its day.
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
const playerPath = (name: string) => `/players/${encodeURIComponent(name)}`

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
// A note pinned beside the official plates, not one of them: narrow, no artwork, no gilt.
.game-night {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: $spacing-3;
  max-width: 34rem;
  padding: $spacing-3 $spacing-4;
  border: 1px solid rgba($color-secondary, 0.22);
  border-left: 3px solid rgba($color-secondary, 0.7);
  background: rgba(6, 12, 10, 0.78);
  text-shadow: 0 1px 8px rgba(0, 0, 0, 0.9);

  &__portrait {
    align-self: start;
    margin-top: 2px;
    transition: filter $transition-fast;

    &:hover { filter: brightness(1.15); }
  }

  &__head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: $spacing-1 $spacing-3;
    font-size: $font-size-sm;
  }

  &__author {
    color: $color-secondary;
    font-weight: $font-weight-semibold;
    text-decoration: none;

    &:hover,
    &:focus-visible {
      color: $color-text;
      text-decoration: underline;
      text-underline-offset: 3px;
    }
  }

  &__proposes {
    margin-left: 0.3em;
    color: $color-text-muted;
  }

  &__tag {
    padding: 1px 6px;
    border: 1px solid rgba($color-secondary, 0.4);
    color: rgba($color-secondary, 0.85);
    @include ui-label(0.56rem);
    letter-spacing: 0.16em;
  }

  &__title {
    margin-top: 2px;
    font-family: $font-family-display;
    font-size: $font-size-base;
    font-weight: $font-weight-semibold;
    line-height: 1.3;
    letter-spacing: 0.02em;
    color: $color-text;
    overflow-wrap: anywhere;
  }

  &__when {
    display: flex;
    flex-wrap: wrap;
    gap: 0 $spacing-2;
    color: $color-text-muted;
    font-size: $font-size-xs;
  }

  &__relative { color: rgba($color-secondary, 0.75); }

  &__people {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: $spacing-2;
    margin-top: $spacing-2;
  }

  &__count {
    @include ui-label(0.6rem);
    letter-spacing: 0.12em;
    color: $color-secondary;
  }

  &__attendees {
    display: contents;
    list-style: none;
  }

  &__attendee {
    display: inline-flex;
    gap: 5px;
    padding: 0 8px;
    border: 1px solid rgba($color-secondary, 0.2);
    border-radius: $border-radius-full;
    background: rgba(0, 0, 0, 0.35);
    font-size: $font-size-xs;
    line-height: 1.6;

    &--me { border-color: rgba($color-secondary, 0.6); }
  }

  &__name { color: $color-text; }

  &__from { color: $color-text-muted; }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    gap: $spacing-2;
    margin-top: $spacing-3;
  }

  // The app's button plates (button-major / button-minor), smaller; jade for joining,
  // a quiet plate for stepping back, a dark red one for taking the game night away.
  &__btn {
    padding: 5px 11px;
    @include button-minor(0.6rem);

    &--quiet {
      border-color: rgba($color-accent, 0.35);
      background: linear-gradient(180deg, #1b1714, #0d0b0a);
      color: $color-text-muted;

      &:hover:not(:disabled),
      &:focus-visible {
        border-color: rgba($color-accent, 0.7);
        color: $color-accent-light;
        filter: none;
      }
    }

    &--join {
      @include button-major(0.6rem, 0.16em);
      border-color: rgba($color-secondary, 0.45);
      background: linear-gradient(180deg, #0f4a37, #072a1f);
      color: #b9f3dc;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 6px 16px -8px rgba($color-secondary, 0.55);

      &:hover:not(:disabled),
      &:focus-visible {
        border-color: rgba($color-secondary, 0.8);
        color: #e4fff4;
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 8px 20px -8px rgba($color-secondary, 0.7);
      }
    }

    &--danger {
      @include button-major(0.6rem, 0.16em);
      border-color: rgba($color-danger, 0.5);
      background: linear-gradient(180deg, #3a0c0c, #1f0606);
      color: #f3a1a1;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06);

      &:hover:not(:disabled),
      &:focus-visible {
        border-color: rgba($color-danger, 0.85);
        color: #ffd2d2;
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.1), 0 6px 16px -8px rgba($color-danger, 0.8);
      }
    }
  }

  &__error {
    margin-top: $spacing-2;
    color: #f18a8a;
    font-size: $font-size-sm;
  }
}
</style>
