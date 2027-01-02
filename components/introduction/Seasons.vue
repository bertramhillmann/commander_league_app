<template>
  <IntroductionChapter
    eyebrow="Das Ligajahr"
    :title="`${ranges.length} Seasons, ein Ziel`"
    layout="flip"
    :lead="`Spiel in jeder Season mindestens ${SEASON_MINIMUM_GAMES} Partien, wann und mit wem, macht ihr selbst aus. Schlechter Start oder eine Season voll reingeschissen? Halb so wild: Jede Season beginnt mit frischem Rating, und alles ist wieder drin.`"
  >
    <div class="seasons">
      <div class="seasons__tabs" role="group" aria-label="Season wählen">
        <button
          v-for="(range, position) in ranges"
          :key="range.index"
          type="button"
          class="seasons__tab"
          :class="{ 'seasons__tab--on': position === chosen }"
          :aria-pressed="position === chosen"
          @click="chosen = position"
        >
          <span class="seasons__number">{{ position + 1 }}</span>
          <span class="seasons__start">{{ shortDay(range.startDate) }}</span>
        </button>
      </div>
      <div v-if="season" class="seasons__card" aria-live="polite">
        <p class="seasons__range">{{ germanDay(season.startDate) }} – {{ germanDay(season.endDate) }}</p>
        <ul>
          <li v-for="line in happenings" :key="line">{{ line }}</li>
        </ul>
      </div>
      <dl class="seasons__carry">
        <div><dt>Neue Chancen</dt><dd>Neue Season, neues Rating</dd></div>
        <div><dt>Grinde weiter</dt><dd>Kartenpool + Commander-MMR</dd></div>
      </dl>
    </div>
  </IntroductionChapter>
</template>

<script setup lang="ts">
import { germanDay, germanNumber } from '~/utils/introduction'
import { buildLeagueSeasonRanges, SEASON_MINIMUM_GAMES, type ShopRelease } from '~/utils/leagueSettings'

defineProps<{ active?: boolean, starter?: unknown }>()
defineEmits<{ next: [], starter: [value: unknown] }>()

const { settings } = useLeagueSettings()
const ranges = computed(() => buildLeagueSeasonRanges(settings.value.seasons))
const chosen = ref(0)
const season = computed(() => ranges.value[chosen.value])

const shortDay = (day: string) => `${Number(day.slice(8, 10))}.${Number(day.slice(5, 7))}.`

/** Whether a shop item goes on sale within the chosen season. */
function released(release: ShopRelease) {
  const range = season.value!
  return release.date ? release.date >= range.startDate && release.date <= range.endDate : release.season === range.index + 1
}

const COUNT_WORDS = ['null', 'ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf']
/** "sechs" Extra-Booster: the event's booster count, set by the admins. */
function boosterCountWord(count: number) {
  return COUNT_WORDS[count] ?? String(count)
}

// What the season brings: when power cards open up (rules 4.2) and the league's events.
const happenings = computed(() => {
  const range = season.value
  if (!range) return []
  const { shop, dates } = settings.value
  const lines: string[] = []
  if (range.index === 0) lines.push('Alle öffnen ihr Display und bauen das erste Deck.', 'Noch ohne Game Changer und Zweikartenkombos.')
  if (range.index === 1) lines.push('Jedes Deck darf einen Game Changer oder eine Zweikartenkombo spielen.')
  if (released(shop.commanderSlot2Release)) lines.push(`Zweiter Slot für Game Changer im Shop: ${germanNumber(shop.commanderSlot2Cost)} L‑Punkte.`)
  if (released(shop.commanderSlot3Release)) lines.push(`Dritter Slot für Game Changer im Shop: ${germanNumber(shop.commanderSlot3Cost)} L‑Punkte.`)
  for (const event of dates.drafts) {
    if (event.setName && event.date >= range.startDate && event.date <= range.endDate) {
      lines.push(`Ab ${germanDay(event.date)}: ${boosterCountWord(event.boosters)} Extra-Booster aus ${event.setName.replace('Universes Beyond (unannounced)', 'einem Universes-Beyond-Set')}.`)
    }
  }
  if (range.index === ranges.value.length - 1) lines.push(`Preisverleihung am ${germanDay(range.endDate)}.`)
  return lines
})
</script>

<style lang="scss" scoped>
.seasons {
  display: grid;
  gap: $spacing-3;

  &__tabs {
    display: grid;
    grid-auto-columns: minmax(0, 1fr);
    grid-auto-flow: column;
    gap: 6px;
  }

  &__tab {
    display: grid;
    justify-items: center;
    padding: $spacing-2 0;
    border: 1px solid rgba($color-accent, 0.25);
    background: rgba(10, 9, 8, 0.8);
    color: $color-text-muted;
    cursor: pointer;
    transition: background $transition-base, color $transition-base, border-color $transition-base;

    &--on {
      border-color: $color-arcane-light;
      background: linear-gradient(180deg, $color-arcane, $color-arcane-dark);
      color: $color-text;
    }
  }

  &__number {
    font-family: $font-family-display;
    font-size: 1.9rem;
    font-weight: $font-weight-semibold;
    line-height: 1.1;
  }

  &__start {
    font-size: $font-size-xs;
  }

  &__card {
    // Tall enough for the fullest season, so switching does not move the page.
    min-height: 11.5rem;
    padding: $spacing-4;
    border-top: 2px solid $color-arcane-light;
    background: linear-gradient(180deg, rgba($color-arcane, 0.2), rgba(10, 9, 8, 0.8) 60%);

    ul {
      display: grid;
      gap: $spacing-2;
      margin-top: $spacing-2;
      padding-left: 1.1rem;
      line-height: 1.4;
    }

    li::marker {
      color: $color-arcane-light;
    }
  }

  &__range {
    font-family: $font-family-display;
    font-size: $font-size-lg;
    font-weight: $font-weight-semibold;
  }

  &__carry {
    display: grid;
    grid-template-columns: 2fr 3fr;
    gap: $spacing-3;

    dt {
      @include ui-label(0.62rem);
      color: $color-accent;
    }

    dd {
      font-size: $font-size-sm;
      line-height: 1.4;
    }
  }
}

// Small phones: the lead already says what starts over.
@media (max-width: #{$breakpoint-lg - 1px}) and (max-height: 660px) {
  .seasons {
    &__number {
      font-size: 1.5rem;
    }

    &__card {
      min-height: 9.5rem;
      padding: $spacing-3;
    }

    &__carry {
      display: none;
    }
  }
}
</style>
