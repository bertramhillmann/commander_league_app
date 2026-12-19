<script setup lang="ts">
import { MAX_DIE_SIDES, PLAYMAT_MAX_LENGTH, TABLE_FELTS, TABLE_FELT_LABELS, normalizePlaymat, type TableAction, type TableEvent, type TableFelt } from '~/utils/play'

const { withKnownDisplayNames } = usePlayerNames()

const props = defineProps<{
  // False for spectators and conceded players: they only get their own view settings.
  canPlay: boolean
  seated: boolean
  turnNumber: number
  events: TableEvent[]
  playmat: string
  // Whether you tap your cards to the left (-90°); saved with your player profile.
  tapLeft: boolean
  // Whether your lands line up by themselves along the near edge; saved with your player profile.
  autoLands: boolean
}>()
const felt = defineModel<TableFelt>('felt', { required: true })
const showMats = defineModel<boolean>('showMats', { required: true })
const sounds = defineModel<boolean>('sounds', { required: true })
const soundVolume = defineModel<number>('soundVolume', { required: true })
const music = defineModel<boolean>('music', { required: true })
const musicVolume = defineModel<number>('musicVolume', { required: true })
const emit = defineEmits<{ act: [action: TableAction], playmat: [url: string], tap: [left: boolean], lands: [auto: boolean] }>()

const sides = ref(20)
const dieSides = computed(() => Math.min(MAX_DIE_SIDES, Math.max(2, Math.floor(Number(sides.value)) || 20)))

const matInput = ref(props.playmat)
watch(() => props.playmat, (value) => { matInput.value = value })
const matValid = computed(() => normalizePlaymat(matInput.value) !== null)
const matChanged = computed(() => (normalizePlaymat(matInput.value) ?? matInput.value) !== props.playmat)
const matPreview = computed(() => matValid.value ? normalizePlaymat(matInput.value) : '')
const previewFailed = ref(false)
watch(matPreview, () => { previewFailed.value = false })

// Wipes the game for everyone: it asks first, then every connected player has to confirm too.
const { askConfirm } = useConfirmDialog()
async function restart() {
  const confirmed = await askConfirm({
    title: 'Ask to restart the game?',
    message: 'Every player at the table has to confirm. Then all cards go back, life resets to 40 and everyone draws a new opening hand.',
    confirmLabel: 'Ask to restart',
  })
  if (confirmed) emit('act', { type: 'restart' })
}

const recent = computed(() => [...props.events].reverse().slice(0, 5))
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })
</script>

<template>
  <div class="settings">
    <section v-if="seated" class="settings__group" aria-label="Table">
      <h3>Table</h3>
      <div class="settings__row">
        <button type="button" :disabled="!canPlay" title="Shuffle the seating order for everyone" @click="emit('act', { type: 'shuffleSeats' })">Randomize seating</button>
        <button
          type="button" :disabled="!canPlay || turnNumber !== 1"
          :title="turnNumber === 1 ? 'Pick a random player to take the first turn' : 'Only during the first round'"
          @click="emit('act', { type: 'rollStart' })"
        >Roll starting player</button>
        <button type="button" class="tbtn--danger" :disabled="!canPlay" title="Ask everyone to reset and start again from the opening hands" @click="restart">Restart game</button>
      </div>
      <form class="settings__row settings__die" @submit.prevent="emit('act', { type: 'roll', sides: dieSides })">
        <label>
          <span>Die sides</span>
          <input v-model.number="sides" type="number" min="2" :max="MAX_DIE_SIDES" aria-label="Number of sides on the die">
        </label>
        <button type="submit" class="tbtn--primary" :disabled="!canPlay">Roll d{{ dieSides }}</button>
        <span class="settings__presets">
          <button v-for="preset in [2, 6, 20]" :key="preset" type="button" :disabled="!canPlay" :title="preset === 2 ? 'Flip a coin' : `Roll a d${preset}`" @click="emit('act', { type: 'roll', sides: preset })">
            {{ preset === 2 ? 'Coin' : `d${preset}` }}
          </button>
        </span>
      </form>
      <ol v-if="recent.length" class="settings__log" aria-label="Recent rolls">
        <li v-for="event in recent" :key="event.id">
          <time>{{ timeFormat.format(event.at) }}</time>
          <span><strong>{{ withKnownDisplayNames(event.by) }}</strong> {{ withKnownDisplayNames(event.text) }}</span>
        </li>
      </ol>
    </section>

    <section class="settings__group" aria-label="Your view">
      <h3>Your view <small>Only you see these</small></h3>
      <div class="settings__felt" role="radiogroup" aria-label="Battlefield style">
        <button
          v-for="option in TABLE_FELTS" :key="option" type="button" role="radio"
          class="settings__swatch" :class="[`settings__swatch--${option}`, { 'settings__swatch--on': felt === option }]"
          :aria-checked="felt === option" @click="felt = option"
        >
          <i aria-hidden="true" />{{ TABLE_FELT_LABELS[option] }}
        </button>
      </div>
      <label class="settings__check">
        <input v-model="showMats" type="checkbox">
        <span>Show other players' playing mats</span>
      </label>
      <div class="settings__sound">
        <label class="settings__check" title="A swoosh when cards are drawn, a riffle on shuffles and a chime when the turn changes">
          <input v-model="sounds" type="checkbox">
          <span>Sound effects</span>
        </label>
        <input
          type="range" min="0" max="1" step="0.05" :value="soundVolume" :disabled="!sounds" aria-label="Sound volume"
          @change="soundVolume = Number(($event.target as HTMLInputElement).value)"
        >
      </div>
      <div class="settings__sound">
        <label class="settings__check" title="Background music at the table (coming soon)">
          <input v-model="music" type="checkbox">
          <span>Soundtrack <small>coming soon</small></span>
        </label>
        <input
          type="range" min="0" max="1" step="0.05" :value="musicVolume" :disabled="!music" aria-label="Soundtrack volume"
          @change="musicVolume = Number(($event.target as HTMLInputElement).value)"
        >
      </div>
    </section>

    <section v-if="seated" class="settings__group" aria-label="Tap direction">
      <h3>Tap direction <small>Saved to your profile · everyone sees it</small></h3>
      <div class="settings__felt" role="radiogroup" aria-label="Which way your cards turn when tapped">
        <button
          v-for="left in [false, true]" :key="String(left)" type="button" role="radio"
          class="settings__swatch" :class="{ 'settings__swatch--on': tapLeft === left }"
          :aria-checked="tapLeft === left" @click="tapLeft !== left && emit('tap', left)"
        >
          <span class="settings__tap" :class="{ 'settings__tap--left': left }" aria-hidden="true" />{{ left ? 'Left −90°' : 'Right 90°' }}
        </button>
      </div>
    </section>

    <section v-if="seated" class="settings__group" aria-label="Lands">
      <h3>Lands <small>Saved to your profile · everyone sees it</small></h3>
      <label class="settings__check" title="Your lands line up along the bottom of your battlefield. Drag one to change their order.">
        <input type="checkbox" :checked="autoLands" @change="emit('lands', ($event.target as HTMLInputElement).checked)">
        <span>Auto place lands</span>
      </label>
    </section>

    <form v-if="seated" class="settings__group" aria-label="Your playing mat" @submit.prevent="matValid && emit('playmat', normalizePlaymat(matInput) ?? '')">
      <h3>Your playing mat <small>Everyone at the table sees it</small></h3>
      <input v-model="matInput" type="url" :maxlength="PLAYMAT_MAX_LENGTH" placeholder="https://… image link" aria-label="Playing mat image link">
      <figure v-if="matPreview" class="settings__preview">
        <img v-if="!previewFailed" :src="matPreview" alt="Playing mat preview" referrerpolicy="no-referrer" @error="previewFailed = true">
        <figcaption v-else>This link does not load as an image.</figcaption>
      </figure>
      <p v-if="!matValid" class="settings__warn">Use an http or https link to an image.</p>
      <div class="settings__row">
        <button type="submit" class="tbtn--primary" :disabled="!matValid || !matChanged">Save mat</button>
        <button v-if="playmat" type="button" @click="matInput = ''; emit('playmat', '')">Remove mat</button>
      </div>
    </form>
  </div>
</template>

<style lang="scss" scoped>
.settings {
  display: grid;
  gap: $spacing-3;
  width: min(330px, calc(100vw - 24px));

  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 28px;
    padding: 4px 10px;
    border: 1px solid rgba($color-accent, 0.28);
    border-radius: $border-radius-md;
    background: linear-gradient(180deg, #17140f, #0b0a08);
    color: $color-text;
    @include ui-label(0.62rem);
    white-space: nowrap;
    cursor: var(--cursor-pointer, pointer);
    transition: border-color $transition-fast, color $transition-fast;

    &:hover:not(:disabled) {
      border-color: $color-accent;
      color: $color-accent-light;
    }

    &:disabled {
      opacity: 0.4;
      cursor: var(--cursor-disabled, not-allowed);
    }

    &.tbtn--primary { @include button-major(0.62rem, 0.14em); }

    &.tbtn--danger {
      background: transparent;
      border-color: rgba($color-danger, 0.45);
      color: $color-danger;

      &:hover:not(:disabled) {
        background: rgba($color-danger, 0.12);
        border-color: $color-danger;
        color: $color-primary-light;
      }
    }
  }

  input:not([type='checkbox']) {
    min-width: 0;
    padding: 4px 8px;
    border: 1px solid rgba($color-accent, 0.22);
    border-radius: $border-radius-md;
    background: $color-bg-sunken;
    color: $color-text;
    font: inherit;
    font-size: $font-size-sm;

    &:focus {
      outline: none;
      border-color: $color-accent;
    }
  }
}

.settings__group {
  display: grid;
  gap: $spacing-2;

  & + & {
    padding-top: $spacing-3;
    border-top: 1px solid rgba($color-accent, 0.14);
  }

  h3 {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: $spacing-2;
    color: $color-accent;
    @include ui-label(0.62rem);

    small {
      color: $color-text-muted;
      font-family: $font-family-base;
      font-size: 0.68rem;
      letter-spacing: 0;
      text-transform: none;
    }
  }

  > input { width: 100%; }
}

.settings__row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 6px;
}

.settings__die label {
  display: grid;
  gap: 2px;

  span {
    @include ui-label(0.52rem);
    color: $color-text-muted;
  }

  input { width: 4.6rem; }
}

.settings__presets {
  display: inline-flex;
  gap: 3px;
  margin-left: auto;
}

.settings__log {
  display: grid;
  gap: 3px;
  margin: 0;
  padding: 6px 8px;
  list-style: none;
  background: rgba(3, 3, 3, 0.5);
  border: 1px solid rgba($color-accent, 0.1);
  font-size: 0.75rem;

  li {
    display: flex;
    gap: 8px;
    color: $color-text-muted;
  }

  time {
    flex: none;
    font-variant-numeric: tabular-nums;
    opacity: 0.7;
  }

  strong { color: $color-accent-light; font-weight: $font-weight-semibold; }
}

.settings__felt {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}

.settings .settings__swatch {
  justify-content: flex-start;
  gap: 8px;
  min-height: 34px;
  padding: 4px 8px;

  i {
    flex: none;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    box-shadow: inset 0 0 6px rgba(0, 0, 0, 0.7), 0 0 0 1px rgba(0, 0, 0, 0.6);
  }

  &--green i { background: radial-gradient(circle at 50% 45%, #34503f, #1c2c23); }
  &--blue i { background: radial-gradient(circle at 50% 45%, #33506f, #1b2b40); }
  &--slate i { background: radial-gradient(circle at 50% 45%, #34363a, #111213); }
  &--ember i { background: radial-gradient(circle at 50% 45%, #4a1a14, #1a0c0a 70%); }

  &--on {
    border-color: $color-accent;
    color: $color-accent-light;
    box-shadow: 0 0 12px -4px rgba($color-accent, 0.6);
  }
}

// A small card outline turned the way tapped cards will turn.
.settings__tap {
  flex: none;
  width: 12px;
  height: 17px;
  border: 1px solid $color-accent;
  border-radius: 2px;
  background: rgba($color-accent, 0.15);
  transform: rotate(90deg);

  &--left { transform: rotate(-90deg); }

  // The corner mark shows which way the top of the card went.
  &::before {
    content: '';
    display: block;
    width: 4px;
    height: 4px;
    margin: 2px;
    background: $color-accent-light;
  }
}

.settings__check {
  display: flex;
  align-items: center;
  gap: 8px;
  color: $color-text;
  font-size: $font-size-sm;
  cursor: var(--cursor-pointer, pointer);

  input { accent-color: $color-accent; }

  small {
    color: $color-text-muted;
    font-size: 0.68rem;
  }
}

.settings__sound {
  display: flex;
  align-items: center;
  gap: 12px;

  input[type='range'] {
    flex: 1;
    max-width: 160px;
    accent-color: $color-accent;

    &:disabled { opacity: 0.4; }
  }
}

.settings__preview {
  overflow: hidden;
  aspect-ratio: 16 / 7;
  border: 1px solid rgba($color-accent, 0.2);
  background: $color-bg-sunken;

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  figcaption {
    display: grid;
    place-items: center;
    height: 100%;
    color: $color-primary-light;
    font-size: 0.75rem;
  }
}

.settings__warn {
  color: $color-primary-light;
  font-size: 0.75rem;
}
</style>
