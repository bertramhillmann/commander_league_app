<template>
  <!-- Cardpool cards dropped anywhere here go into the deck; deck rows dragged back to the cardpool leave it. -->
  <aside
    class="builder"
    :class="{ 'builder--drop': dropActive }"
    :style="{ '--deck-color': deckColor }"
    aria-label="Cards in deck"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <header class="builder__head">
      <p class="builder__eyebrow">
        {{ deck ? 'Deck building' : 'New deck' }}
        <span v-if="deck" class="builder__save" :class="`builder__save--${saveState ?? 'idle'}`" aria-live="polite">{{ saveLabel }}</span>
      </p>
      <h2 class="builder__title">
        <span class="builder__title-text" :title="deck ? deckDisplayName(deck) : undefined">{{ deck ? deckDisplayName(deck) : 'Cards in deck' }}</span>
        <button v-if="deck" type="button" class="builder__icon builder__rename" title="Rename deck" aria-label="Rename deck" @click="emit('rename')">✎</button>
      </h2>
      <button type="button" class="builder__end" :class="{ 'builder__end--live': deck }" @click="emit('end')">
        {{ deck ? 'End deck building' : 'Cancel new deck' }}
      </button>
    </header>

    <!-- The commander card(s), large: the deck's face while it is being built. -->
    <div v-if="commanderCards.length" class="builder__commanders" :class="{ 'builder__commanders--pair': commanderCards.length > 1 }">
      <figure v-for="card in commanderCards" :key="card.id" class="builder__commander" :data-card-key="card.id">
        <img v-if="card.imageUrl" :src="card.imageUrl" :alt="card.name" class="builder__commander-img" draggable="false" />
        <div v-else class="builder__commander-plate">{{ card.name }}</div>
      </figure>
    </div>

    <!-- Step 1: the commander is picked in the main area. -->
    <template v-if="!deck">
      <section class="builder__group">
        <h3 class="builder__group-title">Commander</h3>
        <ul v-if="pendingCommanders.length" class="builder__rows">
          <li v-for="entry in pendingCommanders" :key="entry.id" class="builder__row" :data-card-key="entry.id" data-instant-preview>
            <span class="builder__name">{{ entry.name }}</span>
            <span class="builder__cost">
              <img v-for="(symbol, index) in manaCostSymbols(entry.manaCost)" :key="index" :src="manaSymbolUrl(symbol)" :alt="symbol" class="builder__symbol" />
            </span>
          </li>
        </ul>
        <p v-else class="builder__hint">Choose a commander from your cardpool first.</p>
      </section>
    </template>

    <template v-else>
      <div class="builder__status" :class="validation?.valid ? 'builder__status--legal' : 'builder__status--faulty'">
        <span class="builder__count"><strong>{{ validation?.mainCount ?? 0 }}</strong> / {{ validation?.mainSize ?? COMMANDER_DECK_SIZE }}</span>
        <span v-if="identity" class="builder__identity" :title="`Colour identity: ${identity.join('') || 'colourless'}`">
          <img v-for="color in identitySymbols" :key="color" :src="manaSymbolUrl(color)" :alt="color" class="builder__symbol" />
        </span>
        <span
          class="builder__badge"
          :title="validation?.issues.join('\n') || 'Legal commander deck'"
        >{{ validation?.valid ? 'Legal' : 'Faulty' }}</span>
      </div>

      <!-- Add by name: cards of the cardpool within the commander's colours. -->
      <div class="builder__search">
        <input
          ref="searchInput"
          v-model="search"
          type="search"
          class="builder__input"
          placeholder="Add a card by name…"
          aria-label="Add a card by name"
          autocomplete="off"
          role="combobox"
          :aria-expanded="suggestions.length > 0"
          aria-controls="builder-suggestions"
          @keydown.down.prevent="moveActive(1)"
          @keydown.up.prevent="moveActive(-1)"
          @keydown.enter.prevent="addSuggestion(activeIndex)"
          @keydown.esc="search = ''"
        />
        <ul v-if="suggestions.length" id="builder-suggestions" class="builder__suggestions" role="listbox">
          <li
            v-for="(entry, index) in suggestions"
            :key="entry.id"
            role="option"
            class="builder__suggestion"
            :class="{ 'builder__suggestion--active': index === activeIndex, 'builder__suggestion--blocked': blocked(entry) }"
            :aria-disabled="blocked(entry) || undefined"
            :aria-selected="index === activeIndex"
            :data-card-key="entry.id"
            data-instant-preview
            @mousedown.prevent="addSuggestion(index)"
            @mouseenter="activeIndex = index"
          >
            <span class="builder__name">{{ entry.name }}</span>
            <span v-if="blocked(entry)" class="builder__suggestion-note">{{ entry.banned ? 'Banned' : 'No slot left' }}</span>
            <span v-else-if="deckCards.has(entry.id)" class="builder__suggestion-note">+1</span>
            <span class="builder__cost">
              <img v-for="(symbol, symbolIndex) in manaCostSymbols(entry.manaCost)" :key="symbolIndex" :src="manaSymbolUrl(symbol)" :alt="symbol" class="builder__symbol" />
            </span>
          </li>
        </ul>
        <p v-else-if="search.trim()" class="builder__hint builder__hint--search">
          No card in your cardpool matches “{{ search.trim() }}”<template v-if="identity"> within the commander's colours</template>.
        </p>
      </div>

      <label class="builder__sort">
        <span>Sort</span>
        <select v-model="sortKey" class="builder__select">
          <option value="color">Colour, then mana value</option>
          <option value="manaValue">Mana value</option>
          <option value="name">Name</option>
        </select>
      </label>

      <p v-if="deck.cards.length === 0" class="builder__hint">
        No cards yet. Click or drag a card from your cardpool, or add one by name.
      </p>

      <section v-for="group in groups" :key="group.name" class="builder__group" :class="{ 'builder__group--maybe': group.name === MAYBEBOARD_GROUP }">
        <h3 class="builder__group-title">
          {{ group.name }}
          <span class="builder__group-count">{{ group.count }}</span>
        </h3>
        <ul class="builder__rows">
          <li
            v-for="item in group.cards"
            :key="item.entry.id"
            class="builder__row"
            :class="{ 'builder__row--faulty': item.fault, 'builder__row--slot': item.mark, 'builder__row--slot-open': item.mark?.kind === 'combo-open' }"
            :data-card-key="item.entry.id"
            data-instant-preview
            :title="[item.entry.name, item.fault, item.mark?.title].filter(Boolean).join('\n')"
            draggable="true"
            @dragstart="onRowDragStart(item.entry.id, $event)"
          >
            <span v-if="item.basic" class="builder__qty">
              <button type="button" class="builder__icon" aria-label="One fewer" @click="emit('quantity', item.entry.id, item.quantity - 1)">−</button>
              <span class="builder__qty-value">{{ item.quantity }}</span>
              <button type="button" class="builder__icon" aria-label="One more" @click="emit('quantity', item.entry.id, item.quantity + 1)">+</button>
            </span>
            <span class="builder__name">{{ item.entry.name }}</span>
            <span v-if="item.mark" class="builder__slot">{{ item.mark.short }}</span>
            <span class="builder__cost">
              <img v-for="(symbol, index) in manaCostSymbols(item.entry.manaCost)" :key="index" :src="manaSymbolUrl(symbol)" :alt="symbol" class="builder__symbol" />
            </span>
            <button type="button" class="builder__icon builder__icon--remove" :aria-label="`Remove ${item.entry.name}`" title="Remove from deck" @click="emit('remove', item.entry.id)">×</button>
          </li>
        </ul>
      </section>

      <footer class="builder__footer">
        <button type="button" class="builder__delete" :disabled="deleting" @click="emit('delete')">
          {{ deleting ? 'Deleting…' : 'Delete deck' }}
        </button>
      </footer>
    </template>
  </aside>
</template>

<script setup lang="ts">
import {
  CARD_TYPE_GROUPS,
  cardNameKey,
  COMMANDER_DECK_SIZE,
  deckCardQuantity,
  deckCommanderName,
  deckDisplayName,
  DRAG_DECK_CARD,
  DRAG_POOL_CARD,
  isBasicLand,
  isCommanderCard,
  manaCostSymbols,
  splitCommanderNames,
  manaSymbolUrl,
  MAYBEBOARD_GROUP,
  sortCardpool,
  typeGroupForCard,
  type CardpoolColor,
  type CardpoolDeck,
  type CardpoolEntry,
  type DeckSlotMark,
  type DeckValidation,
} from '~/utils/cardpool'

const props = defineProps<{
  /** The deck being built; null while its commander is still being chosen. */
  deck: CardpoolDeck | null
  /** Commanders picked so far (before the deck exists). */
  pendingCommanders: CardpoolEntry[]
  /** The whole cardpool, by card key. */
  entries: Map<string, CardpoolEntry>
  validation: DeckValidation | null
  deckColor: string
  /** The commanders' colour identity, once known. */
  identity?: CardpoolColor[]
  /** Cards that may be added by name: the cardpool within the commander's colours. */
  searchPool: CardpoolEntry[]
  /** Cards in the deck's game changer / combo slots, by card key. */
  slotMarks?: Map<string, DeckSlotMark>
  /** Whether a card cannot be added now (a game changer without a slot left). */
  blocked: (entry: CardpoolEntry) => boolean
  saveState?: 'saving' | 'saved' | 'error'
  deleting?: boolean
}>()

const emit = defineEmits<{
  add: [key: string]
  remove: [key: string]
  quantity: [key: string, quantity: number]
  end: []
  delete: []
  rename: []
}>()

/**
 * The commander card(s) to show: those the rules found in the deck, else the
 * card(s) it is named after, else the picks of a deck still being started.
 */
const commanderCards = computed<CardpoolEntry[]>(() => {
  const deck = props.deck
  if (!deck) return props.pendingCommanders
  const commanderName = deckCommanderName(deck)
  const names = props.validation?.commanders.length
    ? props.validation.commanders
    : props.entries.has(cardNameKey(commanderName)) ? [commanderName] : splitCommanderNames(commanderName)
  return names.map((name) => props.entries.get(cardNameKey(name)) ?? { id: cardNameKey(name), name, quantity: 1 })
})

const WUBRG: CardpoolColor[] = ['W', 'U', 'B', 'R', 'G']
const identitySymbols = computed(() => {
  const identity = props.identity ?? []
  return identity.length ? WUBRG.filter((color) => identity.includes(color)) : ['C']
})

const saveLabel = computed(() => {
  if (props.saveState === 'saving') return 'Saving…'
  if (props.saveState === 'saved') return 'Saved'
  if (props.saveState === 'error') return 'Could not save'
  return ''
})

const deckCards = computed(() => new Map((props.deck?.cards ?? []).map((card) => [cardNameKey(card.name), card])))

// ── Cards grouped by type, sorted by colour then mana value (by default) ────

const sortKey = ref<'color' | 'manaValue' | 'name'>('color')

type BuilderRow = { entry: CardpoolEntry, quantity: number, basic: boolean, fault?: string, mark?: DeckSlotMark }

const groups = computed(() => {
  const deck = props.deck
  if (!deck) return []
  const commanderName = deckCommanderName(deck)
  const byGroup = new Map<string, BuilderRow[]>()
  for (const card of deck.cards) {
    const key = cardNameKey(card.name)
    // A card that left the cardpool still shows, by name, so it can be removed.
    const entry = props.entries.get(key) ?? { id: key, name: card.name, quantity: 1 }
    const group = card.group === MAYBEBOARD_GROUP
      ? MAYBEBOARD_GROUP
      : typeGroupForCard(entry.typeLine, isCommanderCard(card.name, commanderName))
    const rows = byGroup.get(group) ?? []
    rows.push({
      entry,
      quantity: deckCardQuantity(card),
      basic: isBasicLand(card.name),
      fault: props.validation?.faultyCards.get(key),
      mark: card.group === MAYBEBOARD_GROUP ? undefined : props.slotMarks?.get(key),
    })
    byGroup.set(group, rows)
  }

  return [...CARD_TYPE_GROUPS, MAYBEBOARD_GROUP].flatMap((name) => {
    const rows = byGroup.get(name)
    if (!rows?.length) return []
    const order = sortCardpool(rows.map((row) => row.entry), sortKey.value)
    const rank = new Map(order.map((entry, index) => [entry.id, index]))
    const cards = [...rows].sort((left, right) => rank.get(left.entry.id)! - rank.get(right.entry.id)!)
    return [{ name, cards, count: cards.reduce((sum, row) => sum + row.quantity, 0) }]
  })
})

// ── Drag and drop: cardpool cards in, deck rows out ─────────────────────────

const dropActive = ref(false)

function onRowDragStart(key: string, event: DragEvent) {
  if (!event.dataTransfer) return
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData(DRAG_DECK_CARD, key)
}

function isPoolDrag(event: DragEvent) {
  return Boolean(props.deck && event.dataTransfer?.types.includes(DRAG_POOL_CARD))
}

function onDragOver(event: DragEvent) {
  if (!isPoolDrag(event)) return
  event.preventDefault()
  event.dataTransfer!.dropEffect = 'copy'
  dropActive.value = true
}

function onDragLeave(event: DragEvent) {
  const related = event.relatedTarget as Node | null
  if (related && (event.currentTarget as Node).contains(related)) return
  dropActive.value = false
}

function onDrop(event: DragEvent) {
  dropActive.value = false
  if (!isPoolDrag(event)) return
  event.preventDefault()
  const key = event.dataTransfer!.getData(DRAG_POOL_CARD)
  if (key) emit('add', key)
}

// ── Add by name ──────────────────────────────────────────────────────────────

const MAX_SUGGESTIONS = 8
const search = ref('')
const activeIndex = ref(0)
const searchInput = ref<HTMLInputElement | null>(null)

const suggestions = computed(() => {
  const query = search.value.trim().toLowerCase()
  if (!query) return []
  return props.searchPool
    .filter((entry) => {
      if (!entry.name.toLowerCase().includes(query)) return false
      const inDeck = deckCards.value.get(entry.id)
      // Already in the deck: only basic lands (another copy) or a Maybeboard card (into the deck).
      return !inDeck || isBasicLand(entry.name) || inDeck.group === MAYBEBOARD_GROUP
    })
    .sort((left, right) => {
      const leftStarts = left.name.toLowerCase().startsWith(query) ? 0 : 1
      const rightStarts = right.name.toLowerCase().startsWith(query) ? 0 : 1
      return leftStarts - rightStarts || left.name.localeCompare(right.name)
    })
    .slice(0, MAX_SUGGESTIONS)
})

watch(search, () => (activeIndex.value = 0))

function moveActive(delta: 1 | -1) {
  const count = suggestions.value.length
  if (count) activeIndex.value = (activeIndex.value + delta + count) % count
}

function addSuggestion(index: number) {
  const entry = suggestions.value[index]
  if (!entry) return
  emit('add', entry.id)
  // Not added (the panel says why): the search stays, to pick something else.
  if (props.blocked(entry)) return
  search.value = ''
  searchInput.value?.focus()
}
</script>

<style lang="scss" scoped>
$maybe-color: #6fa8d6;
$faulty-color: #e0605a;
$slot-color: #c79bff;

.builder {
  --deck-color: #{$color-accent};

  display: flex;
  flex-direction: column;
  gap: $spacing-3;
  padding: $spacing-3;
  background: #070606;
  border: 1px solid $border-color;
  border-top: 2px solid var(--deck-color);
  transition: box-shadow 0.12s, background-color 0.12s;

  // A cardpool card is dragged over: dropping it adds it to the deck.
  &--drop {
    background: color-mix(in srgb, var(--deck-color) 8%, #070606);
    box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--deck-color) 70%, transparent);
  }

  // Eyebrow (with the save status), title on one line, then the end button full width.
  &__head {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  &__eyebrow {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: $spacing-2;
    margin: 0;
    @include ui-label(0.6rem);
    letter-spacing: 0.22em;
    color: $color-text-muted;
  }

  &__title {
    display: flex;
    align-items: center;
    gap: 4px;
    margin: 0;
    font-size: $font-size-lg;
    line-height: 1.2;
  }

  &__title-text {
    flex: 1;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__rename {
    flex: none;
    font-family: $font-family-base;
    text-transform: none;
  }

  // The commander, large, under the head; two partners side by side.
  &__commanders {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: $spacing-2;
    justify-items: center;

    &--pair {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  &__commander {
    width: 100%;
    max-width: 210px;
    margin: 0;
  }

  &__commander-img,
  &__commander-plate {
    display: block;
    width: 100%;
    aspect-ratio: 63 / 88;
    border-radius: 4.5% / 3.2%;
    box-shadow:
      0 0 0 1px rgba(0, 0, 0, 0.9),
      0 0 18px color-mix(in srgb, var(--deck-color) 30%, transparent),
      0 14px 30px -14px rgba(0, 0, 0, 0.95);
  }

  &__commander-plate {
    display: flex;
    align-items: flex-end;
    padding: $spacing-3;
    background: $color-bg-elevated;
    color: $color-text;
    font-family: $font-family-ui;
    font-size: $font-size-sm;
  }

  &__end {
    width: 100%;
    margin-top: $spacing-2;
    padding: 8px $spacing-3;
    border: 1px solid $color-accent;
    background: $color-accent;
    color: $color-text-inverse;
    @include ui-label(0.66rem);
    cursor: pointer;

    &:hover,
    &:focus-visible {
      background: $color-accent-light;
    }

    // While a deck is being built: the "Play a game" treatment in gilt. A bright
    // spark runs round the border and the plate glows unevenly.
    &--live {
      position: relative;
      padding: 10px $spacing-3;
      border-color: $color-accent-light;
      background: linear-gradient(180deg, $color-accent-light, $color-accent);
      @include ui-label(0.72rem);
      animation: end-glow 2.4s ease-in-out infinite;
      will-change: transform;

      &::before {
        content: '';
        position: absolute;
        inset: -2px;
        padding: 2px;
        background: conic-gradient(
          from var(--end-shimmer-angle),
          transparent 0deg,
          transparent 160deg,
          rgba($color-accent-dark, 0.7) 230deg,
          $color-accent 290deg,
          $color-accent-light 330deg,
          #fff4d6 352deg,
          transparent 360deg
        );
        -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
        -webkit-mask-composite: xor;
        mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
        animation: end-shimmer 2.6s linear infinite;
        pointer-events: none;
      }

      &:hover,
      &:focus-visible {
        background: linear-gradient(180deg, #fff1cf, $color-accent-light);
        box-shadow: 0 0 18px rgba($color-accent-light, 0.6);
      }

      @media (prefers-reduced-motion: reduce) {
        &,
        &::before {
          animation: none;
        }
      }
    }
  }

  &__footer {
    margin-top: $spacing-2;
    padding-top: $spacing-3;
    border-top: 1px solid $border-color;
  }

  &__delete {
    width: 100%;
    padding: 7px $spacing-3;
    border: 1px solid rgba($color-danger, 0.45);
    background: transparent;
    color: $color-danger;
    @include ui-label(0.64rem);
    cursor: pointer;

    &:hover:not(:disabled),
    &:focus-visible {
      border-color: $color-danger;
      background: rgba($color-danger, 0.1);
    }

    &:disabled {
      opacity: 0.5;
      cursor: progress;
    }
  }

  &__status {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px $spacing-2;
    padding: 6px $spacing-2;
    border: 1px solid $border-color;
    font-size: $font-size-sm;
    color: $color-text-muted;

    strong {
      color: $color-text;
      font-size: $font-size-base;
    }

    &--faulty {
      border-color: rgba($faulty-color, 0.35);
    }
  }

  &__identity {
    display: inline-flex;
    gap: 2px;
  }

  &__badge {
    padding: 1px 7px;
    border-radius: $border-radius-full;
    @include ui-label(0.58rem);
    letter-spacing: 0.12em;
    cursor: help;

    .builder__status--legal & {
      background: rgba($color-success, 0.14);
      color: $color-success;
    }

    .builder__status--faulty & {
      background: rgba($faulty-color, 0.16);
      color: $faulty-color;
    }
  }

  &__save {
    font-family: $font-family-base;
    font-size: $font-size-xs;
    letter-spacing: normal;
    text-transform: none;

    &--saved { color: $color-success; }
    &--error { color: $color-danger; }
  }

  &__search {
    position: relative;
  }

  &__input,
  &__select {
    width: 100%;
    padding: 7px 10px;
    border: 1px solid $border-color-strong;
    border-radius: $border-radius-sm;
    background: rgba(3, 3, 3, 0.8);
    color: $color-text;
    font: inherit;
    font-size: $font-size-sm;

    &:focus {
      outline: none;
      border-color: $color-accent;
    }
  }

  &__suggestions {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    right: 0;
    z-index: 20;
    margin: 0;
    padding: 4px 0;
    list-style: none;
    border: 1px solid $border-color-strong;
    background: #0a0908;
    box-shadow: 0 14px 30px -10px rgba(0, 0, 0, 0.9);
  }

  &__suggestion {
    display: flex;
    align-items: center;
    gap: $spacing-2;
    padding: 5px 10px;
    font-size: $font-size-sm;
    cursor: pointer;

    &--active {
      background: rgba($color-accent, 0.12);
      color: #fff;
    }
  }

  &__suggestion--blocked {
    color: $color-text-muted;
    cursor: not-allowed;

    .builder__name,
    .builder__cost {
      opacity: 0.45;
      filter: grayscale(1);
    }
  }

  &__suggestion-note {
    flex: none;
    @include ui-label(0.58rem);
    color: $color-accent;
  }

  &__sort {
    display: flex;
    align-items: center;
    gap: $spacing-2;
    @include ui-label(0.62rem);
    color: $color-text-muted;

    .builder__select {
      flex: 1;
      width: auto;
      padding: 4px 8px;
      font-size: $font-size-xs;
    }
  }

  &__hint {
    color: $color-text-muted;
    font-size: $font-size-sm;

    &--search {
      margin-top: 6px;
      font-size: $font-size-xs;
    }
  }

  &__group {
    display: flex;
    flex-direction: column;
    gap: 2px;

    &--maybe .builder__group-title {
      color: $maybe-color;
    }
  }

  &__group-title {
    display: flex;
    align-items: center;
    gap: $spacing-2;
    margin: 0 0 2px;
    padding-bottom: 3px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    font-family: $font-family-ui;
    font-size: $font-size-sm;
    font-weight: $font-weight-semibold;
  }

  &__group-count {
    min-width: 20px;
    padding: 0 6px;
    border-radius: $border-radius-full;
    background: rgba(255, 255, 255, 0.06);
    font-size: $font-size-xs;
    font-weight: $font-weight-medium;
    color: $color-text-muted;
    text-align: center;
  }

  &__rows {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  &__row {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 26px;
    padding: 2px 4px;
    font-size: $font-size-sm;
    line-height: 1.2;

    &[draggable='true'] {
      cursor: grab;
    }

    &:hover {
      background: rgba(255, 255, 255, 0.04);

      .builder__icon--remove {
        opacity: 1;
      }
    }

    // In one of the deck's game changer / combo slots.
    &--slot {
      background: rgba($slot-color, 0.1);
      box-shadow: inset 2px 0 0 $slot-color;

      &:hover {
        background: rgba($slot-color, 0.16);
      }
    }

    &--slot-open {
      background: transparent;
      box-shadow: inset 2px 0 0 rgba($slot-color, 0.4);
    }

    &--faulty .builder__name {
      color: $faulty-color;
    }
  }

  &__slot {
    flex: none;
    padding: 0 4px;
    border: 1px solid rgba($slot-color, 0.55);
    color: $slot-color;
    @include ui-label(0.54rem);
    letter-spacing: 0.06em;
    white-space: nowrap;
  }

  &__name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__cost {
    display: inline-flex;
    flex: none;
    gap: 1px;
  }

  &__symbol {
    width: 14px;
    height: 14px;
  }

  &__qty {
    display: inline-flex;
    align-items: center;
    gap: 2px;
  }

  &__qty-value {
    min-width: 18px;
    font-variant-numeric: tabular-nums;
    text-align: center;
  }

  &__icon {
    width: 20px;
    height: 20px;
    padding: 0;
    border: 1px solid transparent;
    background: transparent;
    color: $color-text-muted;
    font-size: 0.85rem;
    line-height: 1;
    cursor: pointer;

    &:hover {
      border-color: $border-color-strong;
      color: $color-accent;
    }

    &--remove {
      opacity: 0.35;

      &:hover,
      &:focus-visible {
        opacity: 1;
        color: $color-danger;
      }
    }
  }
}

@property --end-shimmer-angle {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}

@keyframes end-shimmer {
  to { --end-shimmer-angle: 360deg; }
}

@keyframes end-glow {
  0%, 100% {
    box-shadow: inset 0 0 6px rgba(#fff4d6, 0.35), 0 0 6px rgba($color-accent, 0.3);
  }
  30% {
    box-shadow: inset 0 0 10px rgba(#fff4d6, 0.55), 0 0 14px rgba($color-accent-light, 0.5);
  }
  45% {
    box-shadow: inset 0 0 7px rgba(#fff4d6, 0.4), 0 0 8px rgba($color-accent, 0.35);
  }
  70% {
    box-shadow: inset 0 0 12px rgba(#fff4d6, 0.6), 0 0 18px rgba($color-accent-light, 0.55);
  }
}
</style>
