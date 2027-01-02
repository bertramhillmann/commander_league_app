<template>
  <div class="player-roster" :class="{ 'player-roster--embers': embers }">
    <!-- ── Everyone as cards, or a podium for the top three ── -->
    <PlayersPlayerCarousel v-if="carousel && ranked.length" :entries="ranked" />
    <section v-else-if="podium.length" class="podium" aria-label="Top three players">
      <!-- Phones: the row that is swiped. Wider: no box of its own, the cards sit in the podium grid. -->
      <div ref="track" class="podium__track" @scroll.passive="focusCards">
        <!-- THE IMPOSTER (composables/unlocks/useImposter): the copy is no link, a click unmasks it. -->
        <component
          :is="entry.imposter ? 'div' : NuxtLink"
          v-for="entry in shownPodium"
          :key="entry.imposter ? 'imposter' : entry.player.name"
          class="podium__card"
          :class="[`podium__card--rank-${entry.slotRank}`, {
            'podium__card--lit': embers && entry.player.rank === 1,
            'podium__card--imposter': entry.imposter,
            'podium__card--unmasked': entry.imposter && imposter?.unmasked,
          }]"
          :to="entry.imposter ? undefined : playerRoute(entry.player.name)"
          :role="entry.imposter ? 'link' : undefined"
          :tabindex="entry.imposter ? 0 : undefined"
          @click="entry.imposter && unmaskImposter()"
          @keydown.enter="entry.imposter && unmaskImposter()"
        >
          <div class="podium__portrait">
            <img
              v-if="entry.imposter && imposter?.unmasked"
              :src="iconUrl('ditto') ?? ''"
              :alt="displayName(entry.player.name)"
              class="podium__portrait-img"
            />
            <img
              v-else-if="getPortrait(entry.player.name)"
              :src="getPortrait(entry.player.name)!"
              :alt="displayName(entry.player.name)"
              class="podium__portrait-img"
            />
            <span v-else class="podium__portrait-fallback">{{ initials(displayName(entry.player.name)) }}</span>
          </div>
          <!-- The leader's card burns, like "Play a game": embers rise through it, a flame runs round its edge. -->
          <template v-if="embers && entry.player.rank === 1">
            <span class="podium__fire" aria-hidden="true"><UIPlayEmbers :speed="3" :max="32" /></span>
            <span class="podium__flame" aria-hidden="true" />
          </template>
          <span class="podium__seal">{{ entry.player.rank }}</span>
          <div class="podium__body">
            <span class="podium__name">{{ displayName(entry.player.name) }}</span>
            <span class="podium__rating">
              <IconsPlayerRatingIcon :size="22" />{{ Math.round(entry.player.totalScore) }}
            </span>
            <dl class="podium__stats">
              <div><dt>Games</dt><dd>{{ entry.player.gamesPlayed }}</dd></div>
              <div><dt>Win %</dt><dd>{{ winRate(entry.player) }}</dd></div>
              <div><dt>Cmdr MMR</dt><dd>{{ Math.round(entry.averageMmr.value) }}</dd></div>
            </dl>
            <span v-if="entry.topCommander" class="podium__signature">{{ entry.topCommander.commander }}</span>
          </div>
        </component>
      </div>
    </section>

    <!-- Between the player cards and the table (dashboard: how far the league is). -->
    <slot />

    <!-- ── Roster ─────────────────────────────────────────── -->
    <section class="roster" aria-label="All players">
      <div class="roster__toolbar">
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
              @click="sortBy(option.key)"
            >
              {{ option.label }}
            </button>
          </div>
        </div>
      </div>

      <UITableScroll label="Player roster">
        <div class="roster__table" role="table" aria-label="Player roster" :style="{ '--roster-averages': seasons.length ? 2 : 1 }">
          <div class="roster__row roster__row--head" role="row">
            <span
              v-for="column in columns"
              :key="column.label"
              role="columnheader"
              :class="column.class"
              :title="column.title"
              :aria-sort="column.sort === sortKey ? (sortAscending ? 'ascending' : 'descending') : undefined"
            >
              <button v-if="column.sort" type="button" class="roster__sort-button" @click="toggleSort(column.sort)">
                <span v-if="column.short" class="th-long">{{ column.label }}</span>
                <span :class="{ 'th-short': column.short }">{{ column.short ?? column.label }}</span>
                <span class="roster__sort-indicator" aria-hidden="true">{{ sortIndicator(column.sort) }}</span>
              </button>
              <template v-else>{{ column.label }}</template>
            </span>
          </div>

          <div
            v-for="row in rows"
            :key="row.player.name"
            class="roster__row"
            :class="{ 'roster__row--podium': row.player.rank <= 3, 'roster__row--self': row.player.name === loggedInPlayerName }"
            role="row"
            @click="navigateTo(playerRoute(row.player.name))"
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
                <!-- The true name, even for a forgotten player (THE FORGOTTEN KING, composables/unlocks/useForgottenKing). -->
                <NuxtLink class="roster__name" :to="playerRoute(row.player.name)" @click.stop="claimLead(row.player); claimForgottenKing(row.player.name, user)">{{ trueName(row.player.name) }}</NuxtLink>
                <span v-if="row.signal" class="roster__signal" :title="row.signal.summary">{{ row.signal.title }}</span>
                <span v-else-if="row.player.provisional" class="roster__signal roster__signal--muted">Provisional</span>
              </span>
            </span>

            <span class="roster__rating" role="cell">
              <span class="roster__rating-value"><IconsPlayerRatingIcon :size="18" />{{ Math.round(row.player.totalScore) }}</span>
            </span>

            <span class="roster__col--num" role="cell">{{ row.player.gamesPlayed }}</span>
            <span class="roster__col--num" role="cell">{{ winRate(row.player) }}%</span>

            <span
              class="roster__col--num roster__mmr"
              role="cell"
              :title="`Avg Commander MMR: ${Math.round(row.averageMmr.value)}${row.averageMmr.estimated ? ' (projected with fallback slots)' : ''}`"
            >
              <span v-if="row.averageMmr.estimated" class="roster__mmr-warning" aria-label="Projected value">⚠</span>
              <IconsMmrIcon v-else :size="11" />{{ Math.round(row.averageMmr.value) }}
            </span>

            <template v-if="seasons.length">
              <span class="roster__col--num roster__muted" role="cell">{{ formatScore(allSeasonsAverage(row.player)) }}</span>
              <span class="roster__col--num roster__muted" role="cell">{{ formatScore(currentSeasonAverage(row.player)) }}</span>
            </template>
            <span v-else class="roster__col--num roster__muted" role="cell">{{ formatAveragePoints(row.player.avgPerGame) }}</span>

            <span class="roster__colors" role="cell">
              <PlayersColorCoverage v-if="row.colorCoverage" :coverage="row.colorCoverage" />
              <span v-else class="roster__muted">—</span>
            </span>

            <span class="roster__commander" role="cell">
              <NuxtLink
                v-if="row.topCommander"
                class="roster__commander-link"
                :to="`/commanders/${encodeURIComponent(row.topCommander.commander)}`"
                @click.stop
                @mouseenter="onCommanderEnter(row.player.name, row.topCommander.commander, $event)"
                @mousemove="onCommanderMove"
                @mouseleave="hover.visible = false"
              >
                <IconsTierIcon :tier="row.topCommander.tier" :size="20" :title="tierLabel(row.topCommander.tier)" />
                <span class="roster__commander-name">{{ row.topCommander.commander }}</span>
                <span class="roster__commander-mmr"><IconsMmrIcon :size="11" />{{ Math.round(row.topCommander.mmr) }}</span>
              </NuxtLink>
              <span v-else class="roster__muted">—</span>
            </span>
          </div>

          <p v-if="rows.length === 0" class="roster__empty">No players yet.</p>
        </div>
      </UITableScroll>
    </section>

    <Teleport to="body">
      <div
        v-if="hover.visible"
        class="roster-floating-panel"
        :style="{ top: `${hover.y}px`, left: `${hover.x}px` }"
      >
        <GamesCommanderMetaInformation :player-name="hover.playerName" :commander-name="hover.commanderName" />
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { getFeaturedPlayers, type FeaturedPlayerCandidate } from '~/utils/featuredPlayer'
import { compareGamesChronological, type LeagueStanding } from '~/composables/useLeagueState'
import type { CommanderMMRTier } from '~/composables/useCommanderMMR'
import { formatAveragePoints } from '~/utils/averagePoints'
import { winRatePercent } from '~/utils/winRate'
import { averageSeasonScore, buildLeagueSeasonRanges, hasActiveSeasons, type LeagueSeasonRange } from '~/utils/leagueSettings'
import { formatPlayerName } from '~/utils/playerNames'
import { NuxtLink } from '#components'
import { claimForgottenKing } from '~/composables/unlocks/useForgottenKing'
import { IMPOSTER_GAMES, imposter, rollImposter, unmaskImposter } from '~/composables/unlocks/useImposter'
import { iconUrl } from '~/composables/usePlayerIcons'

const { displayName, trueName } = usePlayerNames()

// embers: the leader's card burns (dashboard only).
// carousel: a card for every player instead of the podium (/players only).
const props = defineProps<{ embers?: boolean, carousel?: boolean }>()

const { standings, gameRecords, games } = useLeagueState()
const { settings } = useLeagueSettings()
const { user } = useAuth()

const loggedInPlayerName = computed(() => (user.value ? formatPlayerName(user.value) : ''))

// THAT'S ME (unlock 'leo_2'): the leader clicks their own name in the dashboard's table. The
// server checks the lead itself (server/api/unlocks/leo_2.post.ts).
function claimLead(player: { name: string, rank: number }) {
  if (isUnlockFound('leo_2')) return // somebody has it already
  if (!props.embers || player.rank !== 1 || player.name !== loggedInPlayerName.value) return
  void $fetch('/api/unlocks/leo_2', { method: 'POST' }).catch(() => {})
}
const now = Date.now()

// ── Portrait images ────────────────────────────────────────────────────────────

const { portraitOf } = usePlayerIcons()

function getPortrait(playerName: string): string | null {
  return portraitOf(playerName)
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

// ── Seasons: points are shown as an average per season ─────────────────────────

const seasons = computed<LeagueSeasonRange[]>(() =>
  hasActiveSeasons(settings.value.seasons) ? buildLeagueSeasonRanges(settings.value.seasons) : [],
)

function seasonShortLabel(label: string) {
  return label.replace(/^Season\s+/i, 'S')
}

/** Average of the season averages, over the seasons that have started and in which the player scored. */
function allSeasonsAverage(player: LeagueStanding): number | null {
  return averageSeasonScore(player.seasonScores, seasons.value, now)
}

function currentSeasonAverage(player: LeagueStanding): number | null {
  const season = currentSeason.value
  return season ? (player.seasonScores?.[season.index] ?? null) : null
}

function formatScore(score: number | null) {
  return score === null ? '—' : formatAveragePoints(score)
}

// ── Commanders: top commander by MMR and the average commander MMR ─────────────

const commanderStats = usePlayerCommanderStats()
const colorCoverage = usePlayerColorCoverage()

function tierLabel(tier: CommanderMMRTier) {
  return tier.charAt(0).toUpperCase() + tier.slice(1)
}

// ── Podium & roster ────────────────────────────────────────────────────────────

const currentSeason = computed(() =>
  seasons.value.find((season) => season.startMs <= now && now <= season.endMs)
  ?? [...seasons.value].reverse().find((season) => season.startMs <= now)
  ?? null,
)

const ranked = computed(() => [...standings.value]
  .sort((left, right) => left.rank - right.rank)
  .map((player) => ({
    player,
    portrait: getPortrait(player.name),
    signal: featuredMap.value.get(player.name) ?? null,
    topCommander: commanderStats.value.get(player.name)?.topCommander ?? null,
    averageMmr: commanderStats.value.get(player.name)?.averageMmr ?? { value: 0, estimated: false },
    peakMmr: commanderStats.value.get(player.name)?.peakMmr ?? null,
  })))

const podium = computed(() => {
  const top = ranked.value.slice(0, 3)
  // Visual order 2 · 1 · 3 so the leader stands in the middle.
  return top.length === 3 ? [top[1], top[0], top[2]] : top
})

// ── THE IMPOSTER (composables/unlocks/useImposter, server/utils/ditto) ──────────────────
// Dashboard only: in the top three, with IMPOSTER_GAMES league games, one roll per visit; the
// copy takes the place (and the slot's rank, for the layout) of another podium card.
const ownPodiumEntry = computed(() => ranked.value.slice(0, 3).find(entry => entry.player.name === loggedInPlayerName.value))
const shownPodium = computed(() => {
  const own = ownPodiumEntry.value
  const fake = imposter.value
  const showFake = Boolean(props.embers && own && fake && (fake.unmasked || !isUnlockFound('ditto')))
  return podium.value.map(entry => showFake && own && entry.player.name === fake?.replaced
    ? { ...own, imposter: true, slotRank: entry.player.rank }
    : { ...entry, imposter: false, slotRank: entry.player.rank })
})
let imposterRolled = false
watch(ownPodiumEntry, (own) => {
  if (!import.meta.client || !props.embers || !own || imposterRolled || podium.value.length < 3 || games.value.length < IMPOSTER_GAMES) return
  imposterRolled = true
  void rollImposter(podium.value.map(entry => entry.player.name).filter(name => name !== own.player.name))
}, { immediate: true })

// ── Podium on phones: the card in the middle of the swiped row stands out ──────

const track = ref<HTMLElement | null>(null)

/** --focus on every card: 1 in the middle of the row, falling to 0 one card further. */
function focusCards() {
  const el = track.value
  if (!el?.clientWidth) return // display: contents, so not a row: wider screens
  const middle = el.scrollLeft + el.clientWidth / 2
  for (const card of el.children as HTMLCollectionOf<HTMLElement>) {
    const distance = Math.abs(card.offsetLeft + card.offsetWidth / 2 - middle) / card.offsetWidth
    card.style.setProperty('--focus', Math.max(0, 1 - distance).toFixed(3))
  }
}

/** The row opens on the leader, with second and third place at its sides. */
function centreLeader() {
  const el = track.value
  const leader = el?.querySelector<HTMLElement>('.podium__card--rank-1')
  if (el && leader) el.scrollLeft = leader.offsetLeft + leader.offsetWidth / 2 - el.clientWidth / 2
}

// The row gets its width when it first shows, or when a wide window turns narrow.
let trackWidth = 0
let trackObserver: ResizeObserver | null = null
watch(track, (el) => {
  trackObserver?.disconnect()
  trackWidth = 0
  if (!el) return
  trackObserver = new ResizeObserver(() => {
    if (!trackWidth && el.clientWidth) centreLeader()
    trackWidth = el.clientWidth
    focusCards()
  })
  trackObserver.observe(el)
}, { flush: 'post' })
watch(podium, focusCards, { flush: 'post' })
onBeforeUnmount(() => trackObserver?.disconnect())

type SortKey = 'rank' | 'games' | 'winRate' | 'mmr' | 'allSeasons' | 'season' | 'name'

const sortOptions = computed(() => [
  { key: 'rank' as SortKey, label: 'Rank' },
  { key: 'games' as SortKey, label: 'Games' },
  { key: 'winRate' as SortKey, label: 'Win %' },
  { key: 'mmr' as SortKey, label: 'Cmdr MMR' },
  ...(seasons.value.length ? [{ key: 'allSeasons' as SortKey, label: 'Seasons Avg' }] : []),
  { key: 'season' as SortKey, label: currentSeason.value ? `${seasonShortLabel(currentSeason.value.label)} Avg` : 'Avg' },
  { key: 'name' as SortKey, label: 'Name' },
])

const sortKey = ref<SortKey>('rank')
const sortReversed = ref(false)

function sortBy(key: SortKey) {
  sortKey.value = key
  sortReversed.value = false
}

/** The column heads: a second click turns the order round. */
function toggleSort(key: SortKey) {
  if (sortKey.value === key) sortReversed.value = !sortReversed.value
  else sortBy(key)
}

// Figures start with the highest, names with A.
const sortAscending = computed(() => (sortKey.value === 'name') !== sortReversed.value)

function sortIndicator(key: SortKey) {
  if (sortKey.value !== key) return '↕'
  return sortAscending.value ? '↑' : '↓'
}

type RosterColumn = { label: string, short?: string, sort?: SortKey, title?: string, class?: string }

const columns = computed((): RosterColumn[] => [
  { label: '#' },
  { label: 'Player', sort: 'name', class: 'roster__col--player' },
  { label: 'Rating', sort: 'rank' },
  { label: 'Games', sort: 'games', class: 'roster__col--num' },
  { label: 'Win %', sort: 'winRate', class: 'roster__col--num' },
  { label: 'Cmdr MMR', sort: 'mmr', class: 'roster__col--num', title: 'Average commander MMR' },
  ...(seasons.value.length
    ? [
        {
          label: 'Seasons Avg', short: 'Avg',
          sort: 'allSeasons' as const,
          class: 'roster__col--num',
          title: 'Average of the season averages (points per game) over every season played',
        },
        {
          label: `${currentSeason.value ? seasonShortLabel(currentSeason.value.label) : 'Season'} Avg`,
          sort: 'season' as const,
          class: 'roster__col--num',
          title: currentSeason.value ? `${currentSeason.value.label}: average points per game` : undefined,
        },
      ]
    : [{ label: 'Avg / game', sort: 'season' as const, class: 'roster__col--num' }]),
  {
    label: 'Colours',
    class: 'roster__col--num',
    title: 'Colours covered by commanders with enough games. All five are needed by the end of the league; for every colour a player misses, one of their lowest counted commanders counts 0 MMR in the rating.',
  },
  { label: 'Top Commander' },
])

/** Draws (shared 1st places) count as neither wins nor games. */
function winRate(player: Pick<LeagueStanding, 'gamesPlayed' | 'baseWins' | 'draws'>): number {
  return winRatePercent(player)
}

/** The figure a player is sorted by; null when they have none. */
function sortValue(entry: { player: LeagueStanding, averageMmr: { value: number } }): number | null {
  switch (sortKey.value) {
    case 'games': return entry.player.gamesPlayed
    case 'winRate': return winRate(entry.player)
    case 'mmr': return entry.averageMmr.value
    case 'allSeasons': return allSeasonsAverage(entry.player)
    case 'season': return currentSeason.value ? currentSeasonAverage(entry.player) : entry.player.avgPerGame
    default: return -entry.player.rank
  }
}

const rows = computed(() => {
  const entries = standings.value.map((player) => ({
    player,
    signal: featuredMap.value.get(player.name) ?? null,
    topCommander: commanderStats.value.get(player.name)?.topCommander ?? null,
    averageMmr: commanderStats.value.get(player.name)?.averageMmr ?? { value: 0, estimated: false },
    colorCoverage: colorCoverage.value.get(player.name) ?? null,
  }))

  const direction = sortReversed.value ? -1 : 1
  return entries.sort((left, right) => {
    if (sortKey.value === 'name') {
      return direction * displayName(left.player.name).localeCompare(displayName(right.player.name))
    }
    const a = sortValue(left)
    const b = sortValue(right)
    // Players without the figure come last, whichever way round.
    if (a === null || b === null) return Number(a === null) - Number(b === null) || left.player.rank - right.player.rank
    return direction * (b - a) || left.player.rank - right.player.rank
  })
})

// ── Commander hover card (as in the standings table) ───────────────────────────

const hover = reactive({ visible: false, playerName: '', commanderName: '', x: 0, y: 0 })
const HOVER_OFFSET = 16

function placeHover(event: MouseEvent) {
  let x = event.clientX + HOVER_OFFSET
  let y = event.clientY + HOVER_OFFSET
  if (x + 240 > window.innerWidth) x = event.clientX - 240 - HOVER_OFFSET
  if (y + 380 > window.innerHeight) y = event.clientY - 380 - HOVER_OFFSET
  hover.x = x + window.scrollX
  hover.y = y + window.scrollY
}

function onCommanderEnter(playerName: string, commanderName: string, event: MouseEvent) {
  hover.playerName = playerName
  hover.commanderName = commanderName
  hover.visible = true
  placeHover(event)
}

function onCommanderMove(event: MouseEvent) {
  if (hover.visible) placeHover(event)
}
</script>

<style lang="scss" scoped>
// ── Podium ────────────────────────────────────────────────────────────────────

// THE IMPOSTER: the copy looks like any card; unmasked, its picture wobbles like Ditto.
.podium__card--imposter {
  cursor: pointer;
}

.podium__card--unmasked .podium__portrait-img {
  animation: imposter-wobble 0.6s ease-in-out 2;
}

@keyframes imposter-wobble {
  0%, 100% { transform: translateX(0) scale(1); }
  20% { transform: translateX(-4px) scale(1.03, 0.97); }
  40% { transform: translateX(4px) scale(0.97, 1.03); }
  60% { transform: translateX(-3px) scale(1.02, 0.98); }
  80% { transform: translateX(2px) scale(0.99, 1.01); }
}

@media (prefers-reduced-motion: reduce) {
  .podium__card--unmasked .podium__portrait-img {
    animation: none;
  }
}

// The leader's glow reaches past the podium; clip it sideways so it never
// adds a horizontal scrollbar (clip, unlike hidden, keeps overflow-y visible).
.player-roster--embers {
  overflow-x: clip;
}

.podium {
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: end;
  gap: $spacing-4;
  max-width: 980px;
  margin: 0 auto $spacing-12;

  &__track {
    display: contents;
  }

  &__card {
    --metal: #{$color-accent};
    --metal-dark: #{$color-accent-dark};

    position: relative;
    z-index: 1;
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

    // The leader smoulders: a red glow throbbing unevenly round the card, like a forge.
    &--lit {
      animation: podium-smoulder 2.4s ease-in-out infinite;
    }
  }

  // Embers rising from the coals at the foot of the card, through the portrait;
  // the name and figures stay on top.
  &__fire {
    position: absolute;
    inset: 0;
    z-index: 1;
    pointer-events: none;

    :deep(.play-embers__heat) {
      top: 45%;
      opacity: 0.7;
      mix-blend-mode: screen;
    }
  }

  // A tongue of fire running round the edge: smouldering tail, hot orange head.
  &__flame {
    position: absolute;
    inset: -1px;
    z-index: 2;
    padding: 2px;
    background: conic-gradient(
      from var(--podium-flame-angle),
      transparent 0deg,
      transparent 160deg,
      rgba($color-primary-dark, 0.6) 230deg,
      rgba($color-primary, 0.9) 290deg,
      $color-primary-light 330deg,
      #f48034 352deg,
      transparent 360deg
    );
    -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
    -webkit-mask-composite: xor;
    mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
    animation: podium-flame 3.2s linear infinite;
    pointer-events: none;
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

.roster {
  &__toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: $spacing-3;
    margin-bottom: $spacing-3;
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

  // One grid for all rows (each row is a subgrid), so the player column can be
  // as wide as the longest name and no wider. --roster-averages: all seasons
  // and the current season, or a single Avg / game column without seasons.
  // The edge columns include the rows' side padding (a subgrid's padding sits
  // inside its outer tracks). Never narrower than its columns:
  // <UITableScroll> scrolls the rest.
  &__table {
    --roster-pad: #{$spacing-4};

    display: grid;
    grid-template-columns:
      calc(3rem + var(--roster-pad)) max-content 5.5rem 4.5rem 4.5rem 6.5rem
      repeat(var(--roster-averages), 4.5rem) 7.5rem minmax(calc(15rem + var(--roster-pad)), 1.6fr);
    column-gap: $spacing-3;
    min-width: min-content;
  }

  &__sort-button {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    letter-spacing: inherit;
    text-align: inherit;
    text-transform: inherit;
    cursor: pointer;

    &:hover { color: $color-text; }
  }

  &__sort-indicator {
    min-width: 10px;
    color: $color-accent;
    text-align: center;
  }

  // The names stay in view while the figures scroll. The cell fills the row's
  // whole height (its padding included), so nothing shows above or below it.
  &__player,
  &__col--player {
    align-self: stretch;
    margin: -6px 0 -6px (-$spacing-2);
    padding: 6px 0 6px $spacing-2;
    @include table-sticky-cell;
  }

  &__col--player {
    display: flex;
    align-items: center;
    margin-block: -$spacing-2;
    @include table-sticky-cell(rgba(3, 3, 3, 0.7));
  }

  &__row--self &__player {
    @include table-sticky-cell(rgba($color-accent, 0.12));
  }

  &__row {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
    align-items: center;
    min-height: 56px;
    padding: 6px var(--roster-pad);
    border-bottom: 1px solid rgba($border-color, 0.7);
    color: $color-text;
    cursor: pointer;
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

    // Your own row: a gilt bar on the left, as in the standings.
    &--self {
      background: linear-gradient(90deg, rgba($color-accent, 0.12), rgba($color-accent, 0.02));
      box-shadow: inset 3px 0 0 $color-accent;
    }

    &--head {
      min-height: 0;
      padding-block: $spacing-2;
      background: rgba(3, 3, 3, 0.7);
      cursor: default;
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

  // Fills the column, so the line under a short name has the room of the longest.
  &__identity {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  // The name sets the column's width; a very long one is cut off.
  &__name {
    align-self: flex-start;
    max-width: 14rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: $color-text;
    text-decoration: none;
    font-family: $font-family-display;
    font-size: 1rem;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    transition: color $transition-fast;
  }

  // Under the name and as wide as the column, but never widening it.
  &__signal {
    contain: inline-size;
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

  &__mmr {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    color: $color-mmr;
    font-size: $font-size-sm;
    font-weight: $font-weight-semibold;
    white-space: nowrap;
  }

  &__mmr-warning {
    color: $color-warning;
  }

  // The colour rule: the five colours the player's commanders cover.
  &__colors {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
  }

  // Top commander: tier, name and MMR, as in the standings table.
  &__commander {
    display: flex;
    align-items: center;
    min-width: 0;
  }

  &__commander-link {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    color: $color-text;
    text-decoration: none;
    font-size: $font-size-sm;
    transition: color $transition-fast;

    &:hover {
      color: $color-accent-light;
      text-decoration: underline dotted;
    }
  }

  &__commander-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__commander-mmr {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    gap: 3px;
    color: $color-mmr;
    font-size: 10px;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.04em;
  }

  &__muted {
    color: $color-text-muted;
  }

  &__empty {
    grid-column: 1 / -1;
    padding: $spacing-6;
    text-align: center;
    color: $color-text-muted;
  }
}

// Tighter columns: down to about 1100px they fit, below that the table scrolls.
@media (max-width: $breakpoint-table) {
  .roster__table {
    grid-template-columns:
      calc(2.5rem + var(--roster-pad)) max-content 5.5rem 4rem 4rem 5.25rem
      repeat(var(--roster-averages), 4rem) 6.75rem minmax(calc(13.5rem + var(--roster-pad)), 1.6fr);
    column-gap: $spacing-2;
  }
}

@property --podium-flame-angle {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}

@keyframes podium-flame {
  to { --podium-flame-angle: 360deg; }
}

// The card's own drop shadow stays under the glow.
@keyframes podium-smoulder {
  0%, 100% {
    box-shadow: 0 20px 40px -18px rgba(0, 0, 0, 0.95), inset 0 0 8px rgba($color-primary-light, 0.2), 0 0 14px rgba($color-primary, 0.4);
  }
  30% {
    box-shadow: 0 20px 40px -18px rgba(0, 0, 0, 0.95), inset 0 0 14px rgba($color-primary-light, 0.35), 0 0 30px rgba($color-primary-light, 0.55);
  }
  45% {
    box-shadow: 0 20px 40px -18px rgba(0, 0, 0, 0.95), inset 0 0 10px rgba($color-primary-light, 0.25), 0 0 18px rgba($color-primary, 0.45);
  }
  70% {
    box-shadow: 0 20px 40px -18px rgba(0, 0, 0, 0.95), inset 0 0 16px rgba(#f48034, 0.3), 0 0 36px rgba($color-primary-light, 0.6);
  }
}

@media (prefers-reduced-motion: reduce) {
  .podium__card--lit,
  .podium__flame {
    animation: none;
  }
}

@media (max-width: $breakpoint-md) {
  // The podium spans the screen here and clips the leader's glow itself.
  .player-roster--embers {
    overflow-x: visible;
  }

  // A swiped row: the card in the middle is full size and lit, its neighbours
  // stand back smaller and darker (--focus, from the script).
  .podium {
    --card: min(255px, 68vw);

    display: block;
    max-width: none;
    margin: 0 calc(50% - 50vw) $spacing-4;
    overflow-x: clip;

    &__track {
      position: relative; // the cards' offsets are measured from here
      display: flex;
      // Room at the sides so the first and last card reach the middle too;
      // above and below for the card shadows, which the scroll box would cut off.
      padding: $spacing-2 calc(50% - var(--card) / 2) $spacing-8;
      overflow-x: auto;
      overscroll-behavior-x: contain;
      scroll-snap-type: x mandatory;
      scrollbar-width: none;

      &::-webkit-scrollbar { display: none; }
    }

    &__card {
      flex: 0 0 var(--card);
      min-width: 0;
      scroll-snap-align: center;
      scroll-snap-stop: always;
      transform-origin: center bottom;
      // Follows the finger: a transition would lag behind it.
      transition: none;

      &,
      &:hover {
        transform: scale(calc(0.84 + 0.16 * var(--focus, 1)));
      }

      // The shade over the cards at the sides.
      &::after {
        content: '';
        position: absolute;
        inset: -1px;
        z-index: 3;
        background: #050404;
        opacity: calc(0.6 * (1 - var(--focus, 1)));
        pointer-events: none;
      }

      // As tall as the others: here the middle makes a card bigger, not its rank.
      &--rank-1 .podium__portrait { aspect-ratio: 4 / 3.6; }
    }

    &__stats > div {
      min-width: 0;
      padding-inline: 6px;
      white-space: nowrap;
    }
  }

  // Sorted by the column heads alone.
  .roster__toolbar {
    display: none;
  }

  .roster__table {
    --roster-pad: #{$spacing-3};

    grid-template-columns:
      calc(1.75rem + var(--roster-pad)) max-content 5rem 4rem 4rem 5rem
      repeat(var(--roster-averages), 4rem) 6.25rem minmax(calc(10.5rem + var(--roster-pad)), 1.6fr);
  }

  // The names stay in view: a narrower cut on a phone.
  .roster__name {
    max-width: 8.5rem;
  }

  .roster__player {
    gap: $spacing-2;
  }

  // On two lines, so the column fits beside the names that stay in view.
  .roster__commander-name {
    line-height: 1.25;
    white-space: normal;
  }
}
</style>

<style lang="scss">
.roster-floating-panel {
  position: absolute;
  z-index: 9999;
  pointer-events: none;
}
</style>
