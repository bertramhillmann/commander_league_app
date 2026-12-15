<template>
  <div class="cmd-meta" :class="`cmd-meta--${commanderMmrTier}`">
    <!-- Art crop, fading into the card body -->
    <div class="cmd-meta__art">
      <img
        v-if="imageUrl"
        :src="imageUrl"
        :alt="commanderName"
        class="cmd-meta__art-img"
      />
      <div v-else class="cmd-meta__art-placeholder" />
    </div>

    <!-- Identity -->
    <div class="cmd-meta__header">
      <span class="cmd-meta__player">{{ displayName(playerName) }}</span>
      <span class="cmd-meta__name">{{ commanderName }}</span>
      <span v-if="showCommanderTitles" class="cmd-meta__title">{{ commanderTitle.name }}</span>
    </div>

    <!-- MMR + tier -->
    <div v-if="commanderMmr > 0" class="cmd-meta__rating">
      <span class="cmd-meta__mmr">
        <IconsMmrIcon :size="14" />{{ Math.round(commanderMmr) }}
        <span class="cmd-meta__mmr-unit">MMR</span>
      </span>
      <span class="cmd-meta__tier">
        <IconsTierIcon :tier="commanderMmrTier" :size="16" />
        <span class="cmd-meta__tier-label">{{ commanderMmrTierLabel }}</span>
      </span>
    </div>

    <!--<div class="cmd-meta__title-copy">
      <div class="cmd-meta__title-description">{{ commanderTitle.description }}</div>
      <div class="cmd-meta__title-reason">{{ commanderTitle.reason }}</div>
    </div>-->

    <!-- Stats -->
    <dl class="cmd-meta__stats">
      <div class="cmd-meta__stat">
        <dt>Games</dt>
        <dd>{{ totalGames }}</dd>
      </div>
      <div class="cmd-meta__stat cmd-meta__stat--gold">
        <dt>1st</dt>
        <dd>{{ firstPlaces }}</dd>
      </div>
      <div class="cmd-meta__stat cmd-meta__stat--silver">
        <dt>2nd</dt>
        <dd>{{ secondPlaces }}</dd>
      </div>
      <div class="cmd-meta__stat cmd-meta__stat--last">
        <dt>Last</dt>
        <dd>{{ lastPlaces }}</dd>
      </div>
    </dl>

    <div class="cmd-meta__summary">
      <div class="cmd-meta__summary-item">
        <span class="cmd-meta__summary-val">{{ formatAveragePoints(avgPoints) }}</span>
        <span class="cmd-meta__summary-lbl">Avg pts</span>
      </div>
      <div class="cmd-meta__summary-item">
        <span class="cmd-meta__summary-val">{{ winRatePct }}%</span>
        <span class="cmd-meta__summary-lbl">Win rate</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { compareGamesChronological } from '~/composables/useLeagueState'
import { getCommanderTierFromMMR, type CommanderMMRTier } from '~/composables/useCommanderMMR'
import { formatAveragePoints } from '~/utils/averagePoints'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { getCommanderTitleSummary } from '~/utils/titles'

const { displayName } = usePlayerNames()

const props = defineProps<{
  playerName: string
  commanderName: string
}>()

const { commanders, gameRecords, games, commanderTitleSelections, standings } = useLeagueState()

// Commander titles are hidden for now; flip this to bring them back.
const showCommanderTitles = false
const { getCommanderImage } = useImageCache()

// ── Card image ─────────────────────────────────────────────────────────────────

const imageUrl = ref<string | null>(null)

watch(
  () => props.commanderName,
  async (name) => {
    imageUrl.value = await getCommanderImage(name, 'art_crop')
  },
  { immediate: true },
)

// ── Records (shared by tier + stats) ──────────────────────────────────────────

const commanderRecords = computed(() =>
  Object.values(gameRecords.value[props.playerName] ?? {}).filter(
    (r) => r.commander === props.commanderName,
  ),
)

const commanderMmr = computed(() =>
  commanderRecords.value[commanderRecords.value.length - 1]?.commanderMMRAfter ?? 0,
)

const commanderMmrTier = computed((): CommanderMMRTier =>
  getCommanderTierFromMMR(commanderMmr.value),
)

const commanderMmrTierLabel = computed(() => {
  return commanderMmrTier.value.charAt(0).toUpperCase() + commanderMmrTier.value.slice(1)
})

const commanderTitle = computed(() =>
  getCommanderTitleSummary({
    playerName: props.playerName,
    commanderName: props.commanderName,
    commanderRecords: commanderRecords.value,
    playerRecords: Object.values(gameRecords.value[props.playerName] ?? {}),
    allRecords: Object.values(gameRecords.value).flatMap((entry) => Object.values(entry)),
    games: [...games.value].sort(compareGamesChronological),
    standings: standings.value,
  }, commanderTitleSelections.value[normalizeDeckIdentityKey(props.playerName)]?.[normalizeDeckIdentityKey(props.commanderName)]).displayTitle,
)

// ── Game stats ─────────────────────────────────────────────────────────────────

const totalGames = computed(() => commanderRecords.value.length)
const firstPlaces = computed(() => commanderRecords.value.filter((r) => r.placement === 1).length)
const secondPlaces = computed(() => commanderRecords.value.filter((r) => r.placement === 2).length)
const lastPlaces = computed(() =>
  commanderRecords.value.filter((r) => r.placement === r.playerCount).length,
)
const avgPoints = computed(() => {
  if (totalGames.value === 0) return 0
  const total = commanderRecords.value.reduce((s, r) => s + r.basePoints, 0)
  return Math.round((total / totalGames.value) * 1000) / 1000
})

const winRatePct = computed(() =>
  totalGames.value > 0 ? Math.round((firstPlaces.value / totalGames.value) * 100) : 0,
)
</script>

<style lang="scss" scoped>
// Same language as the podium cards on /players: near-black plate, gilt strip
// along the top, art fading into the body, hairline-separated stat cells.
.cmd-meta {
  --tier-color: #{$color-accent};

  position: relative;
  width: 260px;
  padding-bottom: $spacing-4;
  overflow: hidden;
  // Frosted glass: translucent plate that blurs whatever sits behind it.
  background: linear-gradient(180deg, rgba(14, 12, 10, 0.62), rgba(5, 4, 4, 0.78));
  backdrop-filter: blur(14px) saturate(1.2);
  -webkit-backdrop-filter: blur(14px) saturate(1.2);
  color: $color-text;
  box-shadow:
    inset 0 1px 0 rgba(255, 240, 214, 0.06),
    0 0 0 1px rgba($color-accent, 0.22),
    0 20px 40px -14px rgba(0, 0, 0, 0.9);

  &::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 2px;
    z-index: 2;
    background: linear-gradient(90deg, $color-accent-dark, $color-accent-light 50%, $color-accent-dark);
  }

  &--god      { --tier-color: #{$tier-god-color}; }
  &--legend   { --tier-color: #{$tier-legend-color}; }
  &--diamond  { --tier-color: #{$tier-diamond-color}; }
  &--platinum { --tier-color: #{$tier-platinum-color}; }
  &--gold     { --tier-color: #{$tier-gold-color}; }
  &--silver   { --tier-color: #{$tier-silver-color}; }
  &--bronze   { --tier-color: #{$tier-bronze-color}; }
  &--trash    { --tier-color: #{$color-text-muted}; }

  &__art {
    position: relative;
    height: 160px;
    overflow: hidden;
  }

  // Fade the art out with a mask so the frosted plate shows through below it.
  &__art-img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center 20%;
    filter: saturate(0.9) contrast(1.05);
    -webkit-mask-image: linear-gradient(180deg, #000 40%, transparent 100%);
    mask-image: linear-gradient(180deg, #000 40%, transparent 100%);
  }

  &__art-placeholder {
    width: 100%;
    height: 100%;
    background: linear-gradient(160deg, #1a1714, #080707);
  }

  &__header {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    margin-top: -2rem;
    padding: 0 $spacing-4;
  }

  &__player {
    @include ui-label(0.6rem);
    letter-spacing: 0.22em;
    color: $color-accent;
  }

  // Long commander names wrap to a second line before truncating.
  &__name {
    max-width: 100%;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    font-family: $font-family-display;
    font-size: 1.05rem;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.05em;
    line-height: 1.2;
    text-transform: uppercase;
    color: #f6eddc;
  }

  &__title {
    margin-top: $spacing-1;
    padding: 3px 8px;
    border: 1px solid rgba($color-accent, 0.35);
    background: rgba($color-accent, 0.06);
    @include ui-label(0.58rem);
    color: $color-accent-light;
  }

  &__rating {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: $spacing-2;
    margin: $spacing-3 $spacing-4 0;
    padding-top: $spacing-3;
    border-top: 1px solid rgba($color-accent, 0.14);
  }

  &__mmr {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-family: $font-family-display;
    font-size: 1.4rem;
    font-weight: $font-weight-semibold;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    color: $color-mmr;
  }

  &__mmr-unit {
    @include ui-label(0.58rem);
    color: $color-text-muted;
  }

  &__tier {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  &__tier-label {
    @include ui-label(0.62rem);
    color: var(--tier-color);
  }

  &__title-copy {
    padding: 0 $spacing-4 $spacing-2;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  &__title-description,
  &__title-reason {
    font-size: 10px;
    line-height: 1.45;
  }

  &__title-description {
    color: $color-text;
  }

  &__title-reason {
    color: $color-text-muted;
  }

  // Stat strips: bordered cells on the same inset as the rest of the card.
  // Borders instead of a 1px-gap background so the glass stays see-through.
  &__stats,
  &__summary {
    display: grid;
    margin: $spacing-3 $spacing-4 0;
    border: 1px solid rgba($color-accent, 0.14);
    background: rgba(0, 0, 0, 0.28);
  }

  &__stats {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  // Sits flush under the stats strip, sharing its bottom border as the divider.
  &__summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    margin-top: 0;
    border-top: 0;
  }

  &__stat,
  &__summary-item {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    min-width: 0;
    padding: $spacing-2 4px;

    & + & {
      border-left: 1px solid rgba($color-accent, 0.14);
    }
  }

  &__stat {
    dt {
      @include ui-label(0.56rem);
      color: $color-text-muted;
    }

    dd {
      margin: 0;
      font-family: $font-family-ui;
      font-size: $font-size-sm;
      font-weight: $font-weight-semibold;
      line-height: 1;
      font-variant-numeric: tabular-nums;
      color: $color-text;
    }

    &--gold dd   { color: #f3cd8a; }
    &--silver dd { color: #e6e8ec; }
    &--last dd   { color: $color-primary-light; }
  }

  &__summary-val {
    font-family: $font-family-display;
    font-size: 1.2rem;
    font-weight: $font-weight-semibold;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    color: $color-accent;
  }

  &__summary-lbl {
    @include ui-label(0.56rem);
    white-space: nowrap;
    color: $color-text-muted;
  }
}
</style>
