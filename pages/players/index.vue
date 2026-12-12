<template>
  <div class="page page--players">
    <UIOrnateHeading
      tag="h1"
      eyebrow="Season 2027"
      title="Players"
      :subtitle="`${standings.length} players on the ledger, ranked by Player Rating.`"
    />

    <!-- ── Podium: top three ──────────────────────────────── -->
    <section v-if="podium.length" class="podium" aria-label="Top three players">
      <NuxtLink
        v-for="entry in podium"
        :key="entry.player.name"
        class="podium__card"
        :class="`podium__card--rank-${entry.player.rank}`"
        :to="playerRoute(entry.player.name)"
      >
        <div class="podium__portrait">
          <img
            v-if="getPortrait(entry.player.name)"
            :src="getPortrait(entry.player.name)!"
            :alt="entry.player.name"
            class="podium__portrait-img"
          />
          <span v-else class="podium__portrait-fallback">{{ initials(entry.player.name) }}</span>
        </div>
        <span class="podium__seal">{{ entry.player.rank }}</span>
        <div class="podium__body">
          <span class="podium__name">{{ entry.player.name }}</span>
          <span class="podium__rating">
            <IconsPlayerRatingIcon :size="22" />{{ Math.round(entry.player.totalScore) }}
          </span>
          <dl class="podium__stats">
            <div><dt>Games</dt><dd>{{ entry.player.gamesPlayed }}</dd></div>
            <div><dt>Win %</dt><dd>{{ winRate(entry.player) }}</dd></div>
            <div><dt>Avg</dt><dd>{{ fmt(entry.player.avgPerGame) }}</dd></div>
          </dl>
          <span v-if="entry.signature" class="podium__signature">{{ entry.signature.name }}</span>
        </div>
      </NuxtLink>
    </section>

    <!-- ── Roster ─────────────────────────────────────────── -->
    <section class="roster" aria-label="All players">
      <div class="roster__toolbar">
        <label class="roster__search">
          <span class="roster__visually-hidden">Search players</span>
          <input v-model="query" type="search" class="roster__input" placeholder="Search players or commanders…" />
        </label>
        <div class="roster__sort" role="group" aria-label="Sort players">
          <span class="roster__sort-label">Sort</span>
          <div class="roster__sort-options">
            <button
              v-for="option in sortOptions"
              :key="option.key"
              type="button"
              class="roster__sort-option"
              :class="{ 'roster__sort-option--active': sortKey === option.key }"
              :aria-pressed="sortKey === option.key"
              @click="sortKey = option.key"
            >
              {{ option.label }}
            </button>
          </div>
        </div>
      </div>

      <div class="roster__table" role="table" aria-label="Player roster">
        <div class="roster__row roster__row--head" role="row">
          <span role="columnheader">#</span>
          <span role="columnheader">Player</span>
          <span role="columnheader">Rating</span>
          <span role="columnheader" class="roster__col--num">Games</span>
          <span role="columnheader" class="roster__col--num">Win %</span>
          <span role="columnheader" class="roster__col--num roster__col--wide">Avg / game</span>
          <span role="columnheader" class="roster__col--wide">Signature commander</span>
          <span role="columnheader" class="roster__col--num roster__col--wide">L-Pts</span>
        </div>

        <NuxtLink
          v-for="row in rows"
          :key="row.player.name"
          class="roster__row"
          :class="{ 'roster__row--podium': row.player.rank <= 3 }"
          role="row"
          :to="playerRoute(row.player.name)"
        >
          <span class="roster__rank" :class="`roster__rank--${row.player.rank}`" role="cell">{{ row.player.rank }}</span>

          <span class="roster__player" role="cell">
            <PlayersPlayerPortrait
              :name="row.player.name"
              :src="getPortrait(row.player.name)"
              :size="40"
              :tone="rankTone(row.player.rank)"
            />
            <span class="roster__identity">
              <span class="roster__name">{{ row.player.name }}</span>
              <span v-if="row.signal" class="roster__signal" :title="row.signal.summary">{{ row.signal.title }}</span>
              <span v-else-if="row.player.provisional" class="roster__signal roster__signal--muted">Provisional</span>
            </span>
          </span>

          <span class="roster__rating" role="cell">
            <span class="roster__rating-value"><IconsPlayerRatingIcon :size="18" />{{ Math.round(row.player.totalScore) }}</span>
            <span class="roster__rating-bar" aria-hidden="true">
              <span :style="{ width: `${row.ratingShare}%` }" />
            </span>
          </span>

          <span class="roster__col--num" role="cell">{{ row.player.gamesPlayed }}</span>
          <span class="roster__col--num" role="cell">{{ winRate(row.player) }}%</span>
          <span class="roster__col--num roster__col--wide roster__muted" role="cell">{{ fmt(row.player.avgPerGame) }}</span>

          <span class="roster__commander roster__col--wide" role="cell">
            <template v-if="row.signature">
              <img
                v-if="getCachedCommanderImage(row.signature.name, 'art_crop')"
                :src="getCachedCommanderImage(row.signature.name, 'art_crop')!"
                alt=""
                class="roster__commander-art"
              />
              <span v-else class="roster__commander-art roster__commander-art--empty" />
              <span class="roster__commander-text">
                <span class="roster__commander-name">{{ row.signature.name }}</span>
                <span class="roster__muted">{{ row.signature.plays }} games</span>
              </span>
            </template>
            <span v-else class="roster__muted">—</span>
          </span>

          <span class="roster__col--num roster__col--wide roster__lp" role="cell">{{ row.player.totalLPoints ? fmtLooster(row.player.totalLPoints) : '—' }}</span>
        </NuxtLink>

        <p v-if="rows.length === 0" class="roster__empty">No players match “{{ query }}”.</p>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { formatLoosterPoints } from '~/utils/loosterPoints'
import { getFeaturedPlayers, type FeaturedPlayerCandidate } from '~/utils/featuredPlayer'
import { compareGamesChronological, type LeagueStanding } from '~/composables/useLeagueState'

const { standings, gameRecords, games } = useLeagueState()
const { preloadCommanderImages, getCachedCommanderImage } = useImageCache()

// ── Portrait images ────────────────────────────────────────────────────────────

const portraitModules = import.meta.glob('../../assets/img/*.png', { eager: true, import: 'default' }) as Record<string, string>

const portraits = Object.fromEntries(
  Object.entries(portraitModules).map(([path, url]) => {
    const name = path.split('/').pop()?.replace(/\.png$/i, '').toLowerCase() ?? ''
    return [name, url]
  }),
)

function getPortrait(playerName: string): string | null {
  return portraits[playerName.toLowerCase()] ?? null
}

function rankTone(rank: number): 'gold' | 'silver' | 'bronze' | 'default' {
  return rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : 'default'
}

function initials(playerName: string) {
  return playerName.slice(0, 2).toUpperCase()
}

function playerRoute(playerName: string) {
  return `/players/${encodeURIComponent(playerName)}`
}

// ── Featured signals (one per player where data is sufficient) ─────────────────

const chronologicalGames = computed(() => [...games.value].sort(compareGamesChronological))
const gameOrderMap = computed(() =>
  new Map(chronologicalGames.value.map((game, index) => [game.gameId, index])),
)

const featuredMap = computed((): Map<string, FeaturedPlayerCandidate> => {
  const candidates = getFeaturedPlayers(gameRecords.value, gameOrderMap.value)
  return new Map(candidates.map((candidate) => [candidate.name, candidate]))
})

// ── Signature commander (most played) ──────────────────────────────────────────

const signatureByPlayer = computed(() => {
  const result = new Map<string, { name: string, plays: number }>()
  for (const player of standings.value) {
    const counts = new Map<string, number>()
    for (const record of Object.values(gameRecords.value[player.name] ?? {})) {
      counts.set(record.commander, (counts.get(record.commander) ?? 0) + 1)
    }
    const top = [...counts.entries()].sort((left, right) => right[1] - left[1])[0]
    if (top) result.set(player.name, { name: top[0], plays: top[1] })
  }
  return result
})

watch(
  signatureByPlayer,
  (signatures) => {
    const names = [...new Set([...signatures.values()].map((entry) => entry.name))]
    if (names.length) void preloadCommanderImages(names, ['art_crop'])
  },
  { immediate: true },
)

// ── Podium & roster ────────────────────────────────────────────────────────────

const podium = computed(() => {
  const top = [...standings.value]
    .filter((player) => player.rank <= 3)
    .sort((left, right) => left.rank - right.rank)
    .slice(0, 3)
  // Visual order 2 · 1 · 3 so the leader stands in the middle.
  const ordered = top.length === 3 ? [top[1], top[0], top[2]] : top
  return ordered.map((player) => ({ player, signature: signatureByPlayer.value.get(player.name) ?? null }))
})

type SortKey = 'rank' | 'games' | 'winRate' | 'avg' | 'name'

const sortOptions: Array<{ key: SortKey, label: string }> = [
  { key: 'rank', label: 'Rank' },
  { key: 'games', label: 'Games' },
  { key: 'winRate', label: 'Win %' },
  { key: 'avg', label: 'Avg' },
  { key: 'name', label: 'Name' },
]

const query = ref('')
const sortKey = ref<SortKey>('rank')

const maxRating = computed(() => Math.max(1, ...standings.value.map((player) => player.totalScore)))

function winRate(player: Pick<LeagueStanding, 'gamesPlayed' | 'baseWins'>): number {
  return player.gamesPlayed > 0 ? Math.round((player.baseWins / player.gamesPlayed) * 100) : 0
}

const rows = computed(() => {
  const needle = query.value.trim().toLowerCase()
  const entries = standings.value
    .map((player) => ({
      player,
      signal: featuredMap.value.get(player.name) ?? null,
      signature: signatureByPlayer.value.get(player.name) ?? null,
      ratingShare: Math.max(2, Math.round((player.totalScore / maxRating.value) * 100)),
    }))
    .filter((entry) => !needle
      || entry.player.name.toLowerCase().includes(needle)
      || (entry.signature?.name.toLowerCase().includes(needle) ?? false))

  const byRank = (left: typeof entries[number], right: typeof entries[number]) => left.player.rank - right.player.rank
  return entries.sort((left, right) => {
    switch (sortKey.value) {
      case 'games': return right.player.gamesPlayed - left.player.gamesPlayed || byRank(left, right)
      case 'winRate': return winRate(right.player) - winRate(left.player) || byRank(left, right)
      case 'avg': return right.player.avgPerGame - left.player.avgPerGame || byRank(left, right)
      case 'name': return left.player.name.localeCompare(right.player.name)
      default: return byRank(left, right)
    }
  })
})

function fmt(n: number): string {
  if (!Number.isFinite(n) || n === 0) return '0'
  return n % 1 === 0 ? String(n) : n.toFixed(2).replace(/\.?0+$/, '')
}

function fmtLooster(n: number): string {
  return formatLoosterPoints(n)
}
</script>

<style lang="scss" scoped>
// ── Podium ────────────────────────────────────────────────────────────────────

.podium {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: end;
  gap: $spacing-4;
  max-width: 980px;
  margin: 0 auto $spacing-12;

  &__card {
    --metal: #{$color-accent};
    --metal-dark: #{$color-accent-dark};

    position: relative;
    display: flex;
    flex-direction: column;
    background: #050404;
    color: $color-text;
    text-decoration: none;
    box-shadow: 0 20px 40px -18px rgba(0, 0, 0, 0.95);
    transition: transform $transition-base, border-color $transition-base;

    &:hover {
      transform: translateY(-4px);
      border-color: var(--metal);
    }

    &::before {
      content: '';
      position: absolute;
      top: -1px;
      left: -1px;
      right: -1px;
      height: 3px;
      z-index: 2;
      background: linear-gradient(90deg, var(--metal-dark), var(--metal) 50%, var(--metal-dark));
    }

    &--rank-1 {
      --metal: #f3cd8a;
      --metal-dark: #8a6a28;

      .podium__portrait {
        aspect-ratio: 4 / 4.4;
      }
    }

    &--rank-2 {
      --metal: #e6e8ec;
      --metal-dark: #6d7076;
    }

    &--rank-3 {
      --metal: #e9a774;
      --metal-dark: #6b3c1d;
    }
  }

  &__portrait {
    position: relative;
    aspect-ratio: 4 / 3.6;
    overflow: hidden;

    &::after {
      content: '';
      position: absolute;
      inset: 0;
      background: linear-gradient(180deg, transparent 45%, rgba(5, 4, 4, 0.95) 100%);
    }
  }

  &__portrait-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center top;
    filter: saturate(0.9) contrast(1.05);
  }

  &__portrait-fallback {
    display: grid;
    place-items: center;
    height: 100%;
    background: linear-gradient(160deg, #1a1714, #080707);
    font-family: $font-family-display;
    font-size: 3rem;
    color: var(--metal);
  }

  &__seal {
    position: absolute;
    top: $spacing-3;
    left: $spacing-3;
    z-index: 2;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    background: linear-gradient(135deg, var(--metal), var(--metal-dark));
    color: #0b0907;
    font-family: $font-family-display;
    font-weight: $font-weight-bold;
    clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
  }

  &__body {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    margin-top: -2.2rem;
    padding: 0 $spacing-3 $spacing-4;
    text-align: center;
  }

  &__name {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: $font-family-display;
    font-size: 1.3rem;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #f6eddc;
  }

  &__rating {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-family: $font-family-display;
    font-size: 1.9rem;
    font-weight: $font-weight-semibold;
    line-height: 1;
    color: var(--metal);
  }

  &__stats {
    display: flex;
    gap: 1px;
    margin-top: $spacing-2;
    background: $border-color;

    > div {
      min-width: 4.2rem;
      padding: 4px 8px;
      background: #070606;
    }

    dt {
      @include ui-label(0.58rem);
      color: $color-text-muted;
    }

    dd {
      font-family: $font-family-ui;
      font-size: $font-size-sm;
      font-weight: $font-weight-semibold;
    }
  }

  &__signature {
    max-width: 100%;
    margin-top: $spacing-1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: $font-size-xs;
    color: $color-text-muted;
  }
}

// ── Roster ────────────────────────────────────────────────────────────────────

$roster-columns: 3rem minmax(14rem, 1.6fr) minmax(9rem, 1fr) 4.5rem 4.5rem 5.5rem minmax(14rem, 1.4fr) 5rem;

.roster {
  &__toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: $spacing-3;
    margin-bottom: $spacing-3;
  }

  &__search {
    flex: 0 1 22rem;
  }

  &__input {
    width: 100%;
    padding: 8px 12px;
    border: 1px solid $border-color-strong;
    border-radius: $border-radius-sm;
    background: rgba(3, 3, 3, 0.85);
    color: $color-text;
    font: inherit;
    font-size: $font-size-sm;

    &:focus {
      outline: none;
      border-color: $color-accent;
    }
  }

  &__sort {
    display: inline-flex;
    align-items: center;
    gap: $spacing-2;
  }

  &__sort-label {
    @include ui-label(0.66rem);
    color: $color-text-muted;
  }

  &__sort-options {
    @include sort-toggle-group;
  }

  &__sort-option {
    @include sort-toggle;

    &--active {
      @include sort-toggle-active;
    }
  }

  // Same table treatment as the dashboard standings.
  &__table {
    background: $color-bg-card;
    box-shadow: $shadow-lg;
  }

  &__row {
    display: grid;
    grid-template-columns: $roster-columns;
    align-items: center;
    gap: $spacing-3;
    min-height: 56px;
    padding: 6px $spacing-4;
    border-bottom: 1px solid rgba($border-color, 0.7);
    color: $color-text;
    text-decoration: none;
    transition: background $transition-fast;

    &:last-child {
      border-bottom: 0;
    }

    &:hover:not(&--head) {
      background: linear-gradient(90deg, rgba($color-accent, 0.08), rgba($color-accent, 0.01));

      .roster__name {
        color: $color-accent-light;
      }
    }

    &--head {
      min-height: 0;
      padding-block: $spacing-2;
      background: rgba(3, 3, 3, 0.7);
      @include ui-label(0.66rem);
      color: $color-text-muted;

      > :first-child {
        text-align: center;
      }
    }

  }

  &__col--num {
    text-align: center;
    font-variant-numeric: tabular-nums;
  }

  &__rank {
    font-family: $font-family-display;
    font-size: 1.05rem;
    font-weight: $font-weight-semibold;
    font-variant-numeric: tabular-nums;
    text-align: center;
    color: $color-text-muted;

    &--1 { color: #f3cd8a; }
    &--2 { color: #e6e8ec; }
    &--3 { color: #e9a774; }
  }

  &__player {
    display: flex;
    align-items: center;
    gap: $spacing-3;
    min-width: 0;
  }

  &__identity {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  &__name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: $font-family-display;
    font-size: 1rem;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    transition: color $transition-fast;
  }

  &__signal {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: $font-size-xs;
    color: $color-primary-light;

    &--muted {
      color: $color-warning;
    }
  }

  &__rating {
    display: flex;
    align-items: center;
    gap: $spacing-2;
  }

  &__rating-value {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 4.4rem;
    font-family: $font-family-display;
    font-size: 1.1rem;
    font-weight: $font-weight-semibold;
    color: $color-accent;
    font-variant-numeric: tabular-nums;
  }

  &__rating-bar {
    flex: 1;
    height: 4px;
    background: rgba($color-accent, 0.1);

    span {
      display: block;
      height: 100%;
      background: linear-gradient(90deg, $color-accent-dark, $color-accent);
    }
  }

  &__commander {
    display: flex;
    align-items: center;
    gap: $spacing-2;
    min-width: 0;
  }

  &__commander-art {
    flex: 0 0 58px;
    width: 58px;
    height: 40px;
    object-fit: cover;

    &--empty {
      display: block;
      background: #0d0b0a;
    }
  }

  &__commander-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
    font-size: $font-size-xs;
  }

  &__commander-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: $font-size-sm;
    color: $color-text;
  }

  &__muted {
    color: $color-text-muted;
  }

  &__lp {
    color: $color-primary-light;
  }

  &__empty {
    padding: $spacing-6;
    text-align: center;
    color: $color-text-muted;
  }

  &__visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
}

@media (max-width: 1100px) {
  .roster__row {
    grid-template-columns: 2.5rem minmax(12rem, 1.6fr) minmax(8rem, 1fr) 4rem 4rem;
  }

  .roster__col--wide {
    display: none;
  }
}

@media (max-width: $breakpoint-md) {
  .podium {
    grid-template-columns: 1fr;
    max-width: 360px;

    &__card--rank-1 {
      order: -1;
    }
  }

  .roster__row {
    grid-template-columns: 2rem minmax(0, 1fr) 5.5rem 3.5rem;
    gap: $spacing-2;
    padding-inline: $spacing-3;

    > :nth-child(5) {
      display: none;
    }
  }

  .roster__rating-bar {
    display: none;
  }
}
</style>
