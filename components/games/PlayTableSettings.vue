<script setup lang="ts">
import { HUD_FADE_MAX_S, HUD_FADE_MIN_S, MAX_DIE_SIDES, PLAYMAT_MAX_LENGTH, SLEEVE_BORDERS, TABLE_FELTS, TABLE_FELT_LABELS, SNAP_GRIDS, SNAP_GRID_LABELS, type SnapGrid, STACK_STYLES, STACK_STYLE_LABELS, type StackStyle, TURN_TIMER_MINUTES, normalizePlaymat, type SleeveBorder, type TableAction, type TableFelt, type TableSleeve } from '~/utils/play'

const props = defineProps<{
  // False for spectators and conceded players: they only get their own view settings.
  canPlay: boolean
  seated: boolean
  turnNumber: number
  playmat: string
  // Whether you tap your cards to the left (-90°); saved with your player profile.
  tapLeft: boolean
  // Whether your lands line up by themselves along the near edge; saved with your player profile.
  autoLands: boolean
  // The sleeve on your card backs, saved for the commander you play here (named by commander).
  sleeve?: TableSleeve
  commander: string
  // The table's turn limit in minutes; 0 is off.
  turnTimer: number
  // One column filling its parent, as in the table's sidebar.
  stacked?: boolean
}>()
const felt = defineModel<TableFelt>('felt', { required: true })
const showMats = defineModel<boolean>('showMats', { required: true })
const turnOpponents = defineModel<boolean>('turnOpponents', { required: true })
const emotes = defineModel<boolean>('emotes', { required: true })
const snapGrid = defineModel<SnapGrid>('snapGrid', { required: true })
const stackStyle = defineModel<StackStyle>('stackStyle', { required: true })
const sounds = defineModel<boolean>('sounds', { required: true })
const soundVolume = defineModel<number>('soundVolume', { required: true })
const music = defineModel<boolean>('music', { required: true })
const musicVolume = defineModel<number>('musicVolume', { required: true })
// Whether the HUD fades after a while without input, your hand with it, and after how many seconds.
const hudFade = defineModel<boolean>('hudFade', { required: true })
const hudFadeHand = defineModel<boolean>('hudFadeHand', { required: true })
const hudFadeSeconds = defineModel<number>('hudFadeSeconds', { required: true })
const emit = defineEmits<{ act: [action: TableAction], playmat: [url: string], tap: [left: boolean], lands: [auto: boolean], sleeve: [sleeve: TableSleeve | null] }>()

// Whole seconds within the limits; anything unreadable puts the field back to the saved value.
function setFadeSeconds(input: HTMLInputElement) {
  const seconds = Math.round(Number(input.value))
  if (input.value !== '' && Number.isFinite(seconds)) hudFadeSeconds.value = Math.min(HUD_FADE_MAX_S, Math.max(HUD_FADE_MIN_S, seconds))
  input.value = String(hudFadeSeconds.value)
}

const sides = ref(20)
const dieSides = computed(() => Math.min(MAX_DIE_SIDES, Math.max(2, Math.floor(Number(sides.value)) || 20)))

const matInput = ref(props.playmat)
watch(() => props.playmat, (value) => { matInput.value = value })
const matValid = computed(() => normalizePlaymat(matInput.value) !== null)
const matChanged = computed(() => (normalizePlaymat(matInput.value) ?? matInput.value) !== props.playmat)
const matPreview = computed(() => matValid.value ? normalizePlaymat(matInput.value) : '')
const previewFailed = ref(false)
watch(matPreview, () => { previewFailed.value = false })

// The sleeve's border follows its art; when the image cannot be measured, you pick it yourself.
const sleeveInput = ref(props.sleeve?.image ?? '')
const sleeveBorder = ref<SleeveBorder>(props.sleeve?.border ?? 'black')
watch(() => props.sleeve, (value) => {
  sleeveInput.value = value?.image ?? ''
  sleeveBorder.value = value?.border ?? 'black'
})
const sleeveUrl = computed(() => normalizePlaymat(sleeveInput.value))
const sleeveValid = computed(() => sleeveUrl.value !== null)
const sleeveChanged = computed(() => (sleeveUrl.value ?? sleeveInput.value) !== (props.sleeve?.image ?? '') ||
  (Boolean(sleeveUrl.value) && sleeveBorder.value !== props.sleeve?.border))
const sleevePreview = computed<TableSleeve | undefined>(() => sleeveUrl.value ? { image: sleeveUrl.value, border: sleeveBorder.value } : undefined)
const sleevePreviewFailed = ref(false)
// 'auto' once the border was read from the art, 'manual' when the art could not be read.
const sleeveDetection = ref<'auto' | 'manual' | 'checking'>()
let detecting = 0
watch(sleeveUrl, async (url) => {
  sleevePreviewFailed.value = false
  sleeveDetection.value = undefined
  // The saved sleeve keeps the border it was saved with.
  if (!url || url === props.sleeve?.image) return
  const run = ++detecting
  sleeveDetection.value = 'checking'
  const border = await detectSleeveBorder(url)
  if (run !== detecting) return
  if (border) sleeveBorder.value = border
  sleeveDetection.value = border ? 'auto' : 'manual'
})
function saveSleeve() {
  if (!sleeveValid.value) return
  emit('sleeve', sleeveUrl.value ? { image: sleeveUrl.value, border: sleeveBorder.value } : null)
}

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

</script>

<template>
  <div class="settings" :class="{ 'settings--solo': !seated, 'settings--stacked': stacked }">
    <div v-if="seated" class="settings__col">
      <section class="settings__group" aria-label="Table">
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
        <!-- The label on its own line, then field, roll and the quick dice in one row. -->
        <form class="settings__die" @submit.prevent="emit('act', { type: 'roll', sides: dieSides })">
          <span>Die sides</span>
          <div class="settings__die-row">
            <input v-model.number="sides" type="number" min="2" :max="MAX_DIE_SIDES" aria-label="Number of sides on the die">
            <button type="submit" class="tbtn--primary" :disabled="!canPlay">Roll d{{ dieSides }}</button>
            <span class="settings__presets">
              <button v-for="preset in [2, 6, 20]" :key="preset" type="button" :disabled="!canPlay" :title="preset === 2 ? 'Flip a coin' : `Roll a d${preset}`" @click="emit('act', { type: 'roll', sides: preset })">
                {{ preset === 2 ? 'Coin' : `d${preset}` }}
              </button>
            </span>
          </div>
        </form>
        <div class="settings__timer">
          <span>Turn timer</span>
          <div class="settings__felt settings__felt--timer" role="radiogroup" aria-label="Time limit per turn">
            <button
              v-for="minutes in [0, ...TURN_TIMER_MINUTES]" :key="minutes" type="button" role="radio"
              class="settings__swatch settings__swatch--plain" :class="{ 'settings__swatch--on': turnTimer === minutes }"
              :aria-checked="turnTimer === minutes" :disabled="!canPlay"
              @click="turnTimer !== minutes && emit('act', { type: 'turnTimer', minutes })"
            >{{ minutes ? `${minutes} min` : 'Off' }}</button>
          </div>
          <small>Everyone at the table · the clock turns red, nothing passes by itself</small>
        </div>
      </section>

      <section class="settings__group" aria-label="Tap direction">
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

      <section class="settings__group" aria-label="Lands">
        <h3>Lands <small>Saved to your profile · everyone sees it</small></h3>
        <label class="settings__check" title="Your lands line up along the bottom of your battlefield. Drag one to change their order.">
          <input type="checkbox" :checked="autoLands" @change="emit('lands', ($event.target as HTMLInputElement).checked)">
          <span>Auto place lands</span>
        </label>
      </section>
    </div>

    <!-- By topic: the game in the first column, how you play and hear it in the second, how the
         table looks in the third. -->
    <div class="settings__col">
      <section class="settings__group" aria-label="Playing">
        <h3>Playing <small>Only you see these</small></h3>
        <label class="settings__check" title="Cards across the table face the players who own them, upside down to you, as when you play in paper">
          <input v-model="turnOpponents" type="checkbox">
          <span>Opponents' cards face them</span>
        </label>
        <label class="settings__check" title="Reactions, aimed emotes and pings from the others at the table">
          <input v-model="emotes" type="checkbox">
          <span>Show other players' emotes</span>
        </label>
        <div class="settings__timer">
          <span>Snap cards to a grid</span>
          <div class="settings__felt settings__felt--grid" role="radiogroup" aria-label="Grid your cards snap to when you move them">
            <button
              v-for="step in SNAP_GRIDS" :key="step" type="button" role="radio"
              class="settings__swatch settings__swatch--plain" :class="{ 'settings__swatch--on': snapGrid === step }"
              :aria-checked="snapGrid === step" @click="snapGrid = step"
            >{{ SNAP_GRID_LABELS[step] }}</button>
          </div>
          <small>Where your cards land when you move them</small>
        </div>
        <div class="settings__timer">
          <span>Stacked cards</span>
          <div class="settings__felt" role="radiogroup" aria-label="How your stacked cards lie">
            <button
              v-for="style in STACK_STYLES" :key="style" type="button" role="radio"
              class="settings__swatch settings__swatch--plain settings__stack" :class="{ 'settings__swatch--on': stackStyle === style }"
              :aria-checked="stackStyle === style" @click="stackStyle = style"
            >
              <span class="settings__pile" :class="`settings__pile--${style}`" aria-hidden="true"><i /><i /><i /></span>
              {{ STACK_STYLE_LABELS[style] }}
            </button>
          </div>
          <small>For Stack, sorting with Shift+S and a card dropped on another</small>
        </div>
      </section>

      <section class="settings__group" aria-label="Sound">
        <h3>Sound <small>Only you hear it</small></h3>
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

    </div>

    <div class="settings__col">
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
        <label class="settings__check" title="With no mouse, key or touch input for a while, the table's controls fade out; the next input brings them back">
          <input v-model="hudFade" type="checkbox">
          <span>Fade the controls when idle</span>
        </label>
        <div class="settings__fade" :class="{ 'settings__fade--off': !hudFade }">
          <label v-if="seated" class="settings__check" title="As long again after the controls, your hand cards fade too. Off: your hand stays where it is">
            <input v-model="hudFadeHand" type="checkbox" :disabled="!hudFade">
            <span>Fade your hand too</span>
          </label>
          <label class="settings__fade-time">
            <span>Fade after</span>
            <input
              type="number" :min="HUD_FADE_MIN_S" :max="HUD_FADE_MAX_S" step="1" :value="hudFadeSeconds" :disabled="!hudFade"
              aria-label="Seconds without input before the controls fade"
              @change="setFadeSeconds($event.target as HTMLInputElement)"
            >
            <span>seconds</span>
          </label>
        </div>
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

      <form v-if="seated && commander" class="settings__group" aria-label="Your card sleeves" @submit.prevent="saveSleeve">
        <h3>Card sleeves <small>Only for {{ commander }} · everyone sees them</small></h3>
        <input v-model="sleeveInput" type="url" :maxlength="PLAYMAT_MAX_LENGTH" placeholder="https://… sleeve art link" aria-label="Card sleeve image link">
        <div v-if="sleevePreview" class="settings__sleeve">
          <span class="settings__sleeve-card">
            <GamesPlaySleeve v-if="!sleevePreviewFailed" :sleeve="sleevePreview" standalone @error="sleevePreviewFailed = true" />
            <em v-else>This link does not load as an image.</em>
          </span>
          <div class="settings__sleeve-border">
            <span>Border</span>
            <div class="settings__row" role="radiogroup" aria-label="Sleeve border colour">
              <button
                v-for="option in SLEEVE_BORDERS" :key="option" type="button" role="radio"
                class="settings__swatch" :class="[`settings__swatch--${option}`, { 'settings__swatch--on': sleeveBorder === option }]"
                :aria-checked="sleeveBorder === option" @click="sleeveBorder = option"
              >
                <i aria-hidden="true" />{{ option === 'black' ? 'Black' : 'White' }}
              </button>
            </div>
            <small v-if="sleeveDetection === 'checking'">Reading the art…</small>
            <small v-else-if="sleeveDetection === 'auto'">Picked to match the art.</small>
            <small v-else-if="sleeveDetection === 'manual'">This image can't be read here: pick the border that suits it.</small>
          </div>
        </div>
        <p v-if="!sleeveValid" class="settings__warn">Use an http or https link to an image.</p>
        <div class="settings__row">
          <button type="submit" class="tbtn--primary" :disabled="!sleeveValid || !sleeveChanged">Save sleeves</button>
          <button v-if="sleeve" type="button" @click="sleeveInput = ''; emit('sleeve', null)">Remove sleeves</button>
        </div>
      </form>
    </div>
  </div>
</template>

<style lang="scss" scoped>
// Three columns keep the panel short: table and tap settings, your view, then mat and sleeves.
.settings {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: $spacing-4;
  width: min(900px, calc(100vw - 48px));

  // Spectators only have the playing, sound and view settings: one narrow column, the groups
  // one under the other.
  &--solo {
    grid-template-columns: minmax(0, 1fr);
    width: min(330px, calc(100vw - 24px));

    .settings__col + .settings__col {
      padding-left: 0;
      border-left: 0;
      padding-top: $spacing-3;
      border-top: 1px solid rgba($color-accent, 0.14);
    }
  }

  // Two columns on medium screens, the last one runs along the bottom.
  @media (max-width: 860px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));

    &--solo { grid-template-columns: minmax(0, 1fr); }

    .settings__col:nth-child(3) {
      grid-column: 1 / -1;
      padding-left: 0;
      border-left: 0;
      padding-top: $spacing-3;
      border-top: 1px solid rgba($color-accent, 0.14);
    }
  }

  @media (max-width: 720px) {
    grid-template-columns: minmax(0, 1fr);
    width: min(420px, calc(100vw - 24px));

    .settings__col + .settings__col {
      padding-left: 0;
      border-left: 0;
      padding-top: $spacing-3;
      border-top: 1px solid rgba($color-accent, 0.14);
    }
  }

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

// In the sidebar: one column at the sidebar's width, a rule between the groups.
.settings.settings--stacked {
  grid-template-columns: minmax(0, 1fr);
  width: 100%;

  .settings__col + .settings__col {
    grid-column: auto;
    padding-left: 0;
    border-left: 0;
    padding-top: $spacing-3;
    border-top: 1px solid rgba($color-accent, 0.14);
  }
}

// Groups stay whole inside a column; a thin rule separates the columns.
.settings__col {
  display: grid;
  align-content: start;
  gap: $spacing-3;

  & + & {
    padding-left: $spacing-4;
    border-left: 1px solid rgba($color-accent, 0.14);
  }
}

.settings__group {
  display: grid;
  gap: $spacing-2;

  & + & {
    padding-top: $spacing-3;
    border-top: 1px solid rgba($color-accent, 0.14);
  }

  // The title on its own line and the note beneath it, so neither has to wrap beside the other
  // in a narrow column.
  h3 {
    display: grid;
    gap: 3px;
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

.settings__die {
  display: grid;
  gap: 2px;

  > span {
    @include ui-label(0.52rem);
    color: $color-text-muted;
  }
}

// One line, never wrapped: the quick dice keep to the right end of it.
.settings__die-row {
  display: flex;
  align-items: center;
  gap: 4px;

  input {
    flex: none;
    width: 3.4rem;
  }

  .settings & button {
    flex: none;
    padding-inline: 8px;
  }
}

.settings__presets {
  display: inline-flex;
  gap: 3px;
  margin-left: auto;
}

.settings__felt {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}

.settings__timer {
  display: grid;
  gap: 4px;

  > span {
    @include ui-label(0.52rem);
    color: $color-text-muted;
  }

  small {
    color: $color-text-muted;
    font-size: 0.68rem;
  }
}

.settings__felt--timer { grid-template-columns: repeat(3, 1fr); }
.settings__felt--grid { grid-template-columns: repeat(4, 1fr); }

// A small drawing of three cards in each stack style, at the left edge of the button before its
// name. Its cards are scoped under the swatch so the felt swatches' round dots don't restyle them.
.settings .settings__swatch.settings__swatch--plain.settings__stack {
  justify-content: flex-start;
  gap: 8px;
}

.settings .settings__swatch .settings__pile {
  position: relative;
  flex: none;
  width: 16px;
  height: 18px;

  i {
    position: absolute;
    left: 0;
    top: 0;
    width: 10px;
    height: 13px;
    border: 1px solid currentColor;
    border-radius: 1.5px;
    background: #17140f;
    box-shadow: none;
    opacity: 0.85;
  }

  i:nth-child(2) { top: 2.5px; }
  i:nth-child(3) { top: 5px; }

  &--fanned {
    i:nth-child(2) { left: 3px; }
    i:nth-child(3) { left: 6px; }
  }

  &--straight i { left: 3px; }
}

.settings .settings__swatch.settings__swatch--plain {
  justify-content: center;
  min-height: 28px;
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
  &--black i { background: #050505; box-shadow: 0 0 0 1px rgba($color-accent, 0.4); }
  &--white i { background: #f3f1ec; }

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

.settings__fade {
  display: grid;
  gap: $spacing-2;
  padding-left: 22px;

  &--off { opacity: 0.5; }
}

.settings__fade-time {
  display: flex;
  align-items: center;
  gap: 8px;
  color: $color-text;
  font-size: $font-size-sm;

  .settings & input {
    flex: none;
    width: 3.6rem;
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

.settings__sleeve {
  display: flex;
  align-items: flex-start;
  gap: $spacing-3;
}

// A card-sized preview of the sleeved back, with the sleeve's square corners.
.settings__sleeve-card {
  flex: none;
  display: grid;
  place-items: center;
  width: 72px;
  height: calc(72px * 1.397);
  background: $color-bg-sunken;
  box-shadow: 0 4px 10px -3px rgba(0, 0, 0, 0.9), 0 0 0 1px rgba(0, 0, 0, 0.6);

  em {
    padding: 4px;
    color: $color-primary-light;
    font-size: 0.68rem;
    font-style: normal;
    text-align: center;
  }
}

.settings__sleeve-border {
  display: grid;
  gap: 6px;

  > span {
    @include ui-label(0.52rem);
    color: $color-text-muted;
  }

  small {
    color: $color-text-muted;
    font-size: 0.68rem;
  }

  .settings__swatch i {
    width: 14px;
    height: 14px;
    border-radius: 2px;
  }
}

.settings__warn {
  color: $color-primary-light;
  font-size: 0.75rem;
}
</style>
