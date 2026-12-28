<template>
  <div class="pairings">
    <div class="pairings__head">
      <div>
        <p class="pairings__subtitle">Sorted by current commander MMR by default, with optional player filtering.</p>
      </div>

      <label class="pairings__filter">
        <span class="pairings__filter-label">Player</span>
        <select v-model="selectedPlayerFilter" class="pairings__filter-select">
          <option value="">All Players</option>
          <option v-for="playerName in availablePlayers" :key="playerName" :value="playerName">
            {{ displayName(playerName) }}
          </option>
        </select>
      </label>
    </div>

    <UITableScroll label="Commanders">
      <table class="standings">
        <thead>
          <tr>
            <th class="standings__th standings__th--rank">#</th>
            <th class="standings__th standings__th--name standings__th--player">Player</th>
            <th class="standings__th standings__th--name standings__th--commander">Commander</th>
            <th class="standings__th standings__th--num">
              <button type="button" class="standings__sort-button standings__sort-button--num" @click="toggleSort('commanderMMR')">
                <span>MMR</span>
                <span class="standings__sort-indicator">{{ sortIndicator('commanderMMR') }}</span>
              </button>
            </th>
            <th class="standings__th standings__th--num">
              <button type="button" class="standings__sort-button standings__sort-button--num" @click="toggleSort('peakCommanderMMR')">
                <span class="th-long">Peak MMR</span><span class="th-short">Peak</span>
                <span class="standings__sort-indicator">{{ sortIndicator('peakCommanderMMR') }}</span>
              </button>
            </th>
            <th class="standings__th standings__th--num">
              <button type="button" class="standings__sort-button standings__sort-button--num" @click="toggleSort('totalPoints')">
                <span>Points</span>
                <span class="standings__sort-indicator">{{ sortIndicator('totalPoints') }}</span>
              </button>
            </th>
            <th class="standings__th standings__th--num">
              <button type="button" class="standings__sort-button standings__sort-button--num" @click="toggleSort('gamesPlayed')">
                <span>Games</span>
                <span class="standings__sort-indicator">{{ sortIndicator('gamesPlayed') }}</span>
              </button>
            </th>
            <th class="standings__th standings__th--num">
              <button type="button" class="standings__sort-button standings__sort-button--num" @click="toggleSort('totalLosses')">
                <span>Losses</span>
                <span class="standings__sort-indicator">{{ sortIndicator('totalLosses') }}</span>
              </button>
            </th>
            <th class="standings__th standings__th--num">
              <button type="button" class="standings__sort-button standings__sort-button--num" @click="toggleSort('winRate')">
                <span>Win %</span>
                <span class="standings__sort-indicator">{{ sortIndicator('winRate') }}</span>
              </button>
            </th>
            <th class="standings__th standings__th--num">
              <button type="button" class="standings__sort-button standings__sort-button--num" @click="toggleSort('avgPerGame')">
                <span class="th-long">Avg / Game</span><span class="th-short">Avg</span>
                <span class="standings__sort-indicator">{{ sortIndicator('avgPerGame') }}</span>
              </button>
            </th>
            <th class="standings__th standings__th--num">
              <button type="button" class="standings__sort-button standings__sort-button--num" @click="toggleSort('totalLPoints')">
                <span class="th-long">L-Points</span><span class="th-short">L-Pts</span>
                <span class="standings__sort-indicator">{{ sortIndicator('totalLPoints') }}</span>
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in paginatedTable"
            :key="row.key"
            class="standings__row"
            :class="{
              'standings__row--self': row.playerName === loggedInPlayerName,
              'standings__row--top1': row.rank === 1,
              'standings__row--top2': row.rank === 2,
              'standings__row--top3': row.rank === 3
            }"
          >
            <td class="standings__td standings__td--rank">
              <span class="standings__rank" :class="`standings__rank--${row.rank}`">
                {{ row.rank }}
              </span>
            </td>
            <td class="standings__td standings__td--name standings__td--player">
              <div class="standings__pairing-name">
                <PlayersPlayerPortrait :name="row.playerName" :size="34" :tone="rankTone(row.rank)" />
                <NuxtLink class="standings__player-link" :to="`/players/${encodeURIComponent(row.playerName)}`">{{ displayName(row.playerName) }}</NuxtLink>
              </div>
            </td>
            <td class="standings__td standings__td--name standings__td--commander">
              <div class="standings__pairing-name">
                <span class="standings__tier-slot">
                  <IconsTierIcon v-if="row.commanderTier" :tier="row.commanderTier" :size="18" />
                </span>
                <img
                  loading="lazy"
                  decoding="async"
                  v-if="commanderArtUrls.get(row.commanderName)"
                  :src="commanderArtUrls.get(row.commanderName)"
                  :alt="row.commanderName"
                  class="standings__commander-art"
                >
                <span v-else class="standings__commander-art standings__commander-art--fallback" />
                <span class="standings__pairing-text">
                  <NuxtLink
                    class="standings__commander-name"
                    :to="`/commanders/${encodeURIComponent(row.commanderName)}`"
                    @mouseenter="onCommanderEnter(row.playerName, row.commanderName, $event)"
                    @mousemove="onMouseMove($event)"
                    @mouseleave="onCommanderLeave"
                  >
                    {{ row.commanderName }}
                  </NuxtLink>
                  <!-- Narrow screens: in place of the player column. -->
                  <NuxtLink class="standings__pairing-player" :to="`/players/${encodeURIComponent(row.playerName)}`">{{ displayName(row.playerName) }}</NuxtLink>
                </span>
              </div>
            </td>
            <td class="standings__td standings__td--num standings__td--mmr">
              <span class="standings__mmr-cell">
                <IconsMmrIcon :size="11" />
                {{ fmt(row.commanderMMR) }}
              </span>
            </td>
            <td class="standings__td standings__td--num standings__td--mmr">
              <span class="standings__mmr-cell">
                <IconsMmrIcon :size="11" />
                {{ fmt(row.peakCommanderMMR) }}
              </span>
            </td>
            <td class="standings__td standings__td--num">{{ fmt(row.totalPoints) }}</td>
            <td class="standings__td standings__td--num">{{ row.gamesPlayed }}</td>
            <td class="standings__td standings__td--num">{{ row.totalLosses }}</td>
            <td class="standings__td standings__td--num">{{ row.winRate }}%</td>
            <td class="standings__td standings__td--num">{{ formatAveragePoints(row.avgPerGame) }}</td>
            <td class="standings__td standings__td--num standings__td--lp"><IconsLPointIcon :size="11" />{{ fmtLooster(row.totalLPoints) }}</td>
          </tr>
        </tbody>
      </table>
    </UITableScroll>

    <div v-if="totalPages > 1" class="pairings__pagination">
      <div class="pairings__pagination-bar">
        <button
          type="button"
          class="pairings__page-btn pairings__page-btn--nav"
          :disabled="currentPage === 1"
          @click="currentPage--"
        >← Prev</button>

        <template v-for="(p, i) in pageNumbers" :key="i">
          <span v-if="typeof p !== 'number'" class="pairings__page-ellipsis">{{ p }}</span>
          <button
            v-else
            type="button"
            class="pairings__page-btn"
            :class="{ 'pairings__page-btn--active': p === currentPage }"
            @click="currentPage = p"
          >{{ p }}</button>
        </template>

        <button
          type="button"
          class="pairings__page-btn pairings__page-btn--nav"
          :disabled="currentPage === totalPages"
          @click="currentPage++"
        >Next →</button>
      </div>
      <div class="pairings__page-count">
        {{ (currentPage - 1) * PAGE_SIZE + 1 }}–{{ Math.min(currentPage * PAGE_SIZE, pairingTable.length) }} / {{ pairingTable.length }}
      </div>
    </div>

    <Teleport to="body">
      <div v-if="hover.visible" class="floating-panel" :style="{ top: `${hover.y}px`, left: `${hover.x}px` }">
        <GamesCommanderMetaInformation :player-name="hover.playerName" :commander-name="hover.commanderName" />
      </div>
    </Teleport>

  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useImageCache } from '~/composables/useImageCache'
import { getPlayerCommanderMetrics } from '~/composables/useLeagueState'
import { getCommanderTierFromMMR, type CommanderMMRTier } from '~/composables/useCommanderMMR'
import { formatAveragePoints } from '~/utils/averagePoints'
import { formatLoosterPoints } from '~/utils/loosterPoints'
import { formatPlayerName } from '~/utils/playerNames'

const { displayName } = usePlayerNames()

const { gameRecords, isDormant } = useLeagueState()
const { user } = useAuth()
const { preloadCommanderImages, getCachedCommanderImage } = useImageCache()
const loggedInPlayerName = computed(() => (user.value ? formatPlayerName(user.value) : ''))

type SortKey =
  | 'commanderMMR'
  | 'peakCommanderMMR'
  | 'totalPoints'
  | 'gamesPlayed'
  | 'totalLosses'
  | 'winRate'
  | 'avgPerGame'
  | 'totalLPoints'

const sortKey = ref<SortKey>('commanderMMR')
const sortDirection = ref<'desc' | 'asc'>('desc')
const currentPage = ref(1)
const PAGE_SIZE = 15
const selectedPlayerFilter = ref('')
const commanderArtUrls = ref(new Map<string, string>())

const availablePlayers = computed(() =>
  Object.keys(gameRecords.value)
    .filter((playerName) => !isDormant(playerName))
    .sort((a, b) => a.localeCompare(b)),
)

function playerCommanderMmr(playerName: string, commanderName: string) {
  const records = Object.values(gameRecords.value[playerName] ?? {})
    .filter((record) => record.commander === commanderName)
  return records.at(-1)?.commanderMMRAfter ?? 0
}

function playerCommanderPeakMmr(playerName: string, commanderName: string) {
  const records = Object.values(gameRecords.value[playerName] ?? {})
    .filter((record) => record.commander === commanderName)

  return records.reduce((peak, record) =>
    Math.max(peak, record.commanderMMRBefore ?? 0, record.commanderMMRAfter ?? 0),
  0)
}

function playerCommanderTier(playerName: string, commanderName: string): CommanderMMRTier | null {
  const mmr = playerCommanderMmr(playerName, commanderName)
  return mmr > 0 ? getCommanderTierFromMMR(mmr) : null
}

const pairingTable = computed(() => {
  const rows = Object.entries(gameRecords.value).flatMap(([playerName, recordsMap]) => {
    if (selectedPlayerFilter.value && playerName !== selectedPlayerFilter.value) return []
    if (isDormant(playerName)) return []
    const byCommander = new Set(Object.values(recordsMap).map((record) => record.commander))

    return Array.from(byCommander).flatMap((commanderName) => {
      const metrics = getPlayerCommanderMetrics(playerName, commanderName, gameRecords.value)
      if (!metrics) return []

      return {
        key: `${playerName}::${commanderName}`,
        playerName,
        commanderName,
        commanderMMR: playerCommanderMmr(playerName, commanderName),
        peakCommanderMMR: playerCommanderPeakMmr(playerName, commanderName),
        commanderTier: playerCommanderTier(playerName, commanderName),
        totalPoints: metrics.totalFinalPoints,
        gamesPlayed: metrics.plays,
        totalLosses: metrics.totalLosses,
        winRate: metrics.winRate,
        avgPerGame: metrics.plays > 0 ? r3(metrics.totalFinalPoints / metrics.plays) : 0,
        totalLPoints: metrics.totalLPoints,
      }
    })
  })

  return rows
    .sort((a, b) => {
      const direction = sortDirection.value === 'desc' ? -1 : 1
      const delta = a[sortKey.value] - b[sortKey.value]

      if (delta !== 0) return delta * direction

      return a.key.localeCompare(b.key) * direction
    })
    .map((row, index) => ({ ...row, rank: index + 1 }))
})

watch(selectedPlayerFilter, () => {
  currentPage.value = 1
})

watch(
  () => pairingTable.value.map((row) => row.commanderName),
  async (commanders) => {
    const names = [...new Set(commanders)].filter(Boolean)
    if (!names.length) {
      commanderArtUrls.value = new Map()
      return
    }

    await preloadCommanderImages(names, ['art_crop'])
    const next = new Map<string, string>()
    for (const name of names) {
      const url = getCachedCommanderImage(name, 'art_crop')
      if (url) next.set(name, url)
    }
    commanderArtUrls.value = next
  },
  { immediate: true },
)

const totalPages = computed(() => Math.max(1, Math.ceil(pairingTable.value.length / PAGE_SIZE)))

const paginatedTable = computed(() => {
  const start = (currentPage.value - 1) * PAGE_SIZE
  return pairingTable.value.slice(start, start + PAGE_SIZE)
})

const pageNumbers = computed((): (number | '…')[] => {
  const total = totalPages.value
  const current = currentPage.value
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)

  const pages: (number | '…')[] = [1]
  if (current > 3) pages.push('…')
  const start = Math.max(2, current - 1)
  const end = Math.min(total - 1, current + 1)
  for (let i = start; i <= end; i++) pages.push(i)
  if (current < total - 2) pages.push('…')
  pages.push(total)
  return pages
})

function r3(n: number): number { return Math.round(n * 1000) / 1000 }

function fmt(n: number): string {
  if (n === 0) return '0'
  return n % 1 === 0 ? String(n) : n.toFixed(3).replace(/\.?0+$/, '')
}

function fmtLooster(n: number): string {
  return formatLoosterPoints(n)
}

function rankTone(rank: number): 'gold' | 'silver' | 'bronze' | 'default' {
  return rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : 'default'
}

function toggleSort(key: SortKey) {
  if (sortKey.value === key) {
    sortDirection.value = sortDirection.value === 'desc' ? 'asc' : 'desc'
  } else {
    sortKey.value = key
    sortDirection.value = 'desc'
  }
  currentPage.value = 1
}

function sortIndicator(key: SortKey) {
  if (sortKey.value !== key) return '↕'
  return sortDirection.value === 'desc' ? '↓' : '↑'
}

// ── Commander tooltip ─────────────────────────────────────────────────────────

const OFFSET_X = 16
const OFFSET_Y = 16

const hover = reactive({ visible: false, playerName: '', commanderName: '', x: 0, y: 0 })

function calcPosition(e: MouseEvent) {
  let x = e.clientX + OFFSET_X
  let y = e.clientY + OFFSET_Y
  if (x + 240 > window.innerWidth) x = e.clientX - 240 - OFFSET_X
  if (y + 380 > window.innerHeight) y = e.clientY - 380 - OFFSET_Y
  return { x: x + window.scrollX, y: y + window.scrollY }
}

function onCommanderEnter(playerName: string, commanderName: string, e: MouseEvent) {
  hover.playerName = playerName
  hover.commanderName = commanderName
  hover.visible = true
  const pos = calcPosition(e)
  hover.x = pos.x
  hover.y = pos.y
}

function onCommanderLeave() { hover.visible = false }

function onMouseMove(e: MouseEvent) {
  if (hover.visible) {
    const pos = calcPosition(e)
    hover.x = pos.x
    hover.y = pos.y
  }
}
</script>

<style lang="scss" scoped>
// The table mirrors the statistics standings.
.pairings__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: $spacing-4;
  flex-wrap: wrap;
  margin-bottom: $spacing-4;
}

.pairings__subtitle {
  margin: 0;
  color: $color-text-muted;
  font-size: $font-size-sm;
}

.pairings__filter {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 220px;
}

.pairings__filter-label {
  @include ui-label(0.62rem);
  color: $color-text-muted;
}

.pairings__filter-select {
  padding: 8px 12px;
  border: 1px solid $border-color-strong;
  border-radius: 0;
  background: rgba(3, 3, 3, 0.85);
  color: $color-text;
  font: inherit;
  font-size: $font-size-sm;

  &:focus {
    outline: none;
    border-color: $color-accent;
  }
}

.standings {
  width: 100%;
  border-collapse: collapse;
  font-size: $font-size-sm;

  &__th {
    padding: $spacing-2 $spacing-3;
    text-align: center;
    color: $color-text-muted;
    @include ui-label(0.66rem);
    background: rgba(3, 3, 3, 0.7);
    white-space: nowrap;

    &--num  { text-align: center; }
    &--rank { width: 2.5rem; text-align: center; }
    &--name { text-align: left; }
    &--player { width: 1%; } // as narrow as the longest name allows
    &--commander { @include table-sticky-cell(rgba(3, 3, 3, 0.7)); }
  }

  &__sort-button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    letter-spacing: inherit;
    text-transform: inherit;
    cursor: pointer;

    &:hover { color: $color-text; }

    &--num {
      width: 100%;
      justify-content: center;
    }
  }

  &__sort-indicator {
    min-width: 10px;
    color: $color-accent;
    text-align: center;
  }

  &__row {
    border-bottom: 1px solid rgba($border-color, 0.7);
    transition: background $transition-fast;

    &:last-child {
      border-bottom: 0;
    }

    &:hover {
      background: linear-gradient(90deg, rgba($color-accent, 0.08), rgba($color-accent, 0.01));
    }

    &--self {
      background: linear-gradient(90deg, rgba($color-accent, 0.12), rgba($color-accent, 0.02));
    }
  }

  &__td {
    height: 52px;
    padding: $spacing-2 $spacing-3;
    color: $color-text;
    text-align: center;
    vertical-align: middle;

    &--num   { text-align: center; font-variant-numeric: tabular-nums; }
    &--rank  { text-align: center; }
    &--name  { text-align: left; }
    &--commander { @include table-sticky-cell; }
    &--mmr   { color: $color-mmr; }
    &--total { font-weight: $font-weight-bold; color: $color-info; }
    &--lp    { color: $color-danger; }
  }

  // Your own rows: a gilt bar on the left, as on the dashboard.
  &__row--self &__td:first-child {
    box-shadow: inset 3px 0 0 $color-accent;
  }

  &__row--self &__td--commander {
    @include table-sticky-cell(rgba($color-accent, 0.12));
  }

  &__rank {
    font-family: $font-family-display;
    font-size: 1.05rem;
    font-weight: $font-weight-semibold;
    font-variant-numeric: tabular-nums;
    color: $color-text-muted;

    &--1 { color: #f3cd8a; }
    &--2 { color: #e6e8ec; }
    &--3 { color: #e9a774; }
  }

  &__pairing-name {
    display: inline-flex;
    align-items: center;
    gap: $spacing-2;
    white-space: nowrap;
  }

  &__pairing-text {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    min-width: 0;
  }

  &__pairing-player {
    display: none;
    @include ui-label(0.64rem);
    color: $color-text-muted;
    text-decoration: none;

    &:hover {
      color: $color-accent-light;
    }
  }

  &__player-link {
    margin-left: 4px;
    font-family: $font-family-display;
    font-size: 0.95rem;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: $color-text;
    text-decoration: none;
    transition: color $transition-fast;

    &:hover {
      color: $color-accent-light;
    }
  }

  // Reserves the tier icon's width even when there is none, so art and names line up.
  &__tier-slot {
    display: inline-flex;
    flex-shrink: 0;
    justify-content: center;
    width: 18px;
  }

  &__commander-art {
    width: 40px;
    height: 28px;
    object-fit: cover;
    border: 1px solid rgba($color-accent, 0.3);

    &--fallback {
      display: inline-block;
      background: linear-gradient(160deg, #1a1714, #080707);
    }
  }

  &__commander-name {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: $color-text;
    text-decoration: none;
    white-space: nowrap;
    transition: color $transition-fast;

    &:hover {
      color: $color-accent-light;
      text-decoration: underline dotted;
    }
  }

  &__mmr-cell {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    font-weight: $font-weight-semibold;
    font-variant-numeric: tabular-nums;
  }
}

.pairings__pagination {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-3;
  margin-top: $spacing-8;
  padding: $spacing-4 $spacing-6;
  backdrop-filter: blur(6px);
}

.pairings__pagination-bar {
  @include sort-toggle-group;
  flex-wrap: wrap;
  justify-content: center;
}

.pairings__page-btn {
  @include sort-toggle;
  appearance: none;
  min-width: 32px;
  font-variant-numeric: tabular-nums;

  &:disabled {
    opacity: 0.3;
    cursor: default;

    &:hover {
      color: $color-text-muted;
    }
  }

  &--active {
    @include sort-toggle-active;
  }
}

.pairings__page-ellipsis {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  color: $color-text-muted;
  @include ui-label(0.68rem);
  user-select: none;
}

.pairings__page-count {
  font-size: $font-size-sm;
  font-variant-numeric: tabular-nums;
  color: $color-text-muted;
  letter-spacing: 0.03em;
}

@media (max-width: $breakpoint-table) {
  .standings {
    &__th,
    &__td {
      padding-inline: $spacing-2;
    }

    &__sort-button {
      gap: 3px;
    }
  }
}

// The player moves under the commander: one column less to scroll past.
@media (max-width: $breakpoint-xl) {
  .standings {
    &__th--player,
    &__td--player {
      display: none;
    }

    &__pairing-player {
      display: block;
    }
  }
}

@media (max-width: $breakpoint-sm) {
  .pairings__filter {
    width: 100%;
  }

  .pairings__pagination {
    padding-inline: 0;
  }

  // Room for the figures beside the column that stays in view.
  .standings {
    &__commander-art {
      display: none;
    }

    &__commander-name {
      width: 8.5rem;
      line-height: 1.25;
      white-space: normal;
    }
  }
}
</style>

<style lang="scss">
.floating-panel {
  position: absolute;
  z-index: 9999;
  pointer-events: none;
}

</style>
