<template>
  <div class="page page--sets">
    <UIOrnateHeading
      tag="h1"
      eyebrow="Regelwerk"
      title="Erlaubte Sets"
      subtitle="Aus diesen Sets dürft ihr Looster öffnen: alle Core Sets und Expansions, die einmal in Standard legal waren. Andere Sets nimmt die App nicht an."
    />

    <p class="sets-note">
      Ein Klick öffnet das Set auf Scryfall. Stichtage für Event-Sets und ausgeschlossene Bonus-Sheets stehen in den
      <NuxtLink to="/rules">Regeln</NuxtLink>.
      <template v-if="bannedCount">
        <span class="sets-note__banned">Rot markiert</span> sind Sets, in denen gesperrte Karten stecken: Karten aus dem genannten Sheet nimmt die App nicht an.
      </template>
    </p>

    <div class="sets-tools">
      <input
        v-model="query"
        type="search"
        class="sets-tools__search"
        placeholder="Name oder Setkürzel, z. B. OTJ"
        aria-label="Sets durchsuchen"
        autocomplete="off"
        spellcheck="false"
      />
      <div class="sets-tools__kinds" role="group" aria-label="Art des Sets">
        <button
          v-for="option in KINDS"
          :key="option.id"
          type="button"
          class="sets-tools__kind"
          :class="{ 'sets-tools__kind--active': kind === option.id }"
          :aria-pressed="kind === option.id"
          @click="kind = option.id"
        >
          {{ option.label }} <span class="sets-tools__count">{{ option.count }}</span>
        </button>
      </div>
    </div>

    <p class="sets-empty" role="status">{{ years.length ? '' : 'Kein erlaubtes Set passt zu dieser Suche.' }}</p>

    <section v-for="group in years" :key="group.year" class="sets-year" :aria-labelledby="`sets-${group.year}`">
      <h2 :id="`sets-${group.year}`" class="sets-year__title">{{ group.year }}</h2>
      <ul class="sets-year__list">
        <li v-for="set in group.sets" :key="set.key">
          <div v-if="!set.code" class="set-tile set-tile--waiting set-tile--upcoming" :title="`${set.name}: ${set.waiting}`">
            <span class="set-tile__symbol set-tile__symbol--none" aria-hidden="true">?</span>
            <span class="set-tile__text">
              <span class="set-tile__name">{{ set.name }}</span>
              <span class="set-tile__meta">
                <span class="set-tile__code">{{ set.unannounced ? 'Unangekündigt' : 'Kürzel folgt' }}</span>
                <span>{{ set.month }}</span>
              </span>
              <span class="set-tile__status"><span class="set-tile__waiting">{{ set.waiting }}</span></span>
            </span>
          </div>
          <a
            v-else
            :href="scryfallSetUrl(set.code)"
            target="_blank"
            rel="noopener"
            class="set-tile"
            :class="{ 'set-tile--waiting': set.waiting, 'set-tile--banned': set.banned }"
            :title="[`${set.name} auf Scryfall öffnen`, set.waiting, set.banned].filter(Boolean).join('\n')"
          >
            <span class="set-tile__symbol" :style="{ '--symbol': `url('${setSymbolUrl(set.code)}')` }" aria-hidden="true" />
            <span class="set-tile__text">
              <span class="set-tile__name">{{ set.name }}</span>
              <span class="set-tile__meta">
                <span class="set-tile__code">{{ set.code.toUpperCase() }}</span>
                <span>{{ set.month }}</span>
                <span v-if="set.core" class="set-tile__core">Core Set</span>
              </span>
              <!-- One line for both, so the fixed tile height holds: cut off with …, in full in the title. -->
              <span v-if="set.waiting || set.banned" class="set-tile__status">
                <span v-if="set.waiting" class="set-tile__waiting">{{ set.waiting }}</span>
                <template v-if="set.waiting && set.banned"> · </template>
                <span v-if="set.banned" class="set-tile__banned">{{ set.banned }}</span>
              </span>
            </span>
            <span class="set-tile__arrow" aria-hidden="true">↗</span>
          </a>
        </li>
      </ul>
    </section>
  </div>
</template>

<script setup lang="ts">
import { draftLockedSets, findDraftLockedSet } from '~/utils/leagueEvents'
import { CORE_SETS, EXPANSION_SETS, scryfallSetUrl, setSymbolUrl, STANDARD_SETS, UPCOMING_SETS } from '~/utils/standardSets'
import type { BannedSetLineage } from '~/utils/leagueSettings'

// Readable without signing in, like the rules (middleware/auth.global.ts).
definePageMeta({ public: true })
// Now and then a riddle as a missive: RIDDLES IN THE DARK (composables/unlocks/useRiddle).
useRiddle()
useHead({ title: 'Erlaubte Sets · LCL 2027' })

type Kind = 'all' | 'core' | 'expansion'

const KINDS: { id: Kind, label: string, count: number }[] = [
  { id: 'all', label: 'Alle', count: STANDARD_SETS.length },
  { id: 'core', label: 'Core Sets', count: CORE_SETS.length },
  { id: 'expansion', label: 'Expansions', count: EXPANSION_SETS.length + UPCOMING_SETS.length },
]
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']
const CORE_CODES = new Set(CORE_SETS.map((set) => set.code))

const query = ref('')
const kind = ref<Kind>('all')

const { settings, init: initLeagueSettings } = useLeagueSettings()
const now = useLeagueClock()
const lockedSets = computed(() => draftLockedSets(settings.value.dates, now.value))

/**
 * The admins' banned sets (Settings), each with the sets it belongs to on
 * Scryfall: Multiverse Legends (MUL) marks March of the Machine, Final Fantasy:
 * Through the Ages (FCA) marks Final Fantasy. A listed set banned as a whole is
 * marked too. Until the answer is in, nothing is marked.
 */
const bannedLineage = ref<BannedSetLineage[]>([])
const bannedBySet = computed(() => {
  const listed = new Set(STANDARD_SETS.map((set) => set.code))
  const bySet = new Map<string, BannedSetLineage[]>()
  for (const banned of bannedLineage.value) {
    // The nearest listed set: a promo set of a bonus sheet marks the expansion once.
    const owner = [banned.code, ...banned.parents].find((code) => listed.has(code))
    if (owner) bySet.set(owner, [...(bySet.get(owner) ?? []), banned])
  }
  return bySet
})
const bannedCount = computed(() => bannedBySet.value.size)

/** What is banned of a listed set: the whole set, or the named sheets. */
function bannedText(code: string) {
  const entries = bannedBySet.value.get(code)
  if (!entries) return ''
  if (entries.some((entry) => entry.code === code)) return 'Ganzes Set gesperrt'
  return `Gesperrt: ${entries.map((entry) => entry.name ? `${entry.name} (${entry.code.toUpperCase()})` : entry.code.toUpperCase()).join(', ')}`
}

/**
 * Newest first, as STANDARD_SETS is. The year's releases without a code yet
 * are listed too, without a link: allowed once they have their code.
 */
const sets = computed(() => [
  ...UPCOMING_SETS.map((set, index) => ({
    key: `upcoming-${index}`,
    code: '',
    name: set.name.replace('Universes Beyond (unannounced)', 'Universes-Beyond-Set'),
    released: set.released,
    core: false,
    unannounced: set.name.includes('(unannounced)'),
    month: MONTHS[Number(set.released.slice(5, 7)) - 1],
    banned: '',
    waiting: set.monthOnly
      ? `Erscheint im ${MONTHS[Number(set.released.slice(5, 7)) - 1]} ${set.released.slice(0, 4)}`
      : `Erscheint am ${germanDate(set.released)}`,
  })),
  ...STANDARD_SETS.map((set) => ({
    ...set,
    key: set.code,
    core: CORE_CODES.has(set.code),
    unannounced: false,
    month: MONTHS[Number(set.released.slice(5, 7)) - 1],
    waiting: waitingText(set.code, set.released),
    banned: bannedText(set.code),
  })),
].sort((left, right) => right.released.localeCompare(left.released)))

const years = computed(() => {
  const typed = searchKey(query.value)
  const groups: { year: string, sets: typeof sets.value }[] = []
  for (const set of sets.value) {
    if (kind.value !== 'all' && set.core !== (kind.value === 'core')) continue
    if (typed && set.code !== typed && !searchKey(set.name).includes(typed)) continue
    const year = set.released.slice(0, 4)
    if (groups.at(-1)?.year !== year) groups.push({ year, sets: [] })
    groups.at(-1)!.sets.push(set)
  }
  return groups
})

/** Why a listed set cannot be opened yet: the league's draft of it, or its release, is still to come. */
function waitingText(code: string, released: string) {
  const lock = findDraftLockedSet(lockedSets.value, code)
  if (lock) return lock.date ? `Erlaubt ab ${germanDate(lock.date)}` : 'Noch nicht freigegeben'
  return Date.parse(released) > now.value ? `Erscheint am ${germanDate(released)}` : ''
}

function germanDate(day: string) {
  return day.split('-').reverse().join('.')
}

/** Found without typing the punctuation: "urzas saga", "avatar the last". */
function searchKey(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
}

onMounted(() => {
  initLeagueSettings()
  $fetch<{ sets: BannedSetLineage[] }>('/api/banned-sets')
    .then((response) => { bannedLineage.value = response.sets ?? [] })
    .catch(() => {})
})
</script>

<style lang="scss" scoped>
.sets-note {
  max-width: 46rem;
  margin: 0 auto $spacing-6;
  color: $color-text-muted;
  font-size: $font-size-sm;
  text-align: center;

  a {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  &__banned {
    color: $color-danger;
    font-weight: $font-weight-semibold;
  }
}

.sets-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-3 $spacing-6;
  padding-bottom: $spacing-4;
  border-bottom: 1px solid rgba($color-accent, 0.18);

  &__search {
    flex: 1 1 260px;
    max-width: 420px;
    min-width: 0;
    padding: $spacing-2 $spacing-3;
    border: 1px solid rgba($color-accent, 0.28);
    border-radius: 0;
    outline: none;
    background: $color-bg-sunken;
    color: $color-text;
    font: inherit;
    font-size: $font-size-base; // smaller, and iPhones zoom in on focus
    transition: border-color $transition-fast;

    &::placeholder {
      color: $color-text-muted;
    }

    &:focus {
      border-color: $color-accent;
    }
  }

  &__kinds {
    @include sort-toggle-group;
  }

  &__kind {
    @include sort-toggle;

    &--active {
      @include sort-toggle-active;
    }
  }

  &__count {
    opacity: 0.65;
  }
}

.sets-empty:not(:empty) {
  padding: $spacing-12 0;
  color: $color-text-muted;
  text-align: center;
}

// ── A year: its number on the left, its sets on the right ─────────────────────

.sets-year {
  display: grid;
  grid-template-columns: 7rem minmax(0, 1fr);
  gap: $spacing-3 $spacing-6;
  padding: $spacing-6 0;
  border-bottom: 1px solid rgba($color-accent, 0.1);
  // Set symbols of years off the screen load once they come near it.
  content-visibility: auto;
  contain-intrinsic-size: auto 210px;

  &:last-child {
    border-bottom: 0;
  }

  &__title {
    font-family: $font-family-ornament;
    font-size: $font-size-4xl;
    font-weight: $font-weight-normal;
    line-height: 1;
    padding-top: $spacing-3;
  }

  &__list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(270px, 1fr));
    gap: $spacing-3;
    list-style: none;
  }
}

// Every tile is as tall as the tallest one can get: a name over three lines
// (Magic: The Gathering Foundations in the narrowest 270px column), the meta
// line and one status line. The name stops at three lines, meta and status at
// one, so nothing grows past it and every row lines up.
$tile-name-lines: 3;
$tile-name-line-height: 1.25;
$tile-small-line-height: 1.6;
$tile-text-gap: 2px;
$tile-height: calc(
  #{$tile-name-lines} * #{$tile-name-line-height} * #{$font-size-base}
  + 2 * #{$tile-small-line-height} * #{$font-size-xs}
  + 2 * #{$tile-text-gap}
  + 2 * #{$spacing-3}
  + 2px
);

.set-tile {
  display: flex;
  align-items: center;
  gap: $spacing-4;
  height: $tile-height;
  padding: $spacing-3 $spacing-4;
  border: 1px solid rgba($color-accent, 0.16);
  background:
    radial-gradient(90% 120% at 0% 50%, rgba($color-accent, 0.07), transparent 60%),
    linear-gradient(180deg, #14110e, #0a0908);
  color: $color-text;
  transition: border-color $transition-fast, background-color $transition-fast;

  // The symbol is a stencil for the gilt behind it; one that does not load stays invisible.
  &__symbol {
    flex: none;
    width: 2.2rem;
    height: 2.2rem;
    background: linear-gradient(160deg, $color-accent-light, $color-accent 50%, $color-accent-dark);
    -webkit-mask: var(--symbol) center / contain no-repeat;
    mask: var(--symbol) center / contain no-repeat;
    transition: transform $transition-base;
  }

  &__text {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: $tile-text-gap;
    min-width: 0;
  }

  &__name {
    display: -webkit-box;
    overflow: hidden;
    font-weight: $font-weight-semibold;
    line-height: $tile-name-line-height;
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: $tile-name-lines;
    line-clamp: $tile-name-lines;
  }

  &__meta,
  &__status {
    overflow: hidden;
    font-size: $font-size-xs;
    line-height: $tile-small-line-height;
    white-space: nowrap;
    text-overflow: ellipsis;

    // The code is set in another font: on the baseline it would make the line a pixel taller.
    > * {
      vertical-align: top;
    }
  }

  &__meta {
    color: $color-text-muted;

    > * + * {
      margin-left: $spacing-3;
    }
  }

  &__status {
    font-weight: $font-weight-semibold;
  }

  &__code {
    font-family: $font-family-ui;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.1em;
    color: $color-accent;
  }

  &__core {
    color: rgba($color-accent-light, 0.75);
  }

  &__waiting {
    color: $color-warning;
  }

  &__arrow {
    flex: none;
    color: rgba($color-text-muted, 0.55);
    font-size: $font-size-sm;
    transition: color $transition-fast;
  }

  &--waiting &__symbol {
    opacity: 0.45;
  }

  &__banned {
    color: $color-danger;
  }

  // Cards of a sheet of this set are banned (admin Settings): the tile turns red.
  &--banned {
    border-color: rgba($color-danger, 0.55);
    background:
      radial-gradient(90% 120% at 0% 50%, rgba($color-danger, 0.16), transparent 60%),
      linear-gradient(180deg, #1a0f0e, #0c0807);
  }

  &--banned &__symbol {
    background: linear-gradient(160deg, #e0605a, $color-danger 50%, #8e2a1f);
  }

  &--banned &__code {
    color: $color-danger;
  }

  &--banned:is(a):hover,
  &--banned:focus-visible {
    border-color: $color-danger;
  }

  // Not announced, or no code yet: no symbol to show, nothing on Scryfall to open.
  &__symbol--none {
    display: grid;
    place-items: center;
    background: none;
    border: 1px dashed rgba($color-accent, 0.5);
    border-radius: 50%;
    color: $color-accent;
    font-family: $font-family-ornament;
    font-size: $font-size-lg;
    -webkit-mask: none;
    mask: none;
  }

  &--upcoming {
    border-style: dashed;
  }

  &:is(a):hover,
  &:focus-visible {
    border-color: rgba($color-accent, 0.6);
    color: $color-text;
    outline: none;
  }

  &:hover &__arrow,
  &:focus-visible &__arrow {
    color: $color-accent-light;
  }

  @media (prefers-reduced-motion: no-preference) {
    &:hover &__symbol {
      transform: scale(1.1);
    }
  }
}

@media (max-width: $breakpoint-md) {
  .sets-tools__search {
    max-width: none;
  }

  .sets-year {
    grid-template-columns: minmax(0, 1fr);
    padding: $spacing-4 0;

    &__title {
      padding-top: 0;
      font-size: $font-size-2xl;
    }
  }
}
</style>
