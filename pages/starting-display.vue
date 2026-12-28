<template>
  <!-- A player's starting booster display: choose it from the allowed starter sets,
       then add its boosters one by one. While an admin starts the league, players
       see nothing else until it is complete (middleware/auth.global.ts). -->
  <div class="starting-display" :class="{ 'starting-display--under-bar': locked }">
    <UIFirestormBackground />

    <div class="starting-display__inner">
      <header class="starting-display__head">
        <p class="starting-display__eyebrow">{{ eyebrow }}</p>
        <h1 class="starting-display__title">
          <span v-for="line in titleLines" :key="line" class="gilt-line">{{ line }}</span>
        </h1>
        <p v-if="intro" class="starting-display__intro">{{ intro }}</p>
      </header>

      <p v-if="loadError" class="starting-display__note starting-display__note--error" role="alert">{{ loadError }}</p>

      <!-- No starter sets configured yet. -->
      <p v-else-if="status && !status.required && !display" class="starting-display__note">
        The admins have not set up the starting displays yet. Check back soon.
      </p>

      <!-- 1. Choose a display. -->
      <section v-else-if="mode === 'choose'" class="chooser" aria-label="Starting displays">
        <p v-if="setsPending && !sets.length" class="starting-display__note">Unsealing the displays…</p>

        <template v-else-if="sets.length">
          <div
            class="carousel"
            tabindex="0"
            role="listbox"
            aria-label="Choose your starting display"
            :aria-activedescendant="`starter-${sets[index]?.set}`"
            @keydown.left.prevent="step(-1)"
            @keydown.right.prevent="step(1)"
            @keydown.enter.prevent="choose(sets[index])"
            @pointerdown="onPointerDown"
            @pointerup="onPointerUp"
            @pointercancel="pointerStart = null"
          >
            <article
              v-for="(set, position) in sets"
              :id="`starter-${set.set}`"
              :key="set.set"
              class="slide"
              :class="{ 'slide--active': position === index }"
              :style="slideStyle(position)"
              role="option"
              :aria-selected="position === index"
              :aria-hidden="Math.abs(circularOffset(position)) > 2"
              @click="position === index ? undefined : goTo(position)"
            >
              <div class="slide__art" :class="{ 'slide__art--empty': !set.coverUrl }">
                <img v-if="set.coverUrl" :src="set.coverUrl" alt="" class="slide__img" draggable="false" loading="lazy" />
              </div>
              <div class="slide__plate">
                <!-- The set symbol, over the seam between art and name. -->
                <span class="slide__sigil" aria-hidden="true">
                  <!-- The symbol as a mask over polished gilt: lit like the title. -->
                  <span class="slide__icon" :style="{ '--set-icon': `url(https://svgs.scryfall.io/sets/${set.set}.svg)` }" />
                </span>
                <h2 class="slide__name"><span class="gilt-line">{{ set.name || set.set.toUpperCase() }}</span></h2>
                <p class="slide__meta">
                  {{ set.boosters }} {{ boosterKindLabel(set.playBoosters, set.boosters) }} · {{ set.expectedCards }} cards
                </p>
                <p v-if="set.coverCredit" class="slide__credit">{{ set.coverCredit.card }} · art by {{ set.coverCredit.artist }}</p>
              </div>
            </article>
          </div>

          <div v-if="sets.length > 1" class="chooser__controls">
            <button type="button" class="chooser__arrow" aria-label="Previous display" @click="step(-1)">‹</button>
            <span class="chooser__count">{{ index + 1 }} / {{ sets.length }}</span>
            <button type="button" class="chooser__arrow" aria-label="Next display" @click="step(1)">›</button>
          </div>

          <button type="button" class="major-button" :disabled="busy" @click="choose(sets[index])">
            {{ busy ? 'Sealing your choice…' : `Start with ${sets[index]?.name || sets[index]?.set.toUpperCase()}` }}
          </button>
          <button v-if="changing" type="button" class="quiet-button" @click="changing = false">Keep {{ display?.setName }}</button>
        </template>

        <p v-else class="starting-display__note">No starting displays are allowed yet.</p>
      </section>

      <!-- 2. Open its boosters, one after another. -->
      <section v-else-if="mode === 'open' && display" class="opener" aria-label="Your starting display">
        <div class="opener__art" :class="{ 'opener__art--empty': !chosenView?.coverUrl }">
          <img v-if="chosenView?.coverUrl" :src="chosenView.coverUrl" alt="" class="opener__img" />
          <img
            class="opener__icon"
            :src="`https://svgs.scryfall.io/sets/${display.set}.svg`"
            alt=""
            @error="($event.target as HTMLImageElement).style.visibility = 'hidden'"
          />
        </div>

        <div class="opener__count" aria-live="polite">
          <span class="opener__left gilt-line">{{ boostersLeft }}</span>
          <span class="opener__left-label">{{ boostersLeft === 1 ? 'booster left' : 'boosters left' }}</span>
        </div>

        <div class="opener__meter" role="progressbar" :aria-valuenow="display.boostersAdded" aria-valuemin="0" :aria-valuemax="display.boosters">
          <span class="opener__meter-fill" :style="{ width: `${Math.min(100, (display.boostersAdded / display.boosters) * 100)}%` }" />
        </div>
        <p class="opener__stats">
          {{ display.boostersAdded }} of {{ display.boosters }} {{ boosterKindLabel(display.playBoosters, display.boosters) }} opened ·
          {{ status?.cards ?? 0 }} of {{ display.expectedCards }} cards
        </p>
        <p v-if="(status?.cards ?? 0) > display.expectedCards" class="starting-display__note starting-display__note--warn">
          You added more cards than your display holds ({{ display.cardsPerBooster }} per booster). The extra cards wait for an admin to confirm them.
        </p>

        <button type="button" class="major-button" :disabled="cameraRequesting" @click="openBooster">
          {{ cameraRequesting ? 'Asking for the camera…' : `Open booster ${Math.min(display.boostersAdded + 1, display.boosters)}` }}
        </button>
        <p class="opener__hint">Scan every card of one booster, then press Done. Each scan counts as one booster.</p>
        <p v-if="cameraProblem" class="starting-display__note starting-display__note--error" role="alert">{{ cameraProblem }}</p>

        <button
          v-if="display.boostersAdded === 0 && !(status?.cards)"
          type="button"
          class="quiet-button"
          @click="changing = true"
        >
          Choose another display
        </button>
      </section>

      <!-- 3. Complete. -->
      <section v-else-if="mode === 'done'" class="done" aria-label="Starting display complete">
        <p class="done__text">
          All {{ display?.boosters ?? '' }} boosters of your {{ display?.setName || 'starting display' }} are in your cardpool:
          {{ status?.cards ?? 0 }} cards to build your decks from.
        </p>
        <NuxtLink to="/dashboard" class="major-button">Enter the league</NuxtLink>
      </section>
    </div>

    <!-- A few cinders blow past in front of the cards. -->
    <UIFirestormForeground />
  </div>
</template>

<script setup lang="ts">
import { boosterKindLabel, type StarterSetView } from '~/utils/starterSets'

useHead({ title: 'Your starting display' })

const { user } = useAuth()
// While locked, the starter bar floats over this page (components/UI/StarterBar.vue).
const { status, refresh, locked } = useStarterStatus()
const { openCardImport, completed } = useCardImport()
const { access: cameraAccess, requesting: cameraRequesting, hint: cameraHint } = useCameraAccess()
const { askConfirm } = useConfirmDialog()

const loadError = ref('')
await refresh()
if (!status.value) loadError.value = 'Could not load your starting display. Reload the page to try again.'

const display = computed(() => status.value?.display ?? null)
/** Picking another display, before the first booster was opened. */
const changing = ref(false)

const mode = computed<'choose' | 'open' | 'done'>(() => {
  if (status.value?.finalized) return 'done'
  if (!display.value || changing.value) return 'choose'
  return 'open'
})

const boostersLeft = computed(() => Math.max(0, (display.value?.boosters ?? 0) - (display.value?.boostersAdded ?? 0)))

const eyebrow = computed(() => {
  if (mode.value === 'done') return 'Your starting display is complete'
  if (mode.value === 'open') return `Your starting display · ${display.value?.boosters} ${boosterKindLabel(display.value?.playBoosters ?? true, display.value?.boosters)}`
  return status.value?.leagueStart ? 'The league begins' : 'Season 2027'
})

const titleLines = computed(() => {
  if (mode.value === 'choose') return ['Choose your', 'Starting Display']
  return splitTitle(display.value?.setName || display.value?.set.toUpperCase() || 'Starting Display')
})

const intro = computed(() => {
  if (mode.value === 'choose') return 'Every player opens one booster display to start the league. Pick yours: it cannot be changed once you opened the first booster.'
  if (mode.value === 'open') return ''
  return status.value?.leagueStart ? 'The league is open to you now.' : ''
})

/** A long set name on two lines, split near the middle at a space. */
function splitTitle(name: string) {
  if (name.length < 16 || !name.includes(' ')) return [name]
  const words = name.split(' ')
  let best = 1
  let bestDiff = Infinity
  for (let cut = 1; cut < words.length; cut++) {
    const diff = Math.abs(words.slice(0, cut).join(' ').length - words.slice(cut).join(' ').length)
    if (diff < bestDiff) {
      best = cut
      bestDiff = diff
    }
  }
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')]
}

// ── The allowed displays, with their covers ──────────────────────────────────

const { data: setsData, pending: setsPending } = useLazyFetch<{ sets: StarterSetView[] }>('/api/starter/sets', {
  key: 'starter-sets',
  server: false,
})
const sets = computed(() => setsData.value?.sets ?? [])
const chosenView = computed(() => sets.value.find((set) => set.set === display.value?.set) ?? null)

const index = ref(0)
watch(sets, (list) => {
  // Start on the display already chosen, when changing it.
  const chosen = list.findIndex((set) => set.set === display.value?.set)
  index.value = chosen >= 0 ? chosen : Math.min(index.value, Math.max(0, list.length - 1))
}, { immediate: true })

// The carousel is a ring: past the last display comes the first again, both ways.

/** Where a slide sits relative to the front one, the short way round: 0 in front, negative to the left. */
function circularOffset(position: number, center = index.value) {
  const count = sets.value.length
  if (!count) return 0
  const offset = (((position - center) % count) + count) % count
  return offset > count / 2 ? offset - count : offset
}

/** Slides that wrap round to the other side on this move: they jump there instead of flying across. */
const jumping = ref(new Set<number>())

function goTo(target: number) {
  const count = sets.value.length
  if (!count) return
  const next = ((target % count) + count) % count
  const delta = circularOffset(next)
  jumping.value = new Set(sets.value.flatMap((_set, position) =>
    circularOffset(position, next) === circularOffset(position) - delta ? [] : [position]))
  index.value = next
}

function step(delta: number) {
  goTo(index.value + delta)
}

/** A coverflow: the chosen display in front, its neighbours turned away to the sides. */
function slideStyle(position: number) {
  const offset = circularOffset(position)
  const distance = Math.abs(offset)
  return {
    transform: `translateX(${offset * 58}%) translateZ(${-distance * 140}px) rotateY(${Math.sign(offset) * -32}deg) scale(${distance ? 0.86 : 1})`,
    zIndex: String(20 - distance),
    opacity: distance > 2 ? '0' : distance === 0 ? '1' : distance === 1 ? '0.75' : '0.35',
    pointerEvents: distance > 2 ? 'none' : 'auto',
    ...(jumping.value.has(position) ? { transition: 'opacity 420ms ease' } : {}),
  } as Record<string, string>
}

let pointerStart: { x: number, y: number } | null = null
function onPointerDown(event: PointerEvent) {
  pointerStart = { x: event.clientX, y: event.clientY }
}
function onPointerUp(event: PointerEvent) {
  if (!pointerStart) return
  const dx = event.clientX - pointerStart.x
  const dy = event.clientY - pointerStart.y
  pointerStart = null
  if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1)
}

const busy = ref(false)
async function choose(set: StarterSetView | undefined) {
  if (!set || busy.value || !user.value) return
  const name = set.name || set.set.toUpperCase()
  if (!await askConfirm({
    title: `Start with ${name}?`,
    message: `${set.boosters} ${boosterKindLabel(set.playBoosters, set.boosters)}, ${set.expectedCards} cards. Once you open the first booster, your starting display cannot be changed.`,
    confirmLabel: `Choose ${name}`,
  })) return
  busy.value = true
  loadError.value = ''
  try {
    const result = await $fetch<{ status: typeof status.value }>(
      `/api/players/${encodeURIComponent(user.value)}/initial-set/choose`,
      { method: 'POST', body: { set: set.set } },
    )
    status.value = result.status
    changing.value = false
  } catch (error: any) {
    loadError.value = error?.data?.statusMessage ?? 'Could not choose this display.'
  } finally {
    busy.value = false
  }
}

// ── Opening boosters ─────────────────────────────────────────────────────────

const cameraProblem = ref('')
async function openBooster() {
  const current = display.value
  if (!current) return
  cameraProblem.value = ''
  const booster = Math.min(current.boostersAdded + 1, current.boosters)
  const opened = await openCardImport({
    source: { kind: 'initial', set: current.set, ...(current.setName ? { setName: current.setName } : {}) },
    context: `Booster ${booster} of ${current.boosters} · ${current.setName || current.set.toUpperCase()}`,
  })
  if (!opened) {
    cameraProblem.value = `${cameraAccess.value === 'denied' ? 'The camera is blocked.' : 'The camera cannot be used here.'} ${cameraHint.value}.`
  }
}

// Every booster added (here or anywhere else) counts down the display.
watch(completed, () => void refresh())
</script>

<style lang="scss" scoped>
// The login page's ground and its cast-gilt title, around a coverflow of set art.

// Cast metal (login page title): a top-edge highlight, three stacked dark steps, a soft cast shadow.
@mixin cast-gilt-shadow {
  text-shadow: none;
  filter:
    drop-shadow(0 -1px 0 rgba(255, 236, 190, 0.35))
    drop-shadow(0 1px 0 #6b4415)
    drop-shadow(0 1px 0 #4a2d0c)
    drop-shadow(0 1px 0 #2e1b06)
    drop-shadow(0 6px 8px rgba(0, 0, 0, 0.85));
}

.starting-display {
  position: relative;
  min-height: calc(100vh - 66px);
  padding: $spacing-8 $spacing-4 $spacing-12;

  // The floating starter bar has no ground of its own: the page runs up behind it.
  &--under-bar {
    min-height: 100vh;
    padding-top: calc(66px + #{$spacing-6});
  }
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
    gap: $spacing-6;
    width: min(100%, 72rem);
    margin: 0 auto;
  }

  &__head {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: $spacing-2;
    text-align: center;
    container-type: inline-size;
    width: min(100%, 46rem);
  }

  &__eyebrow {
    @include ui-label(0.68rem);
    letter-spacing: 0.3em;
    color: $color-accent;
  }

  &__title {
    display: inline-grid;
    justify-items: center;
    margin: 0;
    font-family: $font-family-display;
    font-size: clamp(2rem, 7.5cqi, 4.2rem);
    font-weight: $font-weight-semibold;
    line-height: 1.05;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    @include cast-gilt-shadow;
  }

  &__intro {
    max-width: 38rem;
    color: $color-text-muted;
    font-size: $font-size-sm;
  }

  &__note {
    max-width: 38rem;
    color: $color-text-muted;
    font-size: $font-size-sm;
    text-align: center;

    &--error {
      color: $color-danger;
    }

    &--warn {
      padding: $spacing-2 $spacing-3;
      border-left: 3px solid $color-warning;
      background: rgba($color-warning, 0.08);
      color: $color-text;
      text-align: left;
    }
  }
}

// Polished gilt with a hard bevel break across the middle of the caps (as on the login page).
.gilt-line {
  display: block;
  white-space: nowrap;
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
  margin-right: -0.06em;
}

// ── Carousel ─────────────────────────────────────────────────────────────────

.chooser {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-6;
  width: 100%;
}

.carousel {
  display: grid;
  justify-items: center;
  width: 100%;
  padding: $spacing-4 0;
  perspective: 1400px;
  touch-action: pan-y;
  user-select: none;
  outline: none;

  &:focus-visible .slide--active {
    box-shadow: 0 0 0 2px $color-accent, 0 2.5rem 5rem -1rem rgba(0, 0, 0, 0.9);
  }
}

.slide {
  position: relative;
  grid-area: 1 / 1;
  display: flex;
  flex-direction: column;
  width: min(80vw, 30rem);
  background: #050404;
  box-shadow: 0 2.5rem 5rem -1rem rgba(0, 0, 0, 0.9);
  cursor: pointer;
  transform-style: preserve-3d;
  transition: transform 520ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity 420ms ease;

  // The gilt bar on top, as on the login card.
  &::before {
    content: '';
    position: absolute;
    top: -2px;
    left: 0;
    right: 0;
    z-index: 2;
    height: 3px;
    background: linear-gradient(90deg, $color-accent-dark, $color-accent 50%, $color-accent-dark);
  }

  &--active {
    cursor: default;
  }
}

.slide__art {
  position: relative;
  aspect-ratio: 626 / 457;
  overflow: hidden;
  background:
    radial-gradient(70% 70% at 50% 40%, rgba($color-primary, 0.35), transparent 70%),
    #0b0908;

  // Fades the art into the name plate: fully opaque at the bottom, and a pixel past it,
  // so no sub-pixel seam shows while the art zooms in the turned (3D) slide.
  &::after {
    content: '';
    position: absolute;
    inset: 0 0 -1px;
    z-index: 1;
    background: linear-gradient(180deg, transparent 55%, rgba(5, 4, 4, 0.92) 88%, #050404 100%);
    pointer-events: none;
  }
}

.slide__img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transform: scale(1.02);
  transition: transform 6s ease;

  .slide--active & {
    transform: scale(1.08);
  }
}

.slide__sigil {
  position: relative;
  z-index: 2;
  display: grid;
  width: clamp(2.75rem, 13cqi, 3.75rem);
  aspect-ratio: 1;
  // Half over the art, half over the name plate.
  margin: calc(clamp(2.75rem, 13cqi, 3.75rem) / -2) 0 $spacing-2;
  // Cast in relief like the title: a lit top edge, stacked dark steps below, a soft cast
  // shadow. On this wrapper: a filter on the masked symbol itself would be masked away.
  filter:
    drop-shadow(0 -1px 0 rgba(255, 240, 200, 0.55))
    drop-shadow(0 1px 0 #6b4415)
    drop-shadow(0 1px 0 #4a2d0c)
    drop-shadow(0 1px 0 #2e1b06)
    drop-shadow(0 6px 8px rgba(0, 0, 0, 0.9))
    drop-shadow(0 0 12px rgba(0, 0, 0, 0.6));
}

// Polished gilt with a hard bevel break across the middle, as the title's letters.
.slide__icon {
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
  -webkit-mask: var(--set-icon) center / contain no-repeat;
  mask: var(--set-icon) center / contain no-repeat;
}

.slide__plate {
  position: relative;
  z-index: 1;
  display: flex;
  // Overlaps the art by a pixel: closes the seam between them.
  margin-top: -1px;
  background: #050404;
  flex-direction: column;
  align-items: center;
  gap: $spacing-1;
  padding: 0 $spacing-4 $spacing-6;
  text-align: center;
  container-type: inline-size;
}

.slide__name {
  margin: 0;
  max-width: 100%;
  font-family: $font-family-display;
  font-size: clamp(1.1rem, 8cqi, 2.1rem);
  font-weight: $font-weight-semibold;
  line-height: 1.1;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  @include cast-gilt-shadow;

  .gilt-line {
    white-space: normal;
  }
}

.slide__meta {
  @include ui-label(0.66rem);
  letter-spacing: 0.2em;
  color: $color-text-muted;
}

.slide__credit {
  color: rgba($color-text-muted, 0.7);
  font-size: 0.68rem;
  font-style: italic;
}

.chooser__controls {
  display: flex;
  align-items: center;
  gap: $spacing-4;
}

.chooser__arrow {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 1px solid rgba($color-accent, 0.4);
  background: rgba(5, 4, 4, 0.8);
  color: $color-accent-light;
  font-size: 1.6rem;
  line-height: 1;
  cursor: pointer;
  transition: border-color $transition-fast, color $transition-fast;

  &:hover,
  &:focus-visible {
    border-color: $color-accent;
    color: $color-text;
  }
}

.chooser__count {
  @include ui-label(0.68rem);
  min-width: 4rem;
  color: $color-text-muted;
  text-align: center;
  letter-spacing: 0.24em;
}

// ── Opening boosters ─────────────────────────────────────────────────────────

.opener {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-4;
  width: min(100%, 34rem);
}

.opener__art {
  position: relative;
  width: 100%;
  aspect-ratio: 626 / 457;
  overflow: hidden;
  background:
    radial-gradient(70% 70% at 50% 40%, rgba($color-primary, 0.35), transparent 70%),
    #0b0908;
  box-shadow: 0 2.5rem 5rem -1rem rgba(0, 0, 0, 0.9), inset 0 0 0 1px rgba($color-accent, 0.25);

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(180deg, transparent 50%, rgba(5, 4, 4, 0.85) 100%);
  }
}

.opener__img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.opener__icon {
  position: absolute;
  right: $spacing-4;
  bottom: $spacing-3;
  z-index: 1;
  width: 2.6rem;
  height: 2.6rem;
  filter: invert(84%) sepia(38%) saturate(640%) hue-rotate(350deg) brightness(98%) drop-shadow(0 2px 4px rgba(0, 0, 0, 0.9));

  .opener__art--empty & {
    inset: 0;
    width: 40%;
    height: 40%;
    margin: auto;
  }
}

.opener__count {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-top: -$spacing-12;
  z-index: 1;
}

.opener__left {
  font-family: $font-family-display;
  font-size: clamp(4rem, 16vw, 6.5rem);
  font-weight: $font-weight-semibold;
  line-height: 1;
  @include cast-gilt-shadow;
}

.opener__left-label {
  @include ui-label(0.72rem);
  letter-spacing: 0.32em;
  color: $color-accent;
}

.opener__meter {
  position: relative;
  width: 100%;
  height: 3px;
  overflow: hidden;
  background: rgba($color-accent, 0.14);
}

.opener__meter-fill {
  position: absolute;
  inset: 0 auto 0 0;
  background: linear-gradient(90deg, $color-primary-dark, $color-primary-light 60%, $color-accent);
  box-shadow: 0 0 1rem rgba($color-primary-light, 0.5);
  transition: width 600ms ease;
}

.opener__stats,
.opener__hint {
  color: $color-text-muted;
  font-size: $font-size-sm;
  text-align: center;
}

.opener__hint {
  font-size: $font-size-xs;
}

// ── Done ─────────────────────────────────────────────────────────────────────

.done {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-6;
  max-width: 36rem;
  text-align: center;
}

.done__text {
  color: $color-text;
}

// ── Buttons ──────────────────────────────────────────────────────────────────

.major-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: min(100%, 18rem);
  padding: 14px 28px;
  text-decoration: none;
  @include button-major;

  &:disabled {
    opacity: 0.55;
    cursor: wait;
  }
}

.quiet-button {
  padding: 6px 12px;
  border: 0;
  background: transparent;
  color: $color-text-muted;
  font: inherit;
  font-size: $font-size-xs;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    color: $color-accent-light;
  }
}

@media (prefers-reduced-motion: reduce) {
  .slide,
  .slide__img,
  .opener__meter-fill {
    transition: none;
  }
}
</style>
