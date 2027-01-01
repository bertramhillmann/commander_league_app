<script setup lang="ts">
import {
  buildPlayerRatingDetail,
  COMMANDER_MMR_TIE_RANGE,
  formatPodDiff,
  type PlayerRatingBreakdownKey,
  type PlayerRatingSnapshot,
} from '~/composables/usePlayerRating'
import {
  signedNumber,
  toneOf,
  type RatingExplanation,
} from '~/utils/ratingExplanation'
import { compareGamesChronological, type PlayerGameRecord, type ProcessedGame } from '~/composables/useLeagueState'
import { formatPlayerName } from '~/utils/playerNames'
import { getResolvedLeagueSettings } from '~/utils/leagueSettings'

const { displayName } = usePlayerNames()

const props = defineProps<{
  game: ProcessedGame | null
  /** Leaves out the date/id header, for a container that already shows it. */
  hideHeader?: boolean
}>()

const { games, players, gameRecords } = useLeagueState()
const { settings } = useLeagueSettings()

type RatingRow = {
  key: PlayerRatingBreakdownKey
  label: string
  rawBefore: number
  rawAfter: number
  ratingContributionBefore: number
  ratingContributionAfter: number
  /** The share of the player rating the factor can make up, e.g. "10%". */
  share: string
  /** How the factor's value is calculated. */
  valueExplanation: RatingExplanation
  /** What the factor adds to the rating, and its share of it. */
  ratingExplanation: RatingExplanation
}

type PlayerAnalysis = {
  name: string
  commander: string
  placement: number
  gamePoints: number
  lPoints: number
  ratingBefore: number
  ratingAfter: number
  rows: RatingRow[]
  gamePointsExplanation: RatingExplanation
  lPointsExplanation: RatingExplanation
  totalExplanation: RatingExplanation
}

const resolvedSettings = computed(() => getResolvedLeagueSettings(settings.value))
const chronologicalGames = computed(() => [...games.value].sort(compareGamesChronological))
const totalFactorWeight = computed(() =>
  Object.values(resolvedSettings.value.playerRating.weights).reduce((sum, weight) => sum + weight, 0) || 1,
)

const analyses = computed<PlayerAnalysis[]>(() => {
  if (!props.game) return []

  const minimumRating = resolvedSettings.value.playerRating.minRating
  return [...props.game.players]
    .sort((a, b) => a.placement - b.placement || a.name.localeCompare(b.name))
    .map((gamePlayer) => {
      const playerName = formatPlayerName(gamePlayer.name)
      const player = players.value[playerName]
      const record = gameRecords.value[playerName]?.[props.game!.gameId]
      if (!player || !record) return null

      const detail = buildPlayerRatingDetail({
        player,
        players: players.value,
        gameRecords: gameRecords.value,
        games: chronologicalGames.value,
        settings: settings.value,
      })
      const snapshotIndex = detail.history.findIndex((snapshot) => snapshot.gameId === props.game!.gameId)
      const after = detail.history[snapshotIndex]
      if (!after) return null
      const before = detail.history[snapshotIndex - 1] ?? emptySnapshot(minimumRating)
      const who = displayName(playerName)

      const rows = (Object.keys(after.breakdown) as PlayerRatingBreakdownKey[])
        .filter((key) => after.breakdown[key].weight > 0)
        .map((key) => {
          const row = {
            key,
            label: factorLabel(after, key),
            rawBefore: before.breakdown[key].rawValue,
            rawAfter: after.breakdown[key].rawValue,
            ratingContributionBefore: toRatingContribution(before, key),
            ratingContributionAfter: toRatingContribution(after, key),
          }
          return {
            ...row,
            share: pct(factorShare(after, key) * 100),
            valueExplanation: factorValueExplanation(who, before, after, key, factorChange(row)),
            ratingExplanation: factorRatingExplanation(who, before, after, key),
          }
        })

      return {
        name: playerName,
        commander: record.commander,
        placement: record.placement,
        gamePoints: record.finalPoints,
        lPoints: record.lPoints,
        ratingBefore: before.rating,
        ratingAfter: after.rating,
        rows,
        gamePointsExplanation: gamePointsExplanation(who, record),
        lPointsExplanation: lPointsExplanation(who, record),
        totalExplanation: totalExplanation(who, before, after, minimumRating),
      }
    })
    .filter((analysis): analysis is PlayerAnalysis => analysis !== null)
})

function emptySnapshot(rating: number): PlayerRatingSnapshot {
  const breakdown = Object.fromEntries(
    [
      'recentPerformance', 'allTimePerformance', 'seasonPoints', 'winRate', 'commanderMMRContext',
      'averageCommanderMMR', 'activityPoints', 'clutch', 'commanderDiversity',
    ].map((key) => [key, { rawValue: 0, normalizedScore: 0, weight: 0, weightedContribution: 0 }]),
  ) as PlayerRatingSnapshot['breakdown']
  return {
    gameId: '', date: '', label: '', system: 'composite', commander: '', placement: 0,
    rating, weightedScore: 0, provisional: true, gamesPlayed: 0,
    breakdown, factors: {} as PlayerRatingSnapshot['factors'],
  }
}

function placementLabel(placement: number) {
  return `${placement}${placement === 1 ? 'st' : placement === 2 ? 'nd' : placement === 3 ? 'rd' : 'th'}`
}

function signed(value: number, digits = 2) {
  const rounded = Number(value.toFixed(digits))
  return `${rounded > 0 ? '+' : ''}${rounded.toLocaleString('en-US', { maximumFractionDigits: digits })}`
}

function factorChange(row: Pick<RatingRow, 'key' | 'rawBefore' | 'rawAfter'>) {
  if (row.key === 'seasonPoints') {
    return `${row.rawBefore.toFixed(3)} → ${row.rawAfter.toFixed(3)}`
  }
  if (row.key === 'winRate') {
    return `${(row.rawBefore * 100).toFixed(1)}% → ${(row.rawAfter * 100).toFixed(1)}%`
  }
  return signed(row.rawAfter - row.rawBefore)
}

const ratingSpan = computed(() =>
  resolvedSettings.value.playerRating.maxRating - resolvedSettings.value.playerRating.minRating,
)

function toRatingContribution(snapshot: PlayerRatingSnapshot, key: PlayerRatingBreakdownKey) {
  const scoreShare = snapshot.breakdown[key].weightedContribution / totalFactorWeight.value
  return (scoreShare / 100) * ratingSpan.value
}

// ── Explanations: how each value comes about ───────────────────────────────────

function num(value: number, digits = 3) {
  return value.toLocaleString('en-US', { maximumFractionDigits: digits })
}

function pct(value: number) {
  return `${num(value, 1)}%`
}

/** What a factor's value is, in one line. */
const FACTOR_VALUES: Record<PlayerRatingBreakdownKey, string> = {
  recentPerformance: 'Average game points: last 10 games × 0.3, last 25 × 0.6, this season × 0.1.',
  allTimePerformance: 'Average game points over all games, counted in full from 20 games on.',
  seasonPoints: 'Average game points per season, averaged over the seasons played.',
  winRate: 'Wins ÷ games played. A draw (shared 1st place) counts as neither.',
  commanderMMRContext: 'Starts at 0. Every game adds the placements finished above the one commander MMR predicted, or takes those below it.',
  averageCommanderMMR: 'Average MMR of the best commanders played.',
  activityPoints: 'Games played.',
  clutch: 'Wins and finishes above expectation against higher-rated players.',
  commanderDiversity: 'How evenly games spread over different commanders (0–100).',
}

/** Shorter names for factors whose full label is too long for this view. */
const FACTOR_LABELS: Partial<Record<PlayerRatingBreakdownKey, string>> = {
  averageCommanderMMR: 'Avg C. MMR',
}

function factorLabel(snapshot: PlayerRatingSnapshot, key: PlayerRatingBreakdownKey) {
  return FACTOR_LABELS[key] ?? snapshot.factors[key].label
}

function rawText(key: PlayerRatingBreakdownKey, value: number) {
  switch (key) {
    case 'winRate': return pct(value * 100)
    case 'seasonPoints': return value.toFixed(3)
    case 'commanderMMRContext': return formatPodDiff(value)
    case 'averageCommanderMMR': return num(value, 0)
    case 'activityPoints': return `${num(value, 0)} games`
    default: return num(value)
  }
}

/** The snapshot stands for "no games yet" (before a player's first game). */
function isEmpty(snapshot: PlayerRatingSnapshot) {
  return !snapshot.gameId
}

/** The share of the player rating a factor can make up. */
function factorShare(after: PlayerRatingSnapshot, key: PlayerRatingBreakdownKey) {
  return after.breakdown[key].weight / totalFactorWeight.value
}

function factorValueExplanation(
  who: string,
  before: PlayerRatingSnapshot,
  after: PlayerRatingSnapshot,
  key: PlayerRatingBreakdownKey,
  shownChange: string,
): RatingExplanation {
  const rawBefore = before.breakdown[key].rawValue
  const rawAfter = after.breakdown[key].rawValue
  const valueRows = [
    { label: 'Before', value: isEmpty(before) ? 'no games yet' : rawText(key, rawBefore), tone: isEmpty(before) ? 'muted' as const : undefined },
    { label: 'After', value: rawText(key, rawAfter) },
  ]

  if (key === 'commanderMMRContext') {
    const values = after.factors[key].values
    const change = values.lastChange ?? 0
    return {
      eyebrow: who,
      title: factorLabel(after, key),
      headline: formatPodDiff(change),
      headlineTone: toneOf(change),
      summary: FACTOR_VALUES[key],
      sections: [
        {
          title: 'This game',
          rows: [
            { label: 'Expected', detail: 'by commander MMR in this pod', value: num(values.lastExpectedPlacement ?? 0, 1) },
            { label: 'Finished', detail: (values.lastPlacement ?? 0) % 1 !== 0 ? 'average of the places a tie shares' : undefined, value: num(values.lastPlacement ?? 0, (values.lastPlacement ?? 0) % 1 !== 0 ? 1 : 0) },
            { label: 'Pod diff', value: formatPodDiff(change), tone: toneOf(change), total: true },
          ],
          notes: (values.lastExpectedPlacement ?? 0) % 1 !== 0 ? [`Each commander within ${COMMANDER_MMR_TIE_RANGE} MMR either way adds half a place; each one more than ${COMMANDER_MMR_TIE_RANGE} MMR stronger adds a full place.`] : undefined,
        },
        { title: 'Pod diff', rows: valueRows },
      ],
    }
  }

  return {
    eyebrow: who,
    title: factorLabel(after, key),
    headline: shownChange,
    headlineTone: key === 'seasonPoints' || key === 'winRate' ? undefined : toneOf(rawAfter - rawBefore),
    summary: FACTOR_VALUES[key],
    sections: [{ title: 'Value', rows: valueRows }],
  }
}

function factorRatingExplanation(
  who: string,
  before: PlayerRatingSnapshot,
  after: PlayerRatingSnapshot,
  key: PlayerRatingBreakdownKey,
): RatingExplanation {
  const share = factorShare(after, key)
  const contributionBefore = toRatingContribution(before, key)
  const contributionAfter = toRatingContribution(after, key)
  const change = contributionAfter - contributionBefore

  return {
    eyebrow: who,
    title: factorLabel(after, key),
    headline: signed(change),
    headlineTone: toneOf(change),
    summary: `${pct(share * 100)} of the player rating: up to ${num(share * ratingSpan.value, 0)} points.`,
    sections: [{
      title: 'Rating points',
      rows: [
        { label: 'Before', value: num(contributionBefore, 2) },
        { label: 'After', value: num(contributionAfter, 2) },
        { label: 'Change', value: signed(change), tone: toneOf(change), total: true },
      ],
    }],
  }
}

function totalExplanation(
  who: string,
  before: PlayerRatingSnapshot,
  after: PlayerRatingSnapshot,
  minimumRating: number,
): RatingExplanation {
  const change = after.rating - before.rating
  return {
    eyebrow: who,
    title: 'Player rating',
    headline: signed(change),
    headlineTone: toneOf(change),
    summary: `${num(minimumRating)} plus the rating points of every factor.`,
    sections: [{
      title: 'Rating',
      rows: [
        { label: 'Before', value: num(before.rating, 2) },
        { label: 'After', value: num(after.rating, 2) },
        { label: 'Change', value: signed(change), tone: toneOf(change), total: true },
      ],
    }],
  }
}

function gamePointsExplanation(who: string, record: PlayerGameRecord): RatingExplanation {
  return {
    eyebrow: who,
    title: 'Game points',
    headline: signed(record.finalPoints),
    summary: 'From the placement points table for the pod size. The rating counts them through Recent Form, All-Time Performance and Season Points.',
    sections: [{
      title: 'This game',
      rows: [
        { label: 'Placement', value: `${placementLabel(record.placement)} of ${record.playerCount}` },
        { label: 'Game points', value: signed(record.finalPoints), total: true },
      ],
    }],
  }
}

function lPointsExplanation(who: string, record: PlayerGameRecord): RatingExplanation {
  const modifier = record.lPointModifier
  const rows = modifier
    ? [
        { label: 'Base', detail: `for ${placementLabel(record.placement)}`, value: num(modifier.baseLPoints, 2) },
        {
          label: 'Pod strength',
          detail: modifier.percent > 0 ? 'pod stronger than this player' : modifier.percent < 0 ? 'pod weaker than this player' : 'even pod',
          value: `${signedNumber(modifier.percent, 0)}%`,
          tone: toneOf(modifier.percent, 0),
        },
        { label: 'L-points', value: num(modifier.adjustedLPoints, 2), total: true },
      ]
    : [{ label: 'L-points', detail: `for ${placementLabel(record.placement)}`, value: num(record.lPoints, 2), total: true }]

  return {
    eyebrow: who,
    title: 'L-points',
    headline: signed(record.lPoints),
    summary: 'Spent in the shop. Not part of the player rating.',
    sections: [{ title: 'This game', rows }],
  }
}
</script>

<template>
  <section class="game-rating-analysis">
    <template v-if="game">
      <header v-if="!hideHeader" class="game-rating-analysis__header">
        <span class="game-rating-analysis__eyebrow">Rating impact</span>
        <strong class="game-rating-analysis__date">{{ new Date(game.date).toLocaleDateString('de-DE') }}</strong>
        <span class="game-rating-analysis__id">{{ game.gameId }}</span>
      </header>

      <div class="game-rating-analysis__players">
        <article
          v-for="player in analyses"
          :key="player.name"
          class="game-rating-analysis__player"
          :class="player.placement <= 3 ? `game-rating-analysis__player--place-${player.placement}` : ''"
        >
          <header class="game-rating-analysis__player-header">
            <div>
              <strong class="game-rating-analysis__player-name">{{ displayName(player.name) }}</strong>
              <span class="game-rating-analysis__player-commander">{{ player.commander }}</span>
            </div>
            <span class="game-rating-analysis__placement">{{ placementLabel(player.placement) }}</span>
          </header>

          <div class="game-rating-analysis__game-points">
            <span>Game points <strong><GamesRatingExplainer :explanation="player.gamePointsExplanation">{{ signed(player.gamePoints) }}</GamesRatingExplainer></strong></span>
            <span>L-points <strong class="game-rating-analysis__lpoints"><IconsLPointIcon :size="12" /><GamesRatingExplainer :explanation="player.lPointsExplanation">{{ signed(player.lPoints) }}</GamesRatingExplainer></strong></span>
          </div>

          <div class="game-rating-analysis__factor-head">
            <span>Rating factor</span><span>Value / change</span><span>Rating change</span>
          </div>
          <div v-for="row in player.rows" :key="row.key" class="game-rating-analysis__factor">
            <span>{{ row.label }} <small class="game-rating-analysis__share" title="Share of the player rating">{{ row.share }}</small></span>
            <span :class="{ 'is-positive': row.key !== 'seasonPoints' && row.key !== 'winRate' && row.rawAfter - row.rawBefore > 0, 'is-negative': row.key !== 'seasonPoints' && row.key !== 'winRate' && row.rawAfter - row.rawBefore < 0 }">
              <GamesRatingExplainer :explanation="row.valueExplanation">{{ factorChange(row) }}</GamesRatingExplainer>
            </span>
            <span :class="{ 'is-positive': row.ratingContributionAfter - row.ratingContributionBefore > 0, 'is-negative': row.ratingContributionAfter - row.ratingContributionBefore < 0 }">
              <GamesRatingExplainer :explanation="row.ratingExplanation">{{ signed(row.ratingContributionAfter - row.ratingContributionBefore) }}</GamesRatingExplainer>
            </span>
          </div>

          <footer class="game-rating-analysis__total">
            <span class="game-rating-analysis__total-label">Player rating</span>
            <div>
              <strong :class="{ 'is-positive': player.ratingAfter - player.ratingBefore > 0, 'is-negative': player.ratingAfter - player.ratingBefore < 0 }">
                <GamesRatingExplainer :explanation="player.totalExplanation">{{ signed(player.ratingAfter - player.ratingBefore) }}</GamesRatingExplainer>
              </strong>
              <strong class="game-rating-analysis__total-value">
                <IconsPlayerRatingIcon :size="14" />{{ player.ratingAfter.toLocaleString('en-US', { maximumFractionDigits: 2 }) }}
              </strong>
            </div>
          </footer>
        </article>
      </div>
    </template>
    <p v-else class="game-rating-analysis__empty">Select a game to inspect its Player Rating impact.</p>
  </section>
</template>

<style lang="scss" scoped>
.game-rating-analysis {
  position: relative;
  padding: $spacing-4;
  background:
    radial-gradient(120% 40% at 50% 0%, rgba($color-accent, 0.05), transparent 60%),
    #050404;
  box-shadow: 0 20px 40px -18px rgba(0, 0, 0, 0.95);

  // Gilt top edge, like the dashboard chart panel.
  &::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 2px;
    background: linear-gradient(90deg, transparent, rgba($color-accent, 0.75) 20%, $color-accent-light 50%, rgba($color-accent, 0.75) 80%, transparent);
    pointer-events: none;
  }
}

.game-rating-analysis__header {
  display: grid;
  gap: 2px;
  margin-bottom: $spacing-4;
  padding-bottom: $spacing-3;
  border-bottom: 1px solid rgba($color-accent, 0.16);
}

.game-rating-analysis__eyebrow {
  @include ui-label(0.62rem);
  letter-spacing: 0.3em;
  color: $color-text-muted;
}

.game-rating-analysis__date {
  font-family: $font-family-display;
  font-size: 1.35rem;
  font-weight: $font-weight-semibold;
  letter-spacing: 0.06em;
  line-height: 1.15;
  font-variant-numeric: tabular-nums;
  color: $color-accent;
}

.game-rating-analysis__id {
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 0.66rem;
  color: rgba($color-text-muted, 0.6);
}

.game-rating-analysis__players {
  display: grid;
  // One column in a narrow panel, two side by side in the wide side drawer.
  grid-template-columns: repeat(auto-fill, minmax(min(320px, 100%), 1fr));
  align-items: start;
  gap: $spacing-3;
}

.game-rating-analysis__player {
  --metal: #{rgba($color-accent, 0.2)};

  position: relative;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.015);
  box-shadow: inset 0 0 0 1px rgba($border-color, 0.9);

  // Metal strip on top for the podium places, as on the ranking strip.
  &::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 2px;
    background: linear-gradient(90deg, transparent, var(--metal) 50%, transparent);
  }

  &--place-1 { --metal: #f3cd8a; }
  &--place-2 { --metal: #e6e8ec; }
  &--place-3 { --metal: #e9a774; }
}

.game-rating-analysis__player-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-3;
  padding: $spacing-3 $spacing-3 $spacing-2;
}

.game-rating-analysis__player-header div {
  display: grid;
  gap: 1px;
  min-width: 0;
}

.game-rating-analysis__player-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: $font-family-display;
  font-size: 0.92rem;
  font-weight: $font-weight-semibold;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: $color-text;
}

.game-rating-analysis__player-commander {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: $color-text-muted;
  font-size: $font-size-xs;
}

.game-rating-analysis__placement {
  flex-shrink: 0;
  font-family: $font-family-display;
  font-size: 1rem;
  font-weight: $font-weight-semibold;
  color: $color-text-muted;

  .game-rating-analysis__player--place-1 &,
  .game-rating-analysis__player--place-2 &,
  .game-rating-analysis__player--place-3 & {
    color: var(--metal);
  }
}

.game-rating-analysis__game-points {
  display: flex;
  justify-content: space-between;
  gap: $spacing-2;
  padding: 0 $spacing-3 $spacing-2;
  @include ui-label(0.58rem);
  letter-spacing: 0.12em;
  color: $color-text-muted;

  strong {
    margin-left: 4px;
    font-family: $font-family-base;
    font-size: 0.78rem;
    letter-spacing: normal;
    font-variant-numeric: tabular-nums;
    color: $color-text;

    &.game-rating-analysis__lpoints { color: #b795f7; }
  }
}

.game-rating-analysis__factor-head,
.game-rating-analysis__factor {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 94px 76px;
  gap: $spacing-2;
  align-items: center;
  padding: 5px $spacing-3;
  font-size: $font-size-xs;
}

.game-rating-analysis__factor-head {
  border-top: 1px solid rgba($border-color, 0.9);
  background: rgba(3, 3, 3, 0.7);
  @include ui-label(0.56rem);
  letter-spacing: 0.12em;
  color: $color-text-muted;

  span:not(:first-child) {
    text-align: right;
  }
}

.game-rating-analysis__factor {
  border-top: 1px solid rgba($border-color, 0.6);
  color: rgba($color-text, 0.85);
}

.game-rating-analysis__factor span:not(:first-child) {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.game-rating-analysis__total {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: $spacing-2;
  padding: $spacing-2 $spacing-3 $spacing-3;
  border-top: 1px solid rgba($color-accent, 0.3);
  background: linear-gradient(180deg, rgba($color-accent, 0.06), transparent);
}

.game-rating-analysis__total-label {
  @include ui-label(0.6rem);
  letter-spacing: 0.18em;
  color: $color-accent;
}

.game-rating-analysis__total > div {
  display: grid;
  justify-items: end;
  gap: 2px;
  font-size: $font-size-xs;
  font-variant-numeric: tabular-nums;
}

.game-rating-analysis__total-value {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-family: $font-family-display;
  font-size: 1.1rem;
  font-weight: $font-weight-semibold;
  color: $color-text;
}

.game-rating-analysis__empty {
  margin: 0;
  color: $color-text-muted;
  font-size: $font-size-sm;
  line-height: 1.5;
}

.game-rating-analysis__share {
  margin-left: 2px;
  font-size: 0.62rem;
  color: rgba($color-text-muted, 0.75);
  font-variant-numeric: tabular-nums;
}

.is-positive { color: #72d6a2; }
.is-negative { color: #f18a8a; }
</style>
