<template>
  <AdminDialog
    id="game-night-dialog"
    :open="open"
    eyebrow="Player proposal · not an official event"
    :title="heading"
    @close="$emit('close')"
  >
    <form id="game-night-form" class="game-night-form" @submit.prevent="submit">
      <p class="admin-dialog__note">{{ note }}</p>

      <label v-if="!night" class="game-night-form__field">
        <span class="game-night-form__label">Title</span>
        <input
          ref="firstInput"
          v-model="title"
          type="text"
          class="game-night-form__input"
          :maxlength="GAME_NIGHT_TITLE_MAX_LENGTH"
          placeholder="Commander at Franz's place"
          required
        />
      </label>

      <div class="game-night-form__row">
        <label v-if="!night" class="game-night-form__field">
          <span class="game-night-form__label">Day</span>
          <input v-model="date" type="date" class="game-night-form__input" :min="today" :max="lastDay" required />
        </label>
        <label class="game-night-form__field">
          <span class="game-night-form__label">I can play from</span>
          <input ref="timeInput" v-model="from" type="time" class="game-night-form__input" required />
        </label>
      </div>

      <p v-if="error" class="game-night-form__error" role="alert">{{ error }}</p>
    </form>

    <template #actions>
      <button type="button" class="game-night-btn game-night-btn--quiet" :disabled="sending" @click="$emit('close')">Cancel</button>
      <button type="submit" form="game-night-form" class="game-night-btn game-night-btn--main" :disabled="sending || !ready">
        {{ sending ? 'Saving…' : submitLabel }}
      </button>
    </template>
  </AdminDialog>
</template>

<script setup lang="ts">
import {
  GAME_NIGHT_MAX_DAYS_AHEAD,
  GAME_NIGHT_REMINDER_TIME,
  GAME_NIGHT_TITLE_MAX_LENGTH,
  gameNightDayProblem,
  type GameNight,
} from '~/utils/gameNights'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { leagueToday, shiftDay } from '~/utils/timeZone'

// Proposing a game night (no `night`), or registering for one / changing one's time (`night`).
const props = defineProps<{ open: boolean, night?: GameNight | null }>()
const emit = defineEmits<{ close: [] }>()

const { user } = useAuth()
const { propose, attend } = useGameNights()

const title = ref('')
const date = ref('')
const from = ref('')
const error = ref('')
const sending = ref(false)
const firstInput = ref<HTMLInputElement | null>(null)
const timeInput = ref<HTMLInputElement | null>(null)

const today = ref(leagueToday())
const lastDay = computed(() => shiftDay(today.value, GAME_NIGHT_MAX_DAYS_AHEAD))

const own = computed(() => {
  const key = normalizeDeckIdentityKey(user.value ?? '')
  return props.night?.attendees.find((attendee) => normalizeDeckIdentityKey(attendee.name) === key) ?? null
})
const heading = computed(() => {
  if (!props.night) return 'Propose a game night'
  return own.value ? 'Change your time' : `Join “${props.night.title}”`
})
const note = computed(() => props.night
  ? `Everyone registered gets a missive at ${GAME_NIGHT_REMINDER_TIME} on the day, with who is coming from when.`
  : `Others on the Events page can register with the time from which they can come. Everyone registered by ${GAME_NIGHT_REMINDER_TIME} on the day gets a missive about it.`)
const submitLabel = computed(() => !props.night ? 'Propose' : own.value ? 'Save time' : 'Register')
const ready = computed(() => !!from.value && (!!props.night || (!!title.value.trim() && !!date.value)))

watch(() => props.open, async (open) => {
  if (!open) return
  today.value = leagueToday()
  error.value = ''
  title.value = ''
  date.value = today.value
  from.value = own.value?.from ?? props.night?.from ?? '19:00'
  await nextTick()
  ;(props.night ? timeInput.value : firstInput.value)?.focus()
})

async function submit() {
  if (!ready.value || sending.value) return
  if (!props.night) {
    const problem = gameNightDayProblem(date.value)
    if (problem) {
      error.value = problem
      return
    }
  }
  sending.value = true
  error.value = ''
  try {
    if (props.night) await attend(props.night.id, from.value)
    else await propose({ title: title.value.trim(), date: date.value, from: from.value })
    emit('close')
  } catch (failure) {
    error.value = gameNightError(failure)
  } finally {
    sending.value = false
  }
}
</script>

<style lang="scss" scoped>
.game-night-form {
  display: flex;
  flex-direction: column;
  gap: $spacing-4;
  width: min(26rem, 100%);
  text-align: left;

  .admin-dialog__note {
    color: $color-text-muted;
    font-size: $font-size-sm;
    text-align: center;
  }

  &__row {
    display: flex;
    flex-wrap: wrap;
    gap: $spacing-4;

    .game-night-form__field { flex: 1 1 10rem; }
  }

  &__field { display: block; }

  &__label {
    display: block;
    margin-bottom: $spacing-2;
    @include ui-label(0.62rem);
    letter-spacing: 0.16em;
    color: $color-text-muted;
  }

  &__input {
    width: 100%;
    padding: 8px 10px;
    border: 1px solid $border-color-strong;
    border-radius: 0;
    background: rgba(3, 3, 3, 0.85);
    color: $color-text;
    font: inherit;
    color-scheme: dark;

    &:focus {
      border-color: $color-secondary;
      outline: none;
    }
  }

  &__error {
    color: #f18a8a;
    font-size: $font-size-sm;
    text-align: center;
  }
}

// The app's button plates: the main action as button-major, Cancel as a quiet plate beside it.
.game-night-btn {
  padding: 8px 18px;

  &--main { @include button-major(0.7rem, 0.16em); }

  &--quiet {
    @include button-minor(0.66rem);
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
}
</style>
