<template>
  <div class="page page--banlist">
    <UIOrnateHeading
      tag="h1"
      eyebrow="Regelwerk"
      title="Bannliste & Game Changer"
      :subtitle="`Beide Listen gelten für das ganze Ligajahr ${BANNED_LIST.season} so, wie sie hier stehen. Spätere Änderungen von Wizards zählen erst in der nächsten Saison.`"
    />

    <p class="banlist-note">
      Ein Klick öffnet die Karte auf Scryfall. Wie Game Changer Slots belegen, steht in den
      <NuxtLink to="/rules">Regeln</NuxtLink>.
    </p>

    <div class="banlist-tools">
      <input
        v-model="query"
        type="search"
        class="banlist-tools__search"
        placeholder="Kartenname, z. B. Mana Crypt"
        aria-label="Karten suchen"
        autocomplete="off"
        spellcheck="false"
      />
      <nav class="banlist-tools__jump" aria-label="Listen">
        <a href="#bannliste">Bannliste <span>{{ COMMANDER_BANNED_CARDS.length }}</span></a>
        <a href="#game-changer">Game Changer <span>{{ GAME_CHANGER_LIST.count }}</span></a>
      </nav>
    </div>

    <section id="bannliste" class="banlist-section" aria-labelledby="bannliste-title">
      <header class="banlist-section__head">
        <h2 id="bannliste-title" class="banlist-section__title">Commander-Bannliste</h2>
        <p class="banlist-section__text">Diese Karten dürfen in keinem Deck stehen, auch nicht als Commander oder im Maybeboard. Die App nimmt sie nicht an.</p>
        <p class="banlist-section__source">
          Stand {{ germanDate(BANNED_LIST.asOf) }} · Quelle:
          <a :href="BANNED_LIST.source" target="_blank" rel="noopener">Scryfall</a>
          <template v-if="BANNED_LIST.official">
            · <a :href="BANNED_LIST.official" target="_blank" rel="noopener">offizielle Liste bei Wizards</a>
          </template>
        </p>
      </header>
      <ul v-if="bannedShown.length" class="banlist-grid">
        <li v-for="card in bannedShown" :key="card.oracleId">
          <a :href="scryfallCardUrl(card)" target="_blank" rel="noopener" class="list-card list-card--banned" :title="`${card.name} auf Scryfall öffnen`">
            <img v-if="card.imageUrl" :src="card.imageUrl" :alt="card.name" loading="lazy" decoding="async" class="list-card__img" />
            <span v-else class="list-card__plate">{{ card.name }}</span>
          </a>
        </li>
      </ul>
      <p v-else class="banlist-empty">Keine Karte der Bannliste passt zu dieser Suche.</p>

      <div v-if="othersShown.length" class="banlist-others">
        <h3 class="banlist-others__title">Außerdem in allen Formaten verboten</h3>
        <div v-for="group in othersShown" :key="group.category" class="banlist-others__group">
          <p class="banlist-others__label"><strong>{{ group.title }}</strong> ({{ group.cards.length }}): {{ group.text }}</p>
          <p class="banlist-others__names">
            <template v-for="(card, index) in group.cards" :key="card.oracleId">
              <a :href="scryfallCardUrl(card)" target="_blank" rel="noopener">{{ card.name }}</a><template v-if="index < group.cards.length - 1">, </template>
            </template>
          </p>
        </div>
      </div>
    </section>

    <section id="game-changer" class="banlist-section" aria-labelledby="game-changer-title">
      <header class="banlist-section__head">
        <h2 id="game-changer-title" class="banlist-section__title">Game Changer</h2>
        <p class="banlist-section__text">Jeder Game Changer belegt in einem Deck einen Slot, auch als Commander. In Season 1 sind sie verboten.</p>
        <p class="banlist-section__source">
          Stand {{ germanDate(GAME_CHANGER_LIST.asOf) }} · Quelle:
          <a :href="GAME_CHANGER_LIST.source" target="_blank" rel="noopener">Scryfall</a>
        </p>
      </header>
      <ul v-if="changersShown.length" class="banlist-grid">
        <li v-for="card in changersShown" :key="card.oracleId">
          <a :href="scryfallCardUrl(card)" target="_blank" rel="noopener" class="list-card" :title="`${card.name} auf Scryfall öffnen`">
            <img v-if="card.imageUrl" :src="card.imageUrl" :alt="card.name" loading="lazy" decoding="async" class="list-card__img" />
            <span v-else class="list-card__plate">{{ card.name }}</span>
          </a>
        </li>
      </ul>
      <p v-else class="banlist-empty">Kein Game Changer passt zu dieser Suche.</p>
    </section>
  </div>
</template>

<script setup lang="ts">
import {
  BAN_CATEGORY_LABELS,
  BANNED_LIST,
  COMMANDER_BANNED_CARDS,
  GAME_CHANGER_LIST,
  germanDate,
  scryfallCardUrl,
  type SeasonListCard,
} from '~/utils/seasonCardLists'

// Readable without signing in, like the rules (middleware/auth.global.ts).
definePageMeta({ public: true })
// Now and then a riddle as a missive: RIDDLES IN THE DARK (composables/unlocks/useRiddle).
useRiddle()
useHead({ title: `Bannliste & Game Changer · LCL ${BANNED_LIST.season}` })

const query = ref('')

/** Found without typing the punctuation: "yawgmoths bargain", "nadu winged". */
function searchKey(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function matches(card: SeasonListCard) {
  const typed = searchKey(query.value)
  return !typed || searchKey([card.name, ...(card.faces ?? [])].join(' ')).includes(typed)
}

const bannedShown = computed(() => COMMANDER_BANNED_CARDS.filter(matches))
const changersShown = computed(() => GAME_CHANGER_LIST.cards.filter(matches))
const othersShown = computed(() => (Object.keys(BAN_CATEGORY_LABELS) as (keyof typeof BAN_CATEGORY_LABELS)[])
  .map((category) => ({
    category,
    ...BAN_CATEGORY_LABELS[category],
    cards: BANNED_LIST.cards.filter((card) => card.category === category && matches(card)),
  }))
  .filter((group) => group.cards.length))
</script>

<style lang="scss" scoped>
$banned-color: #e0605a;

.banlist-note {
  max-width: 46rem;
  margin: 0 auto $spacing-6;
  color: $color-text-muted;
  font-size: $font-size-sm;
  text-align: center;

  a {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
}

.banlist-tools {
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

  &__jump {
    display: flex;
    gap: $spacing-4;
    font-size: $font-size-sm;
    font-weight: $font-weight-semibold;

    span {
      opacity: 0.65;
    }
  }
}

.banlist-section {
  padding: $spacing-8 0 $spacing-4;
  scroll-margin-top: $spacing-8;

  & + & {
    border-top: 1px solid rgba($color-accent, 0.1);
  }

  &__head {
    max-width: 46rem;
    margin-bottom: $spacing-6;
  }

  &__title {
    margin: 0 0 $spacing-2;
    font-family: $font-family-ornament;
    font-size: $font-size-3xl;
    font-weight: $font-weight-normal;
    line-height: 1.1;
  }

  &__text {
    margin: 0 0 $spacing-2;
    color: rgba($color-text, 0.8);
    font-size: $font-size-sm;
    line-height: 1.6;
  }

  &__source {
    margin: 0;
    color: $color-text-muted;
    font-size: $font-size-xs;

    a {
      text-decoration: underline;
      text-underline-offset: 3px;
    }
  }
}

.banlist-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: $spacing-3;
  margin: 0;
  padding: 0;
  list-style: none;
}

.list-card {
  display: block;
  aspect-ratio: 63 / 88;
  border-radius: $card-radius;
  overflow: hidden;
  background: linear-gradient(180deg, #14110e, #0a0908);
  outline: 1px solid rgba($color-accent, 0.16);
  transition: transform $transition-fast, outline-color $transition-fast;

  &--banned {
    outline-color: rgba($banned-color, 0.45);
  }

  &__img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  &__plate {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    padding: $spacing-3;
    color: $color-text;
    font-weight: $font-weight-semibold;
    text-align: center;
  }

  &:hover,
  &:focus-visible {
    outline: 2px solid $color-accent;
    transform: translateY(-2px);
  }

  &--banned:hover,
  &--banned:focus-visible {
    outline-color: $banned-color;
  }
}

.banlist-empty {
  color: $color-text-muted;
  font-size: $font-size-sm;
}

.banlist-others {
  max-width: 46rem;
  margin-top: $spacing-8;
  color: $color-text-muted;
  font-size: $font-size-sm;
  line-height: 1.6;

  &__title {
    margin: 0 0 $spacing-3;
    color: $color-text;
    font-size: $font-size-base;
  }

  &__group + &__group {
    margin-top: $spacing-3;
  }

  &__label,
  &__names {
    margin: 0;
  }

  &__label strong {
    color: $color-text;
  }

  &__names a {
    color: inherit;
    text-decoration: underline;
    text-decoration-color: rgba($color-text-muted, 0.4);
    text-underline-offset: 3px;

    &:hover {
      color: $color-accent-light;
    }
  }
}

@media (max-width: $breakpoint-md) {
  .banlist-tools__search {
    max-width: none;
  }

  .banlist-grid {
    grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
    gap: $spacing-2;
  }
}
</style>
