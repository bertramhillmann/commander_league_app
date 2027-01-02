<template>
  <div class="page page--unlocks">
    <UIOrnateHeading tag="h1" eyebrow="Season 2027" title="Unlocks" :subtitle="subtitle" />

    <section class="unlocks" aria-labelledby="unlocks-title">
      <header class="unlocks__head">
        <h2 id="unlocks-title" class="unlocks__title">
          Player icons
          <span class="unlocks__count">{{ foundCount }} / {{ FINDABLE_IDS.length }}</span>
        </h2>
        <div class="unlocks__toggle" role="group" aria-label="Show">
          <button
            v-for="option in SHOW_OPTIONS"
            :key="option.value"
            type="button"
            class="unlocks__toggle-option"
            :class="{ 'unlocks__toggle-option--on': show === option.value }"
            :aria-pressed="show === option.value"
            @click="show = option.value"
          >
            {{ option.label }}
          </button>
        </div>
      </header>

      <p v-if="error" class="unlocks__error" role="alert">{{ error }}</p>

      <ol class="unlocks__grid">
        <li
          v-for="entry in shown"
          :key="entry.id"
          class="unlock"
          :class="{ 'unlock--found': entry.found, 'unlock--mine': entry.mine }"
        >
          <span class="unlock__number">#{{ entry.number }}</span>
          <template v-if="entry.found">
            <PlayersPlayerPortrait :name="entry.ownerName" :src="entry.url" :size="64" :tone="entry.mine ? 'gold' : 'default'" alt="" />
            <h3 class="unlock__label">{{ entry.label }}</h3>
            <p class="unlock__how">{{ entry.how }}</p>
            <p class="unlock__finder">
              <span class="unlock__finder-label">{{ entry.mine ? 'Found by you' : 'Found by' }}</span>
              <NuxtLink v-if="!entry.mine" :to="playerRoute(entry.ownerName)" class="unlock__finder-name">{{ displayName(entry.ownerName) }}</NuxtLink>
              <time v-if="entry.unlockedAt" class="unlock__date" :datetime="entry.unlockedAt">{{ formatMoment(entry.unlockedAt) }}</time>
            </p>
          </template>
          <template v-else>
            <span class="unlock__secret" aria-hidden="true"><span>?</span></span>
            <h3 class="unlock__label unlock__label--secret">???</h3>
            <p class="unlock__how unlock__how--secret">Still hidden somewhere in the league.</p>
          </template>
        </li>
      </ol>
      <p v-if="!shown.length && !pending" class="unlocks__empty">
        {{ show === 'hidden' ? 'Every icon has been found.' : 'Nobody has found an icon yet.' }}
      </p>
    </section>
  </div>
</template>

<script setup lang="ts">
import { FINDABLE_IDS, unlockNumber, type FoundUnlock } from '~/utils/unlocks'
import { LEAGUE_TIME_ZONE } from '~/utils/timeZone'
import { formatPlayerName } from '~/utils/playerNames'
import { iconUrl } from '~/composables/usePlayerIcons'
import { loadUnlockTexts, unlockHow, unlockLabel } from '~/composables/unlocks/useUnlockTexts'

useHead({ title: 'Unlocks' })
// Titles and subtitles as edited on /admin/unlocks.
onMounted(() => void loadUnlockTexts())

// Every unlock, in number order (its place in the registry, from 1). Only the found ones are
// named: the server never sends who or what for the others, and the page shows them as ???.
const { owned, found: foundIds } = useUnlocks()
const { displayName } = usePlayerNames()

const SHOW_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'found', label: 'Found' },
  { value: 'hidden', label: 'Hidden' },
] as const
const show = ref<typeof SHOW_OPTIONS[number]['value']>('all')

const { data, pending, error: fetchError, refresh } = await useFetch<FoundUnlock[]>('/api/unlocks/found', { default: () => [] })
const error = computed(() => (fetchError.value ? 'Could not load the unlocks. Please try again.' : ''))

// Somebody found one while the page is open (realtime unlock.found): load the list again.
watch(() => foundIds.value.length, () => void refresh())

const byId = computed(() => new Map((data.value ?? []).map(entry => [entry.id, entry])))

// By their number (utils/unlocks `unlockNumber`, as in the picker): fixed numbers (0, 301) in their place,
// placeholders left out.
const entries = computed(() => [...FINDABLE_IDS].sort((a, b) => unlockNumber(a) - unlockNumber(b)).map((id) => {
  const found = byId.value.get(id)
  if (!found) return { id, number: unlockNumber(id), found: false as const, mine: false }
  return {
    id,
    number: unlockNumber(id),
    found: true as const,
    mine: owned.value.includes(id),
    label: unlockLabel(id),
    how: unlockHow(id),
    url: iconUrl(id),
    ownerName: found.ownerName,
    unlockedAt: found.unlockedAt,
  }
}))

const foundCount = computed(() => entries.value.filter(entry => entry.found).length)
const shown = computed(() => entries.value.filter(entry =>
  show.value === 'all' || (show.value === 'found' ? entry.found : !entry.found)))

const subtitle = computed(() => {
  const mine = owned.value.length
  return `${foundCount.value} of ${FINDABLE_IDS.length} icons found in the league. ${mine ? `${mine} of them ${mine === 1 ? 'is' : 'are'} yours.` : 'None of them is yours yet.'}`
})

const momentFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: LEAGUE_TIME_ZONE,
})
const formatMoment = (value: string) => momentFormat.format(new Date(value))

const playerRoute = (name: string) => `/players/${encodeURIComponent(formatPlayerName(name))}`
</script>

<style lang="scss" scoped>
.unlocks {
  max-width: 1100px;
  margin: 0 auto $spacing-12;
}

.unlocks__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: $spacing-3;
  margin-bottom: $spacing-6;
  padding-bottom: $spacing-2;
  border-bottom: 1px solid rgba($color-accent, 0.18);
}

.unlocks__title {
  display: flex;
  align-items: baseline;
  gap: $spacing-2;
  font-family: $font-family-ornament;
  font-size: $font-size-2xl;
  font-weight: normal;
  color: $color-text;
}

.unlocks__count {
  @include ui-label(0.72rem);
  letter-spacing: 0.14em;
  color: $color-accent;
}

.unlocks__toggle {
  display: inline-flex;
  border: 1px solid rgba($color-accent, 0.28);
}

.unlocks__toggle-option {
  padding: 6px 14px;
  border: 0;
  background: none;
  @include ui-label(0.62rem);
  letter-spacing: 0.14em;
  color: $color-text-muted;
  cursor: pointer;
  transition: color $transition-fast, background $transition-fast;

  & + & {
    border-left: 1px solid rgba($color-accent, 0.18);
  }

  &:hover,
  &:focus-visible {
    color: $color-text;
  }

  &--on {
    background: rgba($color-accent, 0.12);
    color: $color-accent-light;
  }
}

.unlocks__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
  gap: $spacing-4;
  margin: 0;
  padding: 0;
  list-style: none;
}

// ── One unlock ───────────────────────────────────────────────────────────────

.unlock {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-2;
  padding: $spacing-6 $spacing-4 $spacing-4;
  border: 1px solid rgba(255, 255, 255, 0.06);
  background: linear-gradient(180deg, #100e0c, #0a0908);
  text-align: center;

  &--found {
    border-color: rgba($color-accent, 0.28);
    background:
      radial-gradient(100% 55% at 50% 0%, rgba($color-accent, 0.1), transparent 70%),
      linear-gradient(180deg, #15120f, #0a0908);
  }

  &--mine {
    border-color: rgba($color-accent, 0.6);
    box-shadow: inset 0 0 0 3px rgba(10, 9, 8, 0.9), inset 0 0 0 4px rgba($color-accent, 0.18);
  }
}

.unlock__number {
  position: absolute;
  top: $spacing-2;
  left: $spacing-3;
  font-family: $font-family-ui;
  font-size: $font-size-xs;
  font-variant-numeric: tabular-nums;
  color: $color-text-muted;

  .unlock--found & {
    color: $color-accent;
  }
}

// The hidden ones: an empty diamond with a question mark, the size of a portrait.
.unlock__secret {
  display: grid;
  place-items: center;
  width: 45px;
  height: 45px;
  margin: 9px;
  border: 1px dashed rgba(255, 255, 255, 0.18);
  color: rgba(255, 255, 255, 0.28);
  font-family: $font-family-ornament;
  font-size: 1.4rem;
  transform: rotate(45deg);

  > span {
    transform: rotate(-45deg);
  }
}

.unlock__label {
  margin: $spacing-1 0 0;
  @include ui-label(0.72rem);
  letter-spacing: 0.12em;
  line-height: 1.4;
  color: $color-accent-light;
  overflow-wrap: anywhere;

  &--secret {
    color: rgba(255, 255, 255, 0.3);
    letter-spacing: 0.3em;
  }
}

.unlock__how {
  margin: 0;
  font-size: $font-size-sm;
  line-height: 1.5;
  color: $color-text-muted;

  &--secret {
    color: rgba(255, 255, 255, 0.22);
    font-style: italic;
  }
}

.unlock__finder {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: baseline;
  gap: 2px $spacing-2;
  margin: auto 0 0;
  padding-top: $spacing-3;
  width: 100%;
  border-top: 1px solid rgba($color-accent, 0.14);
  font-size: $font-size-xs;
  color: $color-text-muted;
}

.unlock__finder-label {
  @include ui-label(0.6rem);
  letter-spacing: 0.14em;

  .unlock--mine & {
    color: $color-accent;
  }
}

.unlock__finder-name {
  color: $color-text;
  font-weight: $font-weight-semibold;
  text-decoration: none;

  &:hover,
  &:focus-visible {
    color: $color-accent-light;
    text-decoration: underline;
  }
}

.unlock__date {
  flex-basis: 100%;
  font-variant-numeric: tabular-nums;
}

.unlocks__empty,
.unlocks__error {
  margin: $spacing-6 0;
  text-align: center;
  font-size: $font-size-sm;
  color: $color-text-muted;
}

.unlocks__error {
  color: #e06a5c;
}

@media (max-width: 640px) {
  .page--unlocks {
    padding: $spacing-4;
  }
}
</style>
