<template>
  <!-- Hover previews cover the cards and the deck building list beside them. -->
  <section
    class="cardpool"
    :class="{ 'cardpool--with-decks': isOwner }"
    :style="stickyTop ? { '--cardpool-sticky-top': `${stickyTop}px` } : undefined"
    aria-labelledby="cardpool-title"
    @mouseover="onPreviewOver"
    @mousemove="onPreviewMove"
    @mouseleave="hidePreview"
    @dragstart="hidePreview"
  >
    <div class="cardpool__main">
      <header class="cardpool__header">
        <div>
          <p class="cardpool__eyebrow">
            <template v-if="building">Deck building · {{ playerName }}</template>
            <template v-else-if="selectedDeck">Deck · {{ playerName }}</template>
            <template v-else>{{ playerName }}'s collection</template>
          </p>
          <h2 id="cardpool-title" class="cardpool__title">
            <template v-if="building?.step === 'commander'">New deck</template>
            <template v-else>{{ selectedDeck?.commanderName ?? 'Cardpool' }}</template>
          </h2>
        </div>
        <dl class="cardpool__summary">
          <div v-for="item in summaryItems" :key="item.label" class="cardpool__summary-item">
            <dt>{{ item.label }}</dt>
            <dd>{{ item.value }}</dd>
          </div>
        </dl>
      </header>

      <PlayersCardpoolFilters
        v-model:query="query"
        v-model:colors="activeColors"
        v-model:mana-values="activeManaValues"
        v-model:rarity="rarity"
        v-model:sort-key="sortKey"
        :show-sort="!selectedDeck || Boolean(building)"
        :disabled="isEmpty"
      />

      <div v-if="showTradeBar && tradeWithPlayer" class="cardpool-trade-bar" role="status">
        <span class="cardpool-trade-bar__sigil" aria-hidden="true">⇄</span>
        <div class="cardpool-trade-bar__text">
          <p class="cardpool-trade-bar__title">
            Trade in progress with <strong>{{ playerName }}</strong>
            <span class="cardpool-trade-bar__count">{{ requestedKeys.size }} picked</span>
          </p>
          <p class="cardpool-trade-bar__hint">Right-click a card and choose “Request for trade”.</p>
        </div>
        <button type="button" class="cardpool-trade-bar__button" @click="backToTrade">Back to trade →</button>
        <button type="button" class="cardpool-trade-bar__close" aria-label="Hide" @click="pickingFor = null">×</button>
      </div>

      <p v-if="cardDataProgress" class="cardpool__loading" aria-live="polite">
        Loading card data… {{ cardDataProgress.loaded }} / {{ cardDataProgress.total }}
      </p>

      <div v-if="isEmpty" class="cardpool__empty">
        <svg viewBox="0 0 120 120" class="cardpool__empty-sigil" aria-hidden="true">
          <g fill="none" stroke="currentColor" stroke-width="1.2">
            <rect x="34" y="26" width="44" height="62" transform="rotate(-10 56 57)" opacity="0.45" />
            <rect x="42" y="28" width="44" height="62" transform="rotate(6 64 59)" opacity="0.7" />
            <rect x="38" y="30" width="44" height="62" />
            <path d="M60 50 L66 61 L60 72 L54 61 Z" />
          </g>
        </svg>
        <h3 class="cardpool__empty-title">The vault is still sealed</h3>
        <p class="cardpool__empty-text">
          <template v-if="loading">Opening the vault…</template>
          <template v-else-if="isOwner">Cards you own appear here once they are added to your cardpool.</template>
          <template v-else>{{ playerName }} has no free cards in the cardpool right now.</template>
        </p>
      </div>

      <!-- Deck building, step 1: the commander (and a partner, if it has one). -->
      <template v-else-if="building?.step === 'commander'">
        <div class="cardpool-build-bar" role="status">
          <div class="cardpool-build-bar__text">
            <strong>{{ commanderStepTitle }}</strong>
            <span>{{ commanderStepHint }}</span>
          </div>
          <ul v-if="commanderPicks.length" class="cardpool-build-bar__picks">
            <li v-for="entry in commanderPicks" :key="entry.id" class="cardpool-build-bar__pick">
              {{ entry.name }}
              <button type="button" class="cardpool-build-bar__unpick" :aria-label="`Remove ${entry.name}`" @click="toggleCommanderPick(entry.id)">×</button>
            </li>
          </ul>
          <button
            type="button"
            class="cardpool-build-bar__button"
            :disabled="commanderPicks.length === 0"
            @click="confirmCommanders"
          >
            Confirm commander{{ commanderPicks.length > 1 ? 's' : '' }}
          </button>
        </div>
        <p v-if="commanderChoices.length === 0" class="cardpool__no-match">
          <template v-if="cardDataProgress">Loading card data…</template>
          <template v-else-if="allCommanderEntries.length === 0">There are no legendary creatures in your cardpool yet.</template>
          <template v-else>No commanders match these filters.</template>
        </p>
        <ul v-else class="cardpool__grid cardpool__grid--pickable" @click="onCommanderGridClick">
          <PlayersCardpoolCardTile
            v-for="card in commanderChoices"
            :key="card.id"
            :entry="card"
            v-bind="decorateCommanderChoice(card)"
          />
        </ul>
      </template>

      <!-- Deck building, step 2: a click on a card adds it to the deck. -->
      <template v-else-if="building && buildingDeck">
        <div class="cardpool-build-bar" role="status">
          <div class="cardpool-build-bar__text">
            <strong>Click a card to add it to {{ buildingDeck.commanderName }}.</strong>
            <span>{{ buildIdentityNote }} Right-click for the Maybeboard.</span>
          </div>
          <button type="button" class="cardpool-build-bar__button" @click="endBuilding">End deck building</button>
        </div>
        <p v-if="buildPoolCards.length === 0" class="cardpool__no-match">
          No cards in your cardpool match these filters and the commander's colours.
        </p>
        <ul v-else class="cardpool__grid cardpool__grid--pickable" @click="onBuildGridClick" @contextmenu="onCardContextMenu">
          <PlayersCardpoolCardTile
            v-for="card in buildPoolCards"
            :key="card.id"
            :entry="card"
            v-bind="decorateBuildCard(card)"
          />
        </ul>
      </template>

      <template v-else-if="selectedDeck">
        <p v-if="hiddenDeckCards" class="cardpool__filter-note" role="status">
          {{ hiddenDeckCards }} card{{ hiddenDeckCards === 1 ? '' : 's' }} of this deck {{ hiddenDeckCards === 1 ? 'is' : 'are' }} hidden by the filters.
          <button type="button" class="cardpool__filter-clear" @click="clearFilters">Show all</button>
        </p>
        <PlayersCardpoolDeckView
          :deck="selectedDeck"
          :entries="entriesByKey"
          :visible-keys="visibleKeys"
          :decorate="decorateCard"
          :deck-color="deckColors.get(selectedDeck.commanderNameKey) ?? DECK_COLOR_PALETTE[0]!"
          :validation="selectedValidation!"
          :save-state="saveState[selectedDeck.commanderNameKey]"
          :importing="importingKey === selectedDeck.commanderNameKey"
          @update="updateDeck"
          @import="importDeck(selectedDeck.commanderNameKey)"
          @menu="onDeckMenu"
          @edit="startEditing(selectedDeck.commanderNameKey)"
        />
      </template>

      <p v-else-if="visibleCards.length === 0" class="cardpool__no-match">
        No cards match these filters.
      </p>

      <!-- Right click a card for its actions (not in deck building, where the deck view has its own). -->
      <ul v-else class="cardpool__grid" @contextmenu="onCardContextMenu">
        <PlayersCardpoolCardTile
          v-for="card in visibleCards"
          :key="card.id"
          :entry="card"
          v-bind="decorateCard(card)"
        />
      </ul>

      <p v-if="importError" class="cardpool__error" role="alert">{{ importError }}</p>
    </div>

    <div v-if="isOwner" class="cardpool__aside">
      <PlayersCardpoolDeckBuilder
        v-if="building"
        :deck="buildingDeck"
        :pending-commanders="commanderPicks"
        :entries="entriesByKey"
        :validation="buildingDeck ? deckValidations.get(buildingDeck.commanderNameKey) ?? null : null"
        :deck-color="buildingDeck ? deckColors.get(buildingDeck.commanderNameKey) ?? DECK_COLOR_PALETTE[0]! : DECK_COLOR_PALETTE[0]!"
        :identity="buildIdentity"
        :search-pool="buildSearchPool"
        :save-state="buildingDeck ? saveState[buildingDeck.commanderNameKey] : undefined"
        :deleting="Boolean(buildingDeck) && deletingKey === buildingDeck?.commanderNameKey"
        @add="addToBuildingDeck($event, '')"
        @remove="removeFromBuildingDeck"
        @quantity="setBuildingQuantity"
        @end="endBuilding"
        @delete="buildingDeck && deleteDeck(buildingDeck.commanderNameKey)"
      />
      <PlayersCardpoolDeckList
        v-else
        :decks="decks"
        :colors="deckColors"
        :validations="deckValidations"
        :selected-key="selectedKey"
        :total-cards="allEntries.length"
        :saving-state="saveState"
        :highlighted="hoveredDecks"
        @select="selectedKey = $event"
        @new-deck="startNewDeck"
        @menu="openDeckListMenu"
      />
    </div>

    <PlayersCardpoolContextMenu
      :open="deckListMenu.key !== null"
      :title="deckListMenuDeck?.commanderName ?? ''"
      :items="deckListMenuItems"
      :x="deckListMenu.x"
      :y="deckListMenu.y"
      @select="onDeckListMenuSelect"
      @close="deckListMenu.key = null"
    />

    <PlayersCardpoolContextMenu
      :open="cardMenu.key !== null"
      :title="cardMenuEntry?.name ?? ''"
      :items="cardMenuItems"
      :x="cardMenu.x"
      :y="cardMenu.y"
      @select="onCardMenuSelect"
      @close="cardMenu.key = null"
    />

    <PlayersCardpoolPrintingPicker
      :card-name="printingPicker.key ? entriesByKey.get(printingPicker.key)?.name ?? null : null"
      :current="printingPicker.key ? entriesByKey.get(printingPicker.key)?.printing : undefined"
      :current-id="printingPicker.key ? scryfallCards.get(printingPicker.key)?.id : undefined"
      :saving="printingPicker.saving"
      :error="printingPicker.error"
      @select="switchPrinting"
      @close="printingPicker.key = null"
    />

    <Teleport to="body">
      <p v-if="toast" class="cardpool-toast" role="status">{{ toast }}</p>
      <img
        v-if="previewEntry?.imageUrl"
        :src="previewEntry.imageUrl"
        :alt="previewEntry.name"
        class="cardpool-preview"
        :style="{ left: `${preview.x}px`, top: `${preview.y}px` }"
      />

      <!-- Commander confirmation: centered over the blurred page. -->
      <Transition name="commander-dialog">
        <div
          v-if="commanderDialogOpen && commanderPicks.length"
          class="commander-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="commander-dialog-title"
          @click.self="cancelCommanderPick"
        >
          <div class="commander-dialog__panel">
            <p class="commander-dialog__eyebrow">New deck</p>
            <h2 id="commander-dialog-title" class="commander-dialog__title">
              Your commander{{ commanderPicks.length > 1 ? 's' : '' }}
            </h2>

            <div class="commander-dialog__cards">
              <figure v-for="entry in commanderPicks" :key="entry.id" class="commander-dialog__card">
                <img v-if="entry.imageUrl" :src="entry.imageUrl" :alt="entry.name" class="commander-dialog__img" draggable="false" />
                <div v-else class="commander-dialog__plate">
                  <span>{{ entry.name }}</span>
                  <small v-if="entry.typeLine">{{ entry.typeLine }}</small>
                </div>
                <figcaption class="commander-dialog__name">{{ entry.name }}</figcaption>
              </figure>
            </div>

            <p v-if="canAddPartner" class="commander-dialog__note">
              {{ commanderPicks[0]!.name }} can share the command zone with a second commander.
              {{ partnerOptions.length }} card{{ partnerOptions.length === 1 ? '' : 's' }} in your cardpool can pair with it.
            </p>

            <div class="commander-dialog__actions">
              <button type="button" class="commander-dialog__button" @click="cancelCommanderPick">Cancel</button>
              <button
                v-if="canAddPartner"
                type="button"
                class="commander-dialog__button"
                @click="commanderDialogOpen = false"
              >
                Choose a partner
              </button>
              <button
                ref="commanderConfirmButton"
                type="button"
                class="commander-dialog__button commander-dialog__button--primary"
                @click="confirmCommanders"
              >
                Confirm commander{{ commanderPicks.length > 1 ? 's' : '' }}
              </button>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </section>
</template>

<script setup lang="ts">
import {
  cardIdentifierKey,
  fetchCardsByIdentifiers,
  getCardImageUrl,
  type ScryfallCard,
  type ScryfallCardIdentifier,
} from '~/services/scryfallService'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import {
  availableCopies,
  buildCardDeckUsage,
  canPairCommanders,
  cardNameKey,
  COMMANDER_DECK_SIZE,
  COMMANDER_NAME_JOINER,
  commanderPairing,
  DECK_COLOR_PALETTE,
  deckCardQuantity,
  deckCommanderName,
  DEFAULT_CARDPOOL_SORT,
  DEFAULT_DECK_GROUPS,
  filterCardpool,
  isBasicLand,
  MAYBEBOARD_GROUP,
  resolveDeckColors,
  splitCommanderNames,
  validateDeck,
  sortCardpool,
  summarizeCardpool,
  type CardpoolColor,
  type CardpoolColorFilter,
  type CardpoolDeck,
  type CardpoolEntry,
  type CardpoolRarity,
  type CardpoolResponse,
  type CardpoolSortKey,
  type CardMenuItem,
  type CardPrinting,
  type CardTileDecor,
  type TradeRecord,
  type CardTileDot,
  type DeckCard,
} from '~/utils/cardpool'

const props = withDefaults(defineProps<{
  playerName: string
  data?: CardpoolResponse | null
  /** Commanders the player has played; they get a deck entry even before one is saved. */
  commanderNames?: string[]
  loading?: boolean
}>(), {
  data: null,
  commanderNames: () => [],
  loading: false,
})

const RARITIES: CardpoolRarity[] = ['common', 'uncommon', 'rare', 'mythic', 'special']
const COLORS: CardpoolColor[] = ['W', 'U', 'B', 'R', 'G']

const query = ref('')
const rarity = ref<CardpoolRarity | 'all'>('all')
const sortKey = ref<CardpoolSortKey>(DEFAULT_CARDPOOL_SORT)
const activeColors = ref(new Set<CardpoolColorFilter>())
const activeManaValues = ref(new Set<number>())

const isOwner = computed(() => Boolean(props.data?.isOwner))

// ── Card data from Scryfall (type line, image, colours …) ────────────────────

const scryfallCards = shallowRef(new Map<string, ScryfallCard | null>())
const cardDataProgress = ref<{ loaded: number, total: number } | null>(null)
/** Printings switched in this visit, until the cardpool is loaded again. */
const printingOverrides = ref(new Map<string, CardPrinting>())
let cardDataRequest = 0

/** Exact printing when its Scryfall id is known, else its set, else the catalog's default. */
function cardIdentifier(name: string, printing?: CardPrinting): ScryfallCardIdentifier {
  if (printing?.id) return { name, id: printing.id }
  if (printing?.set) return { name, setCode: printing.set }
  return { name }
}

watch(() => props.data?.cards, async (cards) => {
  printingOverrides.value = new Map()
  if (!import.meta.client || !cards?.length) return
  const request = ++cardDataRequest
  cardDataProgress.value = { loaded: 0, total: cards.length }
  try {
    const identifiers = cards.map((card) => cardIdentifier(card.name, card.printing))
    const result = await fetchCardsByIdentifiers(identifiers, {
      onProgress: (loaded, total) => {
        if (request === cardDataRequest && loaded < total) cardDataProgress.value = { loaded, total }
      },
    })
    // A printing the catalog does not know yet falls back to the card's default printing.
    const missing = cards.filter((card, index) => card.printing && !result.get(cardIdentifierKey(identifiers[index]!)))
    const fallback = missing.length ? await fetchCardsByIdentifiers(missing.map((card) => ({ name: card.name }))) : new Map()
    if (request !== cardDataRequest) return

    const byKey = new Map<string, ScryfallCard | null>()
    cards.forEach((card, index) => {
      const found = result.get(cardIdentifierKey(identifiers[index]!))
      byKey.set(cardNameKey(card.name), found ?? fallback.get(cardIdentifierKey({ name: card.name })) ?? null)
    })
    scryfallCards.value = byKey
  } finally {
    if (request === cardDataRequest) cardDataProgress.value = null
  }
}, { immediate: true })

function toEntry(card: CardpoolResponse['cards'][number]): CardpoolEntry {
  const key = cardNameKey(card.name)
  const scryfall = scryfallCards.value.get(key)
  const toColors = (values: string[] | undefined) =>
    (values ?? []).filter((color): color is CardpoolColor => COLORS.includes(color as CardpoolColor))
  const colors = toColors(scryfall?.colors ?? scryfall?.color_identity)
  // Front face only: a legendary creature, or a card that says it can lead a deck.
  const frontType = (scryfall?.type_line ?? '').split('//')[0] ?? ''
  return {
    id: key,
    name: card.name,
    quantity: card.quantity,
    reserved: card.reserved,
    printing: printingOverrides.value.get(key) ?? card.printing,
    scryfallUri: scryfall?.scryfall_uri,
    typeLine: scryfall?.type_line,
    manaValue: scryfall?.cmc,
    colors,
    colorIdentity: scryfall ? toColors(scryfall.color_identity) : undefined,
    canBeCommander: scryfall
      ? (/legendary/i.test(frontType) && /creature/i.test(frontType)) || /can be your commander/i.test(scryfall.oracle_text ?? '')
      : undefined,
    manaCost: scryfall?.mana_cost,
    pairing: scryfall ? commanderPairing(scryfall.type_line, scryfall.oracle_text) : undefined,
    rarity: RARITIES.includes(scryfall?.rarity as CardpoolRarity) ? scryfall?.rarity as CardpoolRarity : undefined,
    setCode: scryfall?.set,
    setName: scryfall?.set_name,
    imageUrl: scryfall ? getCardImageUrl(scryfall) ?? undefined : undefined,
  }
}

const allEntries = computed(() => (props.data?.cards ?? []).map(toEntry))
const entriesByKey = computed(() => new Map(allEntries.value.map((entry) => [entry.id, entry])))
const isEmpty = computed(() => allEntries.value.length === 0)

const filteredEntries = computed(() =>
  filterCardpool(allEntries.value, {
    query: query.value,
    colors: activeColors.value,
    rarity: rarity.value,
    manaValues: activeManaValues.value,
  }),
)
const visibleKeys = computed(() => new Set(filteredEntries.value.map((entry) => entry.id)))
const visibleCards = computed(() => sortCardpool(filteredEntries.value, sortKey.value))

// ── Decks (owner only) ───────────────────────────────────────────────────────

const decks = ref<CardpoolDeck[]>([])
const selectedKey = ref<string | null>(null)

/**
 * Deck building mode. "commander": a new deck's commander (and partner) is
 * being picked; "cards": a click on a cardpool card adds it to the deck.
 */
type BuildState =
  | { step: 'commander', picks: string[], returnKey: string | null }
  | { step: 'cards', key: string }
const building = ref<BuildState | null>(null)

// Played commanders get an (empty) deck entry; existing local decks are never replaced,
// so a recomputed commander list cannot drop unsaved edits.
function withCommanderDecks(source: CardpoolDeck[]) {
  const byKey = new Map(source.map((deck) => [deck.commanderNameKey, deck]))
  for (const commanderName of props.commanderNames) {
    const key = normalizeDeckIdentityKey(commanderName)
    if (!key || byKey.has(key)) continue
    byKey.set(key, { commanderName, commanderNameKey: key, cards: [], groups: [...DEFAULT_DECK_GROUPS], sortKey: 'name' })
  }
  return [...byKey.values()].sort((left, right) => left.commanderName.localeCompare(right.commanderName))
}

watch(() => props.data, (data) => {
  decks.value = data?.isOwner ? withCommanderDecks(data.decks ?? []) : []
  if (selectedKey.value && !decks.value.some((deck) => deck.commanderNameKey === selectedKey.value)) {
    selectedKey.value = null
  }
  const state = building.value
  if (!data?.isOwner || (state?.step === 'cards' && !decks.value.some((deck) => deck.commanderNameKey === state.key))) {
    building.value = null
  }
}, { immediate: true })

watch(() => props.commanderNames, () => {
  if (props.data?.isOwner) decks.value = withCommanderDecks(decks.value)
})

const selectedDeck = computed(() =>
  decks.value.find((deck) => deck.commanderNameKey === selectedKey.value) ?? null,
)
const usage = computed(() => buildCardDeckUsage(decks.value))
const deckColors = computed(() => resolveDeckColors(decks.value))
const deckColorByName = computed(() =>
  new Map(decks.value.map((deck) => [deck.commanderName, deckColors.value.get(deck.commanderNameKey) ?? DECK_COLOR_PALETTE[0]!])),
)

// Commander rules per deck (the sidebar flags faulty decks, the deck view explains why).
const deckValidations = computed(() =>
  new Map(decks.value.map((deck) => [deck.commanderNameKey, validateDeck(deck, entriesByKey.value)])),
)
const selectedValidation = computed(() =>
  selectedDeck.value ? deckValidations.value.get(selectedDeck.value.commanderNameKey) ?? null : null,
)

const summaryItems = computed(() => {
  if (selectedDeck.value) {
    const maybe = selectedDeck.value.cards.filter((card) => card.group === MAYBEBOARD_GROUP).length
    return [
      { label: 'Cards', value: `${selectedValidation.value?.mainCount ?? 0} / ${COMMANDER_DECK_SIZE}` },
      { label: 'Maybeboard', value: maybe },
    ]
  }
  const summary = summarizeCardpool(allEntries.value)
  return [
    { label: 'Unique', value: summary.unique },
    { label: 'Copies', value: summary.copies },
    { label: 'Sets', value: summary.sets },
    ...(isOwner.value ? [{ label: 'In decks', value: allEntries.value.filter((entry) => usage.value.get(entry.id)?.decks.length).length }] : []),
  ]
})

/** Highlight, label, tooltip and deck dots of a card tile. Others only learn about reservations. */
function decorateCard(card: CardpoolEntry): CardTileDecor {
  if (!isOwner.value) {
    return card.reserved
      ? {
          highlight: 'reserved',
          label: 'Reserved',
          title: `${card.name}\nReserved: on the Maybeboard of one of ${props.playerName}'s decks`,
          dots: [],
        }
      : { highlight: null, label: '', title: card.name, dots: [] }
  }

  const cardUsage = usage.value.get(card.id)
  if (!cardUsage) return { highlight: null, label: '', title: card.name, dots: [] }

  const dots: CardTileDot[] = [
    ...cardUsage.decks.map((name) => ({ color: deckColorByName.value.get(name) ?? DECK_COLOR_PALETTE[0]!, label: name })),
    ...cardUsage.maybeboards.map((name) => ({ color: deckColorByName.value.get(name) ?? DECK_COLOR_PALETTE[0]!, label: name, maybe: true })),
  ]
  const lines = [card.name]
  if (cardUsage.decks.length) lines.push(`In: ${cardUsage.decks.join(', ')}`)
  if (cardUsage.maybeboards.length) lines.push(`Maybeboard: ${cardUsage.maybeboards.join(', ')}`)
  const free = availableCopies(card.quantity, cardUsage)
  lines.push(`${free} of ${card.quantity} free`)

  if (cardUsage.decks.length) {
    return {
      highlight: 'in-deck',
      label: free > 0 ? `In deck · ${free} free` : 'In deck',
      title: lines.join('\n'),
      // One deck: its colour. Several: the neutral gilt edge, the dots tell which.
      accentColor: cardUsage.decks.length === 1 ? deckColorByName.value.get(cardUsage.decks[0]!) : undefined,
      dots,
    }
  }
  return { highlight: 'maybe', label: 'Maybe', title: lines.join('\n'), dots }
}

// ── Hover preview: the card, bigger, beside the cursor ───────────────────────

const PREVIEW_WIDTH = 280
const PREVIEW_HEIGHT = Math.round(PREVIEW_WIDTH * 88 / 63)
const PREVIEW_GAP = 20
const previewKey = ref<string | null>(null)
const preview = reactive({ x: 0, y: 0 })
const previewEntry = computed(() => (previewKey.value ? entriesByKey.value.get(previewKey.value) ?? null : null))

/** The decks holding the hovered card light up in the deck list: in the deck itself, or only on its Maybeboard. */
const hoveredDecks = computed(() => {
  const marks = new Map<string, 'deck' | 'maybe'>()
  const cardUsage = previewKey.value ? usage.value.get(previewKey.value) : undefined
  if (!cardUsage) return marks
  for (const deck of decks.value) {
    if (cardUsage.decks.includes(deck.commanderName)) marks.set(deck.commanderNameKey, 'deck')
    else if (cardUsage.maybeboards.includes(deck.commanderName)) marks.set(deck.commanderNameKey, 'maybe')
  }
  return marks
})

function placePreview(event: MouseEvent) {
  const right = event.clientX + PREVIEW_GAP
  preview.x = right + PREVIEW_WIDTH > window.innerWidth ? event.clientX - PREVIEW_GAP - PREVIEW_WIDTH : right
  preview.y = Math.min(
    Math.max(event.clientY - PREVIEW_HEIGHT / 2, 8),
    Math.max(window.innerHeight - PREVIEW_HEIGHT - 8, 8),
  )
}

// One delegated listener for every tile (total grid, deck groups, "add cards").
function onPreviewOver(event: MouseEvent) {
  if (cardMenu.key !== null || deckMenuOpen.value) return
  const tile = (event.target as Element | null)?.closest?.('[data-card-key]')
  previewKey.value = tile?.getAttribute('data-card-key') ?? null
  if (previewKey.value) placePreview(event)
}

function onPreviewMove(event: MouseEvent) {
  if (previewKey.value) placePreview(event)
}

function hidePreview() {
  previewKey.value = null
}

// The deck view's context menu sits at the cursor too: no preview while it is open.
const deckMenuOpen = ref(false)
function onDeckMenu(open: boolean) {
  deckMenuOpen.value = open
  if (open) hidePreview()
}

// ── Card context menu (total cardpool only) ─────────────────────────────────

const cardMenu = reactive<{ key: string | null, x: number, y: number }>({ key: null, x: 0, y: 0 })
const cardMenuEntry = computed(() => (cardMenu.key ? entriesByKey.value.get(cardMenu.key) ?? null : null))

function onCardContextMenu(event: MouseEvent) {
  const tile = (event.target as Element | null)?.closest?.('[data-card-key]')
  const key = tile?.getAttribute('data-card-key')
  if (!key) return
  event.preventDefault()
  hidePreview()
  cardMenu.key = key
  cardMenu.x = event.clientX
  cardMenu.y = event.clientY
}

function printingLabel(entry: CardpoolEntry) {
  if (!entry.setName && !entry.printing) return 'Default printing'
  const set = entry.setName ?? entry.printing?.set.toUpperCase() ?? ''
  const number = entry.printing?.collectorNumber
  return number ? `${set} · #${number}` : set
}

const cardMenuItems = computed<CardMenuItem[]>(() => {
  const entry = cardMenuEntry.value
  if (!entry) return []
  const scryfall: CardMenuItem = { key: 'scryfall', label: 'View on Scryfall', icon: '↗', disabled: !entry.scryfallUri }
  if (isOwner.value) {
    const printing: CardMenuItem = { key: 'printing', label: 'Switch card printing…', icon: '⟲', hint: printingLabel(entry) }
    if (!buildingDeck.value) return [printing, scryfall]
    const inDeck = buildingDeckCards.value.get(entry.id)
    const basic = isBasicLand(entry.name)
    return [
      inDeck && inDeck.group !== MAYBEBOARD_GROUP && !basic
        ? { key: 'add-deck', label: 'In the deck', icon: '✓', done: true, disabled: true }
        : { key: 'add-deck', label: inDeck && basic ? 'Add another copy' : 'Add to deck', icon: '+' },
      inDeck
        ? { key: 'remove-deck', label: 'Remove from deck', icon: '×' }
        : { key: 'add-maybe', label: 'Add to Maybeboard', icon: '◇' },
      printing,
      scryfall,
    ]
  }
  const requested = requestedKeys.value.has(entry.id)
  return [
    requested
      ? { key: 'trade', label: 'Requested for trade', icon: '✓', hint: `In your open trade with ${props.playerName}`, done: true, disabled: true }
      : { key: 'trade', label: 'Request for trade', icon: '⇄', hint: `Ask ${props.playerName} for this card`, disabled: requestingKey.value !== null },
    scryfall,
  ]
})

function onCardMenuSelect(action: string) {
  const entry = cardMenuEntry.value
  if (!entry) return
  if (action === 'printing') {
    printingPicker.key = entry.id
    printingPicker.error = ''
  } else if (action === 'add-deck') {
    addToBuildingDeck(entry.id, '')
  } else if (action === 'add-maybe') {
    addToBuildingDeck(entry.id, MAYBEBOARD_GROUP)
  } else if (action === 'remove-deck') {
    removeFromBuildingDeck(entry.id)
  } else if (action === 'trade') {
    void requestTrade(entry)
  } else if (action === 'scryfall' && entry.scryfallUri) {
    window.open(entry.scryfallUri, '_blank', 'noopener')
  }
}

// Short confirmations at the bottom of the screen.
const toast = ref('')
let toastTimer: ReturnType<typeof setTimeout> | undefined
function showToast(message: string) {
  toast.value = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = ''), 4000)
}

// ── Switching a printing (own cardpool) ──────────────────────────────────────

const printingPicker = reactive({ key: null as string | null, saving: false, error: '' })

async function switchPrinting(card: ScryfallCard) {
  const key = printingPicker.key
  const entry = key ? entriesByKey.value.get(key) : undefined
  if (!key || !entry) return
  printingPicker.saving = true
  printingPicker.error = ''
  try {
    const result = await $fetch<{ printing: CardPrinting }>(`/api/players/${encodeURIComponent(props.playerName)}/cardpool/printing`, {
      method: 'PUT',
      body: { cardName: entry.name, printingId: card.id },
    })
    printingOverrides.value = new Map(printingOverrides.value).set(key, result.printing)
    scryfallCards.value = new Map(scryfallCards.value).set(key, card)
    printingPicker.key = null
    showToast(`${entry.name} now shows the ${card.set_name} printing.`)
  } catch (error: any) {
    printingPicker.error = error?.data?.statusMessage ?? 'Could not switch the printing.'
  } finally {
    printingPicker.saving = false
  }
}

// ── Trade requests (someone else's cardpool) ─────────────────────────────────

/** Cards of this player already asked for in the viewer's open trade with them. */
const requestedKeys = ref(new Set<string>())
const requestingKey = ref<string | null>(null)

/** Cards picked from this player in open trades: requestedCards if they were asked first, else offeredCards. */
function collectRequested(trades: TradeRecord[]) {
  const holder = normalizeDeckIdentityKey(props.playerName)
  return new Set(
    trades
      .filter((trade) => trade.status === 'open')
      .flatMap((trade) => {
        if (normalizeDeckIdentityKey(trade.owner) === holder) return trade.requestedCards
        if (normalizeDeckIdentityKey(trade.requester) === holder) return trade.offeredCards
        return []
      })
      .map((card) => cardNameKey(card.name)),
  )
}

/** The open trade with this player, for the "back to trade" bar. */
const tradeWithPlayer = ref<TradeRecord | null>(null)
const { openTrade, pickingFor, lastChanged } = useTradeDialog()
const showTradeBar = computed(() => Boolean(tradeWithPlayer.value)
  && normalizeDeckIdentityKey(pickingFor.value?.player ?? '') === normalizeDeckIdentityKey(props.playerName))

function findTradeWithPlayer(trades: TradeRecord[]) {
  const holder = normalizeDeckIdentityKey(props.playerName)
  return trades.find((trade) => trade.status === 'open'
    && [trade.owner, trade.requester].some((name) => normalizeDeckIdentityKey(name) === holder)) ?? null
}

watch(lastChanged, (changed) => {
  if (changed && findTradeWithPlayer([changed])) {
    tradeWithPlayer.value = changed.status === 'open' ? changed : null
    requestedKeys.value = collectRequested([changed])
  }
})

function backToTrade() {
  if (tradeWithPlayer.value) openTrade(tradeWithPlayer.value.id)
}

const { tradeRevision } = useRealtimeNotifications()
watch(() => [props.data?.isOwner, props.playerName, tradeRevision.value] as const, async ([owner]) => {
  requestedKeys.value = new Set()
  tradeWithPlayer.value = null
  if (!import.meta.client || owner !== false) return
  const response = await $fetch<{ trades: TradeRecord[] }>('/api/trades').catch(() => ({ trades: [] }))
  requestedKeys.value = collectRequested(response.trades)
  tradeWithPlayer.value = findTradeWithPlayer(response.trades)
}, { immediate: true })

async function requestTrade(entry: CardpoolEntry) {
  requestingKey.value = entry.id
  try {
    const result = await $fetch<{ alreadyRequested: boolean, trade: TradeRecord }>('/api/trades', {
      method: 'POST',
      body: { owner: props.playerName, cardName: entry.name },
    })
    requestedKeys.value = collectRequested([result.trade])
    tradeWithPlayer.value = result.trade
    if (!pickingFor.value) pickingFor.value = { tradeId: result.trade.id, player: props.playerName }
    showToast(result.alreadyRequested
      ? `${entry.name} is already in your open trade with ${props.playerName}.`
      : `Requested ${entry.name} from ${props.playerName}. It's in your open trade with them.`)
  } catch (error: any) {
    showToast(error?.data?.statusMessage ?? 'Could not request this card.')
  } finally {
    requestingKey.value = null
  }
}

// ── Deck building mode ───────────────────────────────────────────────────────

const WUBRG: CardpoolColor[] = ['W', 'U', 'B', 'R', 'G']

function scrollToTop() {
  if (import.meta.client) window.scrollTo({ top: 0, behavior: 'smooth' })
}

function startNewDeck() {
  building.value = { step: 'commander', picks: [], returnKey: selectedKey.value }
  selectedKey.value = null
  query.value = ''
  scrollToTop()
}

function startEditing(key: string) {
  building.value = { step: 'cards', key }
  selectedKey.value = key
  query.value = ''
  scrollToTop()
}

function endBuilding() {
  const state = building.value
  building.value = null
  // Filters set while browsing for cards would hide part of the finished deck.
  clearFilters()
  // Cancelling a new deck goes back to where the player was.
  if (state?.step === 'commander') selectedKey.value = state.returnKey
}

function clearFilters() {
  query.value = ''
  rarity.value = 'all'
  activeColors.value = new Set()
  activeManaValues.value = new Set()
}

/** Cards of the open deck that the toolbar filters hide. */
const hiddenDeckCards = computed(() => {
  const deck = selectedDeck.value
  if (!deck || building.value) return 0
  return deck.cards.filter((card) => {
    const key = cardNameKey(card.name)
    return entriesByKey.value.has(key) && !visibleKeys.value.has(key)
  }).length
})

// Step 1: the commander, and a second one when the first can pair.

const commanderPicks = computed(() => {
  const state = building.value
  if (state?.step !== 'commander') return []
  return state.picks.map((key) => entriesByKey.value.get(key)).filter((entry): entry is CardpoolEntry => Boolean(entry))
})

const allCommanderEntries = computed(() => allEntries.value.filter((entry) => entry.canBeCommander))

/** Cards that may join the first pick in the command zone (Partner, Background …). */
const partnerOptions = computed(() => {
  const first = commanderPicks.value[0]
  return first ? allEntries.value.filter((entry) => canPairCommanders(first, entry)) : []
})

const choosingPartner = computed(() => commanderPicks.value.length > 0 && partnerOptions.value.length > 0)

const commanderChoices = computed(() => {
  const source = new Set((choosingPartner.value ? partnerOptions.value : allCommanderEntries.value).map((entry) => entry.id))
  return visibleCards.value.filter((entry) => source.has(entry.id))
})

const commanderStepTitle = computed(() => {
  const first = commanderPicks.value[0]
  if (!first) return 'Choose your commander.'
  if (!choosingPartner.value) return `${first.name} leads this deck.`
  return commanderPicks.value.length > 1
    ? `${commanderPicks.value.map((entry) => entry.name).join(COMMANDER_NAME_JOINER)} lead this deck.`
    : `${first.name} can have a second commander.`
})

const commanderStepHint = computed(() => {
  if (commanderPicks.value.length === 0) return 'These are the legendary creatures in your cardpool. Click one to pick it.'
  if (!choosingPartner.value) return 'Confirm it, or click another card to pick that one instead.'
  return commanderPicks.value.length > 1
    ? 'Confirm them, or click another card to swap the second commander.'
    : 'Pick one of these to pair with it, or confirm it alone.'
})

function toggleCommanderPick(key: string) {
  const state = building.value
  if (state?.step !== 'commander') return
  const picks = state.picks
  if (picks.includes(key)) {
    // Dropping the first pick drops its partner too.
    state.picks = picks[0] === key ? [] : picks.filter((pick) => pick !== key)
    return
  }
  if (picks.length > 0 && choosingPartner.value && partnerOptions.value.some((entry) => entry.id === key)) {
    state.picks = [picks[0]!, key]
  } else {
    state.picks = [key]
  }
  openCommanderDialog()
}

// The confirmation dialog: the picked card(s) large, over the blurred page.

const commanderDialogOpen = ref(false)
const commanderConfirmButton = ref<HTMLButtonElement | null>(null)

/** One commander picked, and the cardpool holds cards that can pair with it. */
const canAddPartner = computed(() => commanderPicks.value.length === 1 && partnerOptions.value.length > 0)

function openCommanderDialog() {
  hidePreview()
  commanderDialogOpen.value = true
  // Focus inside the dialog, so Enter confirms and Escape cancels.
  nextTick(() => commanderConfirmButton.value?.focus())
}

/** Takes back the latest pick: the partner, or else the commander. */
function cancelCommanderPick() {
  const state = building.value
  commanderDialogOpen.value = false
  if (state?.step === 'commander') state.picks = state.picks.slice(0, -1)
}

function onCommanderDialogKey(event: KeyboardEvent) {
  if (event.key === 'Escape') cancelCommanderPick()
}

watch(commanderDialogOpen, (open) => {
  if (!import.meta.client) return
  if (open) window.addEventListener('keydown', onCommanderDialogKey)
  else window.removeEventListener('keydown', onCommanderDialogKey)
})

// Leaving the commander step (confirmed or cancelled) closes the dialog.
watch(() => building.value?.step, (step) => {
  if (step !== 'commander') commanderDialogOpen.value = false
})

onBeforeUnmount(() => {
  if (import.meta.client) window.removeEventListener('keydown', onCommanderDialogKey)
})

// Sticky bars sit below the top menu and the "My Cardpool / My open trades"
// buttons hanging under it. The menu wraps on narrower screens, so its height
// is measured instead of assumed.
const stickyTop = ref<number | null>(null)
let stickyObserver: ResizeObserver | null = null

function measureStickyTop() {
  const menu = document.querySelector<HTMLElement>('.top-menu')
  if (!menu) return
  const menuTop = menu.getBoundingClientRect().top
  let bottom = menu.getBoundingClientRect().bottom - menuTop
  const shortcuts = menu.querySelector<HTMLElement>('.top-menu__shortcuts')
  const shortcutsRect = shortcuts?.getBoundingClientRect()
  if (shortcutsRect && shortcutsRect.height > 0) bottom = Math.max(bottom, shortcutsRect.bottom - menuTop)
  stickyTop.value = Math.ceil(bottom)
}

onMounted(() => {
  measureStickyTop()
  window.addEventListener('resize', measureStickyTop)
  if (typeof ResizeObserver === 'undefined') return
  stickyObserver = new ResizeObserver(measureStickyTop)
  const menu = document.querySelector('.top-menu')
  if (menu) stickyObserver.observe(menu)
  const shortcuts = menu?.querySelector('.top-menu__shortcuts')
  if (shortcuts) stickyObserver.observe(shortcuts)
})

onBeforeUnmount(() => {
  if (!import.meta.client) return
  window.removeEventListener('resize', measureStickyTop)
  stickyObserver?.disconnect()
})

function onCommanderGridClick(event: MouseEvent) {
  const key = (event.target as Element | null)?.closest?.('[data-card-key]')?.getAttribute('data-card-key')
  if (key) toggleCommanderPick(key)
}

function decorateCommanderChoice(card: CardpoolEntry): CardTileDecor {
  const base = decorateCard(card)
  const picked = commanderPicks.value.some((entry) => entry.id === card.id)
  return picked
    ? { ...base, highlight: 'in-deck', label: 'Commander', accentColor: undefined }
    : { ...base, highlight: null, label: '', accentColor: undefined }
}

/** The deck already kept for exactly these commanders, if any. */
function findDeckFor(names: string[]) {
  const key = normalizeDeckIdentityKey(names.join(COMMANDER_NAME_JOINER))
  const wanted = names.map(cardNameKey)
  return decks.value.find((deck) => {
    if (deck.commanderNameKey === key) return true
    const commanderName = deckCommanderName(deck)
    if (wanted.length === 1) return cardNameKey(commanderName) === wanted[0]
    const parts = splitCommanderNames(commanderName).map(cardNameKey)
    return parts.length === wanted.length && wanted.every((name) => parts.includes(name))
  }) ?? null
}

function confirmCommanders() {
  const names = commanderPicks.value.map((entry) => entry.name)
  if (names.length === 0) return
  const existing = findDeckFor(names)
  if (existing) {
    // Commanders that are not in the deck yet go in now.
    const missing = names.filter((name) => !existing.cards.some((card) => cardNameKey(card.name) === cardNameKey(name)))
    if (missing.length) updateDeck({ ...existing, cards: [...existing.cards, ...missing.map((name) => ({ name, group: '' }))] })
    showToast(`You already have a deck for ${existing.commanderName}; it is open for editing.`)
    startEditing(existing.commanderNameKey)
    return
  }

  const commanderName = names.join(COMMANDER_NAME_JOINER)
  const deck: CardpoolDeck = {
    commanderName,
    commanderNameKey: normalizeDeckIdentityKey(commanderName),
    cards: names.map((name) => ({ name, group: '' })),
    groups: [...DEFAULT_DECK_GROUPS],
    sortKey: 'name',
    commander: commanderName,
  }
  decks.value = [...decks.value, deck].sort((left, right) => left.commanderName.localeCompare(right.commanderName))
  scheduleSave(deck.commanderNameKey)
  startEditing(deck.commanderNameKey)
}

// Step 2: cards, within the commanders' colour identity.

const buildingDeck = computed(() => {
  const state = building.value
  return state?.step === 'cards' ? decks.value.find((deck) => deck.commanderNameKey === state.key) ?? null : null
})

const buildingDeckCards = computed(() =>
  new Map((buildingDeck.value?.cards ?? []).map((card) => [cardNameKey(card.name), card])),
)

/** Union of the commanders' colour identities; undefined while any of them is unknown. */
const buildIdentity = computed<CardpoolColor[] | undefined>(() => {
  const deck = buildingDeck.value
  if (!deck) return undefined
  const validation = deckValidations.value.get(deck.commanderNameKey)
  const commanderName = deckCommanderName(deck)
  // The commanders in the deck; for a deck without them yet, the cards it is named after.
  const names = validation?.commanders.length
    ? validation.commanders
    : entriesByKey.value.has(cardNameKey(commanderName)) ? [commanderName] : splitCommanderNames(commanderName)
  const identities = names.map((name) => entriesByKey.value.get(cardNameKey(name))?.colorIdentity)
  if (identities.length === 0 || identities.some((colors) => !colors)) return undefined
  const union = new Set(identities.flatMap((colors) => colors!))
  return WUBRG.filter((color) => union.has(color))
})

function withinIdentity(entry: CardpoolEntry) {
  const identity = buildIdentity.value
  if (!identity) return true
  return Boolean(entry.colorIdentity?.every((color) => identity.includes(color)))
}

/** Why every colour is shown: card data still loading, or the commander is not in the cardpool. */
const buildIdentityNote = computed(() => {
  if (buildIdentity.value) return 'Showing only cards within the commander\'s colour identity.'
  if (cardDataProgress.value) return 'Showing every colour until the card data has loaded.'
  return 'The commander is not in your cardpool, so every colour is shown.'
})

const buildPoolCards = computed(() => visibleCards.value.filter(withinIdentity))
const buildSearchPool = computed(() => allEntries.value.filter(withinIdentity))

function decorateBuildCard(card: CardpoolEntry): CardTileDecor {
  const base = decorateCard(card)
  const inDeck = buildingDeckCards.value.get(card.id)
  if (!inDeck) return { ...base, highlight: null, label: '', accentColor: undefined }
  const maybe = inDeck.group === MAYBEBOARD_GROUP
  const copies = deckCardQuantity(inDeck)
  return {
    ...base,
    highlight: maybe ? 'maybe' : 'in-deck',
    label: maybe ? 'Maybe' : copies > 1 ? `In deck · ${copies}×` : 'In deck',
    title: `${base.title}\n${maybe ? 'Click to move it into the deck' : 'Click to remove it from the deck'}`,
    accentColor: maybe ? undefined : deckColors.value.get(buildingDeck.value!.commanderNameKey),
  }
}

/** A click adds the card; a card already in the deck (not just its Maybeboard) comes out again. */
function onBuildGridClick(event: MouseEvent) {
  const key = (event.target as Element | null)?.closest?.('[data-card-key]')?.getAttribute('data-card-key')
  if (!key) return
  const inDeck = buildingDeckCards.value.get(key)
  if (inDeck && inDeck.group !== MAYBEBOARD_GROUP) removeFromBuildingDeck(key)
  else addToBuildingDeck(key, '')
}

/**
 * Adds a cardpool card to the deck being built. A Maybeboard card moves into
 * the deck; a basic land already in it gets another copy.
 */
function addToBuildingDeck(key: string, group: string) {
  const deck = buildingDeck.value
  const entry = entriesByKey.value.get(key)
  if (!deck || !entry) return
  const inDeck = buildingDeckCards.value.get(key)
  let cards: DeckCard[]
  if (!inDeck) {
    cards = [...deck.cards, { name: entry.name, group }]
  } else if (group !== MAYBEBOARD_GROUP && inDeck.group === MAYBEBOARD_GROUP) {
    cards = deck.cards.map((card) => (card === inDeck ? { ...card, group: '' } : card))
  } else if (group !== MAYBEBOARD_GROUP && isBasicLand(entry.name)) {
    const quantity = deckCardQuantity({ name: entry.name, quantity: deckCardQuantity(inDeck) + 1 })
    cards = deck.cards.map((card) => (card === inDeck ? { ...card, quantity } : card))
  } else {
    showToast(`${entry.name} is already in the deck.`)
    return
  }
  updateDeck({ ...deck, cards })
}

function removeFromBuildingDeck(key: string) {
  const deck = buildingDeck.value
  if (!deck) return
  updateDeck({ ...deck, cards: deck.cards.filter((card) => cardNameKey(card.name) !== key) })
}

function setBuildingQuantity(key: string, quantity: number) {
  const deck = buildingDeck.value
  if (!deck) return
  if (quantity < 1) {
    removeFromBuildingDeck(key)
    return
  }
  updateDeck({
    ...deck,
    cards: deck.cards.map((card) => (
      cardNameKey(card.name) === key ? { ...card, quantity: deckCardQuantity({ name: card.name, quantity }) } : card
    )),
  })
}

// ── Saving ───────────────────────────────────────────────────────────────────

const SAVE_DELAY_MS = 600
const saveState = reactive<Record<string, 'saving' | 'saved' | 'error' | undefined>>({})
const saveTimers = new Map<string, ReturnType<typeof setTimeout>>()
const importingKey = ref<string | null>(null)
const importError = ref('')

function updateDeck(next: CardpoolDeck) {
  decks.value = decks.value.map((deck) => (deck.commanderNameKey === next.commanderNameKey ? next : deck))
  scheduleSave(next.commanderNameKey)
}

function scheduleSave(key: string) {
  clearTimeout(saveTimers.get(key))
  saveTimers.set(key, setTimeout(() => saveDeck(key), SAVE_DELAY_MS))
}

async function saveDeck(key: string) {
  clearTimeout(saveTimers.get(key))
  saveTimers.delete(key)
  const deck = decks.value.find((entry) => entry.commanderNameKey === key)
  if (!deck) return
  saveState[key] = 'saving'
  const request = $fetch(`/api/players/${encodeURIComponent(props.playerName)}/decklists`, {
    method: 'PUT',
    body: {
      commanderName: deck.commanderName,
      cards: deck.cards,
      groups: deck.groups,
      sortKey: deck.sortKey,
      commander: deck.commander ?? '',
      // Saving pins the automatic colour, so it stays put when decks are added later.
      color: deck.color ?? deckColors.value.get(key),
    },
  })
  const settled = request.then(() => undefined, () => undefined)
  savesInFlight.set(key, settled)
  try {
    await request
    // A newer change may have been queued meanwhile; its own save reports then.
    if (!saveTimers.has(key)) saveState[key] = 'saved'
  } catch {
    saveState[key] = 'error'
  } finally {
    if (savesInFlight.get(key) === settled) savesInFlight.delete(key)
  }
}

/** Saves on their way to the server, so a delete can wait for them. */
const savesInFlight = new Map<string, Promise<void>>()

async function importDeck(key: string) {
  const deck = decks.value.find((entry) => entry.commanderNameKey === key)
  if (!deck) return
  if (deck.cards.length && !window.confirm(`Replace the cards of ${deck.commanderName} with its Archidekt list?`)) return

  importError.value = ''
  importingKey.value = key
  try {
    if (saveTimers.has(key)) await saveDeck(key)
    const result = await $fetch<{ deck: CardpoolDeck }>(`/api/players/${encodeURIComponent(props.playerName)}/decklists/import`, {
      method: 'POST',
      body: { commanderName: deck.commanderName },
    })
    decks.value = decks.value.map((entry) => (entry.commanderNameKey === key ? { ...entry, ...result.deck } : entry))
    saveState[key] = 'saved'
  } catch (error: any) {
    importError.value = error?.data?.statusMessage ?? 'Could not import the Archidekt list.'
  } finally {
    importingKey.value = null
  }
}

// ── Copying and deleting decks ───────────────────────────────────────────────

/** Copies a deck as "<commander> (2)", "(3)" …; the copy keeps the same commander. */
function copyDeck(key: string) {
  const source = decks.value.find((deck) => deck.commanderNameKey === key)
  if (!source) return
  const base = source.commanderName.replace(/\s*\(\d+\)$/, '')
  let number = 2
  const taken = (name: string) => decks.value.some((deck) => deck.commanderNameKey === normalizeDeckIdentityKey(name))
  while (taken(`${base} (${number})`)) number++
  const commanderName = `${base} (${number})`
  const copy: CardpoolDeck = {
    commanderName,
    commanderNameKey: normalizeDeckIdentityKey(commanderName),
    cards: source.cards.map((card) => ({ ...card })),
    groups: [...source.groups],
    sortKey: source.sortKey,
    // The name now ends in "(n)": the commander has to be named explicitly.
    commander: deckCommanderName(source),
  }
  decks.value = [...decks.value, copy].sort((left, right) => left.commanderName.localeCompare(right.commanderName))
  scheduleSave(copy.commanderNameKey)
  selectedKey.value = copy.commanderNameKey
  showToast(`Copied ${source.commanderName} to ${commanderName}.`)
}

const deletingKey = ref<string | null>(null)

async function deleteDeck(key: string) {
  const deck = decks.value.find((entry) => entry.commanderNameKey === key)
  if (!deck || deletingKey.value) return
  if (!window.confirm(`Delete the deck ${deck.commanderName}? Its cards stay in your cardpool.`)) return

  // Nothing queued may re-create the deck after it is gone.
  clearTimeout(saveTimers.get(key))
  saveTimers.delete(key)
  deletingKey.value = key
  try {
    await savesInFlight.get(key)
    const result = await $fetch<{ removed: boolean }>(`/api/players/${encodeURIComponent(props.playerName)}/decklists`, {
      method: 'DELETE',
      query: { commanderName: deck.commanderName },
    })
    if (building.value?.step === 'cards' && building.value.key === key) building.value = null
    delete saveState[key]
    if (result.removed) {
      if (selectedKey.value === key) selectedKey.value = null
      // A played commander keeps an (empty) entry in the list.
      decks.value = withCommanderDecks(decks.value.filter((entry) => entry.commanderNameKey !== key))
    } else {
      // The record also holds its Archidekt link or title: only the cards go.
      decks.value = decks.value.map((entry) => (entry.commanderNameKey === key
        ? { ...entry, cards: [], groups: [...DEFAULT_DECK_GROUPS], sortKey: 'name', color: undefined, commander: undefined }
        : entry))
    }
    showToast(decks.value.some((entry) => entry.commanderNameKey === key)
      ? `Emptied ${deck.commanderName}. It stays in your deck list because your games or its Archidekt link refer to it.`
      : `Deleted ${deck.commanderName}.`)
  } catch (error: any) {
    showToast(error?.data?.statusMessage ?? 'Could not delete the deck.')
  } finally {
    deletingKey.value = null
  }
}

// Right click on a deck in the deck list.
const deckListMenu = reactive<{ key: string | null, x: number, y: number }>({ key: null, x: 0, y: 0 })
const deckListMenuDeck = computed(() => decks.value.find((deck) => deck.commanderNameKey === deckListMenu.key) ?? null)
const deckListMenuItems: CardMenuItem[] = [
  { key: 'edit', label: 'Edit commander deck', icon: '✎' },
  { key: 'copy', label: 'Copy deck', icon: '⧉' },
  { key: 'delete', label: 'Delete deck', icon: '×' },
]

function openDeckListMenu(key: string, x: number, y: number) {
  hidePreview()
  Object.assign(deckListMenu, { key, x, y })
}

function onDeckListMenuSelect(action: string) {
  const key = deckListMenu.key
  if (!key) return
  if (action === 'edit') startEditing(key)
  else if (action === 'copy') copyDeck(key)
  else if (action === 'delete') void deleteDeck(key)
}

// Unsaved changes are sent right away when the panel goes away.
onBeforeUnmount(() => {
  for (const key of [...saveTimers.keys()]) void saveDeck(key)
})
</script>

<style lang="scss" scoped>
// The top menu is sticky, and on desktop its "My Cardpool / My open trades"
// buttons hang below it. --cardpool-sticky-top is measured at runtime (see
// measureStickyTop); the fallback is the usual desktop height of both.
$menu-bottom: var(--cardpool-sticky-top, 110px);
$cardpool-sticky-top: calc(#{$menu-bottom} + #{$spacing-3});

// The card manager breaks out of the page column: it takes most of the
// viewport on wide screens and all of it on phones.
$cardpool-half-max: 1040px;

.cardpool {
  --cardpool-gutter: #{$spacing-8};

  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: $spacing-6;
  width: min(calc(100vw - 2 * var(--cardpool-gutter)), #{2 * $cardpool-half-max});
  margin-left: calc(50% - min(50vw - var(--cardpool-gutter), #{$cardpool-half-max}));

  &--with-decks {
    grid-template-columns: minmax(0, 1fr) 280px;
  }

  &__main {
    display: flex;
    flex-direction: column;
    gap: $spacing-4;
    min-width: 0;
  }

  &__aside {
    position: sticky;
    top: $cardpool-sticky-top;
    max-height: calc(100vh - #{$menu-bottom} - #{$spacing-6});
    overflow-y: auto;
  }

  &__loading {
    font-size: $font-size-xs;
    color: $color-text-muted;
  }

  &__error {
    color: $color-danger;
    font-size: $font-size-sm;
  }

  &__header {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    flex-wrap: wrap;
    gap: $spacing-4;
    padding-bottom: $spacing-3;
    border-bottom: 1px solid $border-color;
  }

  &__eyebrow {
    @include ui-label(0.68rem);
    letter-spacing: 0.24em;
    color: $color-text-muted;
  }

  &__title {
    font-size: $font-size-2xl;
  }

  &__summary {
    display: flex;
    gap: 1px;
    background: $border-color;
  }

  &__summary-item {
    min-width: 5.5rem;
    padding: $spacing-2 $spacing-3;
    background: $color-bg-card;
    text-align: center;

    dt {
      @include ui-label(0.62rem);
      color: $color-text-muted;
    }

    dd {
      font-family: $font-family-ui;
      font-size: $font-size-lg;
      font-weight: $font-weight-semibold;
      color: $color-text;
    }
  }

  &__empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: $spacing-2;
    padding: $spacing-12 $spacing-6;
    background:
      radial-gradient(60% 80% at 50% 0%, rgba($color-accent, 0.06), transparent 70%),
      $color-bg-card;
    text-align: center;
  }

  &__empty-sigil {
    width: 96px;
    height: 96px;
    color: rgba($color-accent, 0.6);
  }

  &__empty-title {
    font-size: $font-size-lg;
  }

  &__empty-text,
  &__no-match {
    max-width: 32rem;
    color: $color-text-muted;
    font-size: $font-size-sm;
  }

  &__no-match {
    padding: $spacing-6;
    text-align: center;
  }

  &__filter-note {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: $spacing-2 $spacing-3;
    padding: $spacing-2 $spacing-3;
    border: 1px solid rgba($color-accent, 0.35);
    background: rgba($color-accent, 0.06);
    color: $color-text-muted;
    font-size: $font-size-sm;
  }

  &__filter-clear {
    padding: 3px 10px;
    border: 1px solid $color-accent;
    background: transparent;
    color: $color-accent;
    @include ui-label(0.62rem);
    cursor: pointer;

    &:hover,
    &:focus-visible {
      background: rgba($color-accent, 0.12);
    }
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
    gap: $spacing-3;
    list-style: none;

    // Deck building: a click picks the card.
    &--pickable :deep(.card-tile) {
      cursor: pointer;
    }
  }
}

// Deck building instructions, above the cards.
.cardpool-build-bar {
  position: sticky;
  top: $cardpool-sticky-top;
  z-index: 5;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-2 $spacing-4;
  padding: $spacing-3 $spacing-4;
  border: 1px solid rgba($color-accent, 0.45);
  border-left: 3px solid $color-accent;
  background: linear-gradient(90deg, rgba(#1c160e, 0.97), rgba(#0c0a08, 0.97));
  box-shadow: 0 10px 24px -12px rgba(0, 0, 0, 0.9);

  &__text {
    display: flex;
    flex: 1 1 260px;
    flex-direction: column;
    gap: 2px;
    font-size: $font-size-sm;
    color: $color-text-muted;

    strong {
      color: $color-text;
      font-weight: $font-weight-semibold;
    }
  }

  &__picks {
    display: flex;
    flex-wrap: wrap;
    gap: $spacing-2;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  &__pick {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 4px 3px 10px;
    border: 1px solid rgba($color-accent, 0.6);
    background: rgba($color-accent, 0.12);
    color: $color-text;
    font-size: $font-size-sm;
  }

  &__unpick {
    border: 0;
    background: none;
    color: $color-text-muted;
    font-size: 1rem;
    line-height: 1;
    cursor: pointer;

    &:hover {
      color: $color-danger;
    }
  }

  &__button {
    padding: 6px 14px;
    border: 1px solid $color-accent;
    background: $color-accent;
    color: $color-text-inverse;
    font-family: $font-family-ui;
    font-size: $font-size-sm;
    font-weight: $font-weight-semibold;
    cursor: pointer;

    &:hover:not(:disabled),
    &:focus-visible {
      background: $color-accent-light;
    }

    &:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
  }
}

// Narrow screens: the deck list moves above the cards and scrolls with the page.
@media (max-width: $breakpoint-lg) {
  .cardpool--with-decks {
    grid-template-columns: minmax(0, 1fr);
  }

  .cardpool__aside {
    position: static;
    order: -1;
    max-height: 22rem;
  }
}

// Trade picking: a gilt banner pinned under the top menu, so the way back to
// the trade is always in view.
.cardpool-trade-bar {
  position: sticky;
  top: $cardpool-sticky-top;
  z-index: 5;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-3 $spacing-4;
  margin-bottom: $spacing-4;
  padding: $spacing-3 $spacing-4 $spacing-3 $spacing-3;
  border: 1px solid rgba($color-accent-light, 0.75);
  border-left: 4px solid $color-accent-light;
  background:
    linear-gradient(90deg, rgba($color-accent, 0.28), rgba($color-accent, 0.08) 55%, rgba($color-accent, 0.16)),
    #120f0b;
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.7),
    0 0 22px -4px rgba($color-accent, 0.45),
    0 14px 28px -12px rgba(0, 0, 0, 0.95);
  animation:
    cardpool-trade-bar-in 260ms ease-out,
    cardpool-trade-bar-glow 1.4s ease-in-out 260ms 3;
}

@keyframes cardpool-trade-bar-in {
  from {
    opacity: 0;
    transform: translateY(-8px);
  }
}

@keyframes cardpool-trade-bar-glow {
  50% {
    box-shadow:
      0 0 0 1px rgba(0, 0, 0, 0.7),
      0 0 34px 2px rgba($color-accent-light, 0.7),
      0 14px 28px -12px rgba(0, 0, 0, 0.95);
  }
}

@media (prefers-reduced-motion: reduce) {
  .cardpool-trade-bar {
    animation: none;
  }
}

.cardpool-trade-bar__sigil {
  display: grid;
  flex: none;
  place-items: center;
  width: 38px;
  height: 38px;
  border: 1px solid $color-accent-light;
  border-radius: 50%;
  background: radial-gradient(circle at 50% 35%, rgba($color-accent-light, 0.35), rgba($color-accent, 0.12));
  color: $color-accent-light;
  font-size: 1.25rem;
  line-height: 1;
}

.cardpool-trade-bar__text {
  display: flex;
  flex: 1 1 260px;
  flex-direction: column;
  gap: 2px;
}

.cardpool-trade-bar__title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-2;
  color: $color-text;
  font-family: $font-family-ui;
  font-size: $font-size-base;
  font-weight: $font-weight-semibold;

  strong {
    color: $color-accent-light;
  }
}

.cardpool-trade-bar__hint {
  font-size: $font-size-sm;
  color: $color-text-muted;
}

.cardpool-trade-bar__count {
  padding: 2px 8px;
  border: 1px solid rgba($color-accent-light, 0.6);
  background: rgba($color-accent, 0.2);
  color: $color-accent-light;
  @include ui-label(0.62rem);
  letter-spacing: 0.12em;
}

.cardpool-trade-bar__button {
  padding: 10px 20px;
  @include button-minor(0.78rem);
}

.cardpool-trade-bar__close {
  border: 0;
  background: none;
  color: $color-text-muted;
  font-size: 1.2rem;
  cursor: pointer;

  &:hover {
    color: $color-text;
  }
}

.cardpool-toast {
  position: fixed;
  left: 50%;
  bottom: $spacing-6;
  z-index: 10002;
  max-width: min(520px, calc(100vw - 2rem));
  padding: 10px 16px;
  border: 1px solid rgba($color-accent, 0.35);
  background: #0e0c0a;
  box-shadow: 0 14px 30px -12px rgba(0, 0, 0, 0.95);
  color: $color-text;
  font-size: $font-size-sm;
  transform: translateX(-50%);
}

// Teleported to <body>: the commander confirmation, centered over the blurred page.
.commander-dialog {
  position: fixed;
  inset: 0;
  z-index: 10000;
  display: grid;
  place-items: center;
  padding: $spacing-6;
  overflow-y: auto;
  background: radial-gradient(
    circle at 50% 50%,
    rgba(0, 0, 0, 0.94) 0%,
    rgba(0, 0, 0, 0.82) 35%,
    rgba(0, 0, 0, 0.55) 70%,
    rgba(0, 0, 0, 0.35) 100%
  );
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);

  &__panel {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: $spacing-4;
    max-width: min(760px, 100%);
    text-align: center;
  }

  &__eyebrow {
    @include ui-label(0.68rem);
    letter-spacing: 0.3em;
    color: $color-accent;
  }

  &__title {
    margin-top: -$spacing-2;
    font-size: $font-size-2xl;
  }

  &__cards {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: $spacing-6;
  }

  &__card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: $spacing-2;
    margin: 0;
  }

  // Large, but always fits the viewport (two cards side by side for partners).
  &__img,
  &__plate {
    width: min(320px, 80vw, calc((100vh - 280px) * 63 / 88));
    min-width: 180px;
    aspect-ratio: 63 / 88;
    border-radius: 4.5% / 3.2%;
    box-shadow:
      0 0 0 1px rgba(0, 0, 0, 0.9),
      0 0 60px -10px rgba($color-accent, 0.45),
      0 30px 60px -20px rgba(0, 0, 0, 0.95);
  }

  &__plate {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: $spacing-2;
    padding: $spacing-4;
    background: $color-bg-elevated;
    font-family: $font-family-ui;
    font-weight: $font-weight-semibold;

    small {
      color: $color-text-muted;
      font-weight: normal;
    }
  }

  &__name {
    font-family: $font-family-ui;
    font-size: $font-size-base;
    font-weight: $font-weight-semibold;
    color: $color-text;
  }

  &__note {
    max-width: 30rem;
    color: $color-text-muted;
    font-size: $font-size-sm;
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: $spacing-3;
  }

  &__button {
    padding: 9px 18px;
    border: 1px solid $border-color-strong;
    background: rgba(3, 3, 3, 0.7);
    color: $color-text;
    font-family: $font-family-ui;
    font-size: $font-size-sm;
    font-weight: $font-weight-semibold;
    cursor: pointer;
    transition: border-color $transition-fast, color $transition-fast, background $transition-fast;

    &:hover,
    &:focus-visible {
      border-color: $color-accent;
      color: $color-accent;
    }

    &--primary {
      border-color: $color-accent;
      background: $color-accent;
      color: $color-text-inverse;

      &:hover,
      &:focus-visible {
        background: $color-accent-light;
        color: $color-text-inverse;
      }
    }
  }
}

.commander-dialog-enter-active,
.commander-dialog-leave-active {
  transition: opacity 0.2s ease;

  .commander-dialog__panel {
    transition: transform 0.2s ease;
  }
}

.commander-dialog-enter-from,
.commander-dialog-leave-to {
  opacity: 0;

  .commander-dialog__panel {
    transform: scale(0.96);
  }
}

// Teleported to <body>; fixed to the viewport next to the cursor.
.cardpool-preview {
  position: fixed;
  z-index: 9999;
  width: 280px;
  aspect-ratio: 63 / 88;
  border-radius: 14px;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.6), 0 0 0 1px rgba(0, 0, 0, 0.8);
  pointer-events: none;
}

@media (max-width: $breakpoint-md) {
  .cardpool {
    --cardpool-gutter: #{$spacing-3};
  }
}

@media (max-width: $breakpoint-sm) {
  .cardpool {
    --cardpool-gutter: 0px;
  }

  // Edge to edge, but text keeps a little air.
  .cardpool__header,
  .cardpool__loading,
  .cardpool__error {
    padding-inline: $spacing-3;
  }

  .cardpool__summary {
    width: 100%;
  }

  .cardpool__summary-item {
    flex: 1;
    min-width: 0;
  }
}
</style>
