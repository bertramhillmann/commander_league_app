<template>
  <div
    class="deck-view"
    :class="{ 'deck-view--dragging': dragKey !== null }"
    :style="{ '--deck-color': deckColor }"
    @contextmenu="onCardContextMenu"
  >
    <div class="deck-view__bar">
      <button
        type="button"
        class="deck-view__button deck-view__button--primary"
        title="Deck building mode: click cards in your cardpool to add them"
        @click="emit('edit')"
      >
        Edit commander deck
      </button>

      <button
        type="button"
        class="deck-view__button"
        title="Mana curve, card types, colours and test hands"
        :disabled="deck.cards.length === 0"
        @click="statsOpen = true"
      >
        Deck stats
      </button>

      <button
        type="button"
        class="deck-view__button"
        title="Give this deck its own name, to tell it apart from other decks with the same commander"
        @click="emit('rename')"
      >
        Rename
      </button>

      <button
        type="button"
        class="deck-view__button"
        :class="{ 'deck-view__button--active': deck.retired }"
        :aria-pressed="Boolean(deck.retired)"
        :disabled="retiring"
        :title="deck.retired ? 'Bring this commander back: it can be played and matched again' : 'Retire this commander: it is no longer played or matched'"
        @click="emit('retire', !deck.retired)"
      >
        {{ deck.retired ? 'Unretire' : 'Retire' }}
      </button>

      <details ref="colorPicker" class="deck-view__color">
        <summary class="deck-view__color-toggle" title="Deck colour">
          <span class="deck-view__color-swatch" />
          <span class="deck-view__control-label">Colour</span>
        </summary>
        <div class="deck-view__color-menu">
          <button
            v-for="color in DECK_COLOR_PALETTE"
            :key="color"
            type="button"
            class="deck-view__color-option"
            :class="{ 'deck-view__color-option--active': color === deckColor.toLowerCase() }"
            :style="{ background: color }"
            :title="color"
            :aria-label="`Use colour ${color}`"
            @click="setColor(color)"
          />
          <label class="deck-view__color-custom" title="Custom colour">
            <input type="color" :value="deckColor" aria-label="Custom deck colour" @change="setColor(($event.target as HTMLInputElement).value)" />
            Custom
          </label>
        </div>
      </details>

      <label class="deck-view__control">
        <span class="deck-view__control-label">Sort in groups</span>
        <select :value="deck.sortKey" class="deck-view__select" @change="setSortKey(($event.target as HTMLSelectElement).value as DeckSortKey)">
          <option value="name">Name</option>
          <option value="manaValue">Mana value</option>
          <option value="manual">Manual (drag)</option>
        </select>
      </label>

      <form class="deck-view__new-group" @submit.prevent="addGroup">
        <input
          v-model="newGroupName"
          type="text"
          maxlength="40"
          class="deck-view__input"
          placeholder="New group…"
          aria-label="New group name"
        />
        <button type="submit" class="deck-view__button" :disabled="!newGroupName.trim()">Add group</button>
      </form>

      <!-- Not about the deck itself: how it is shown here, and what to do with its list. -->
      <div class="deck-view__tools">
        <button type="button" class="deck-view__tool" @click="setAllCollapsed(!allCollapsed)">
          <svg viewBox="0 0 16 16" class="deck-view__tool-icon" aria-hidden="true">
            <path :d="allCollapsed ? 'M4 6l4-4 4 4M4 10l4 4 4-4' : 'M4 2l4 4 4-4M4 14l4-4 4 4'" />
          </svg>
          {{ allCollapsed ? 'Expand all' : 'Collapse all' }}
        </button>

        <button
          type="button"
          class="deck-view__tool"
          :class="{ 'deck-view__tool--active': addMode }"
          :aria-pressed="addMode"
          @click="addMode = !addMode"
        >
          <svg viewBox="0 0 16 16" class="deck-view__tool-icon" aria-hidden="true">
            <path :d="addMode ? 'M3 8.5l3.5 3.5L13 4.5' : 'M8 3v10M3 8h10'" />
          </svg>
          {{ addMode ? 'Done adding' : 'Add cards' }}
        </button>

        <button type="button" class="deck-view__tool" title="Download this deck as a comma separated list" @click="emit('export')">
          <svg viewBox="0 0 16 16" class="deck-view__tool-icon" aria-hidden="true">
            <path d="M8 2v8M4.5 7L8 10.5 11.5 7M3 13.5h10" />
          </svg>
          Export CSV
        </button>
      </div>

      <span class="deck-view__status" :class="`deck-view__status--${saveState ?? 'idle'}`" aria-live="polite">
        {{ saveStateLabel }}
      </span>
    </div>

    <div
      class="deck-view__rules"
      :class="validation.valid ? 'deck-view__rules--legal' : 'deck-view__rules--faulty'"
      role="status"
    >
      <span class="deck-view__rules-badge">{{ validation.valid ? 'Legal' : 'Faulty' }}</span>
      <span class="deck-view__rules-summary">
        <strong>{{ validation.mainCount }}</strong> / {{ validation.mainSize }} cards
        <span class="deck-view__rules-sep" aria-hidden="true">·</span>
        Commander: <strong>{{ validation.commanders.join(', ') || 'none' }}</strong>
      </span>
      <span v-if="!validation.complete" class="deck-view__rules-pending">Checking card data…</span>
      <ul v-if="!validation.valid" class="deck-view__rules-issues">
        <li v-for="issue in validation.issues" :key="issue">{{ issue }}</li>
      </ul>
    </div>

    <p v-if="deck.cards.length === 0 && !addMode" class="deck-view__empty">
      No cards in this deck yet. Use “Add cards” to pick them from your cardpool.
    </p>

    <PlayersCardpoolListView
      v-if="view === 'list'"
      :groups="listGroups"
      :keep-empty="customGroups"
      :collapsed="[...collapsedGroups]"
      removable
      movable
      @remove="removeCard"
      @move="moveCard"
      @toggle-group="toggleGroup"
    />

    <template v-else>
    <section
      v-for="(group, groupIndex) in groupedCards"
      v-show="group.cards.length > 0 || dragKey !== null || isCustomGroup(group.name)"
      :key="group.name"
      class="deck-view__group"
      :class="{
        'deck-view__group--maybe': group.name === MAYBEBOARD_GROUP,
        'deck-view__group--drop': dropGroup === group.name,
        'deck-view__group--collapsed': isCollapsed(group.name),
      }"
      @dragover.prevent="onDragOverGroup(group.name)"
      @dragleave="onDragLeaveGroup(group.name, $event)"
      @drop.prevent="onDrop(group.name)"
    >
      <header class="deck-view__group-head">
        <template v-if="renamingGroup === group.name">
          <form class="deck-view__rename" @submit.prevent="commitRename">
            <input
              ref="renameInput"
              v-model="renameValue"
              type="text"
              maxlength="40"
              class="deck-view__input"
              aria-label="Group name"
              @keydown.esc="renamingGroup = null"
              @blur="commitRename"
            />
          </form>
        </template>
        <h3 v-else class="deck-view__group-title">
          <button
            type="button"
            class="deck-view__group-toggle"
            :aria-expanded="!isCollapsed(group.name)"
            :title="isCollapsed(group.name) ? 'Show cards' : 'Hide cards'"
            @click="toggleGroup(group.name)"
          >
            <svg viewBox="0 0 12 12" class="deck-view__chevron" aria-hidden="true">
              <path d="M3 4.5 L6 7.5 L9 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            {{ group.name }}
            <span class="deck-view__group-count">{{ group.count }}</span>
          </button>
        </h3>

        <div class="deck-view__group-actions">
          <button type="button" class="deck-view__icon" title="Move group up" :disabled="groupIndex === 0" @click="moveGroup(group.name, -1)">↑</button>
          <button type="button" class="deck-view__icon" title="Move group down" :disabled="groupIndex === groupedCards.length - 1" @click="moveGroup(group.name, 1)">↓</button>
          <button v-if="isCustomGroup(group.name)" type="button" class="deck-view__icon" title="Rename group" @click="startRename(group.name)">✎</button>
          <button
            v-if="!isRequiredDeckGroup(group.name)"
            type="button"
            class="deck-view__icon"
            :title="isCustomGroup(group.name) ? 'Delete group (its cards go back to their type group)' : 'Delete group (its cards move to Other)'"
            @click="deleteGroup(group.name)"
          >×</button>
        </div>
      </header>

      <p v-if="!isCollapsed(group.name) && group.cards.length === 0" class="deck-view__drop-hint">Drop cards here</p>
      <ul v-else-if="!isCollapsed(group.name)" class="deck-view__grid">
        <PlayersCardpoolCardTile
          v-for="item in group.cards"
          :key="item.key"
          :entry="item.entry"
          :highlight="item.fault ? 'faulty' : group.name === MAYBEBOARD_GROUP ? 'maybe' : null"
          :label="item.fault ?? ''"
          :dots="decorate(item.entry).dots"
          :title="item.fault ? `${decorate(item.entry).title}\n${item.fault}` : decorate(item.entry).title"
          :slot-mark="group.name === MAYBEBOARD_GROUP && !item.entry.banned ? undefined : decorate(item.entry).slotMark"
          :show-quantity="item.basic"
          class="deck-view__card"
          :class="{ 'deck-view__card--dragging': dragKey === item.key }"
          draggable="true"
          @dragstart="onDragStart(item.key, $event)"
          @dragend="onDragEnd"
          @dragover.prevent.stop="onDragOverGroup(group.name)"
          @drop.prevent.stop="onDrop(group.name, item.key)"
        >
          <template #actions>
            <select
              class="deck-view__card-select"
              :value="group.name"
              aria-label="Move to group"
              @change="onGroupSelect(item.key, group.name, $event)"
            >
              <option v-for="name in deck.groups" :key="name" :value="name">{{ name }}</option>
            </select>
            <input
              v-if="item.basic"
              type="number"
              class="deck-view__card-qty"
              :min="1"
              :max="MAX_BASIC_LAND_QUANTITY"
              :value="item.entry.quantity"
              title="Set quantity"
              aria-label="Set quantity"
              @change="setQuantity(item.key, ($event.target as HTMLInputElement).valueAsNumber)"
            />
            <button type="button" class="deck-view__card-remove" title="Remove from deck" @click="removeCard(item.key)">×</button>
          </template>
        </PlayersCardpoolCardTile>
      </ul>
    </section>
    </template>

    <section v-if="addMode" class="deck-view__group deck-view__group--pool">
      <header class="deck-view__group-head">
        <h3 class="deck-view__group-title deck-view__group-title--plain">
          From your cardpool
          <span class="deck-view__group-count">{{ addableCards.length }}</span>
        </h3>
        <label v-if="commanderIdentity" class="deck-view__check">
          <input v-model="onlyCommanderColors" type="checkbox" />
          Only {{ validation.commanders.join(COMMANDER_NAME_JOINER) }}'s colours
        </label>
      </header>
      <p v-if="addableCards.length === 0" class="deck-view__drop-hint">Every matching card is already in this deck.</p>
      <PlayersCardpoolGrid v-else :cards="addableCards" :decorate="decorate" class="deck-view__grid">
        <template #actions="{ entry }">
          <button
            type="button"
            class="deck-view__card-add"
            :disabled="decorate(entry).blocked"
            :title="entry.banned ? 'Banned in Commander' : decorate(entry).blocked ? 'No game changer / combo slot left' : undefined"
            @click="addCard(entry.id, '')"
          >+ Deck</button>
          <button
            type="button"
            class="deck-view__card-add deck-view__card-add--maybe"
            :disabled="entry.banned"
            :title="entry.banned ? 'Banned in Commander' : undefined"
            @click="addCard(entry.id, MAYBEBOARD_GROUP)"
          >+ Maybe</button>
        </template>
      </PlayersCardpoolGrid>
    </section>

    <PlayersCardpoolContextMenu
      :open="cardMenu.key !== null"
      :title="cardMenuEntry?.name ?? ''"
      :items="cardMenuItems"
      :x="cardMenu.x"
      :y="cardMenu.y"
      @select="onCardMenuSelect"
      @close="closeCardMenu"
    />

    <PlayersCardpoolDeckStats :open="statsOpen" :deck="deck" :entries="entries" @update="update({ cards: $event })" @close="statsOpen = false" />
  </div>
</template>

<script setup lang="ts">
import {
  canPairCommanders,
  cardNameKey,
  COMMANDER_NAME_JOINER,
  DECK_COLOR_PALETTE,
  deckCardQuantity,
  deckCommanderName,
  isBasicLand,
  MAX_BASIC_LAND_QUANTITY,
  DEFAULT_DECK_GROUPS,
  isCommanderCard,
  isDefaultDeckGroup,
  isRequiredDeckGroup,
  deckTypeGroup,
  MAYBEBOARD_GROUP,
  resolveDeckCardGroup,
  type CardpoolDeck,
  type CardpoolEntry,
  type CardListGroup,
  type CardMenuItem,
  type CardTileDecor,
  type DeckCard,
  type DeckSortKey,
  type DeckValidation,
} from '~/utils/cardpool'

const props = defineProps<{
  deck: CardpoolDeck
  /** The whole cardpool, by card key. */
  entries: Map<string, CardpoolEntry>
  /** Keys of the cards that pass the toolbar filters. */
  visibleKeys: Set<string>
  /** Highlight, label, tooltip and deck dots for a card tile; the panel owns the deck colours. */
  decorate: (entry: CardpoolEntry) => CardTileDecor
  deckColor: string
  validation: DeckValidation
  saveState?: 'saving' | 'saved' | 'error'
  /** Card tiles, or the text list in columns. */
  view?: 'cards' | 'list'
  /** The panel's own actions on a card (switch printing, fix name, Scryfall), added to its right click menu. */
  cardActions?: (key: string) => CardMenuItem[]
  /** A retire / unretire request is under way. */
  retiring?: boolean
}>()

const emit = defineEmits<{
  update: [deck: CardpoolDeck]
  /** A context menu opened or closed (the panel hides its hover preview meanwhile). */
  menu: [open: boolean]
  /** One of the panel's own card actions (from cardActions) was picked. */
  cardAction: [action: string, key: string]
  /** Enter deck building mode for this deck. */
  edit: []
  /** Give the deck its own name. */
  rename: []
  /** Retire the deck's commander, or bring it back. */
  retire: [retired: boolean]
  /** Download the deck as a comma separated list. */
  export: []
}>()

const addMode = ref(false)
const statsOpen = ref(false)
const newGroupName = ref('')
const renamingGroup = ref<string | null>(null)
const renameValue = ref('')
const renameInput = ref<HTMLInputElement[] | null>(null)
const dragKey = ref<string | null>(null)
const dropGroup = ref<string | null>(null)

watch(() => props.deck.commanderNameKey, () => {
  addMode.value = props.deck.cards.length === 0
  renamingGroup.value = null
}, { immediate: true })

const saveStateLabel = computed(() => {
  if (props.saveState === 'saving') return 'Saving…'
  if (props.saveState === 'saved') return 'Saved'
  if (props.saveState === 'error') return 'Could not save'
  return ''
})

const deckKeys = computed(() => new Set(props.deck.cards.map((card) => cardNameKey(card.name))))

type DeckViewCard = {
  key: string
  index: number
  /** The cardpool entry, with the deck's quantity (basic lands can have many). */
  entry: CardpoolEntry
  basic: boolean
  fault?: string
}

const groupedCards = computed(() => {
  const byGroup = new Map<string, DeckViewCard[]>()
  for (const group of props.deck.groups) byGroup.set(group, [])

  props.deck.cards.forEach((card, index) => {
    const key = cardNameKey(card.name)
    const poolEntry = props.entries.get(key)
    if (!poolEntry || !props.visibleKeys.has(key)) return
    const group = resolveDeckCardGroup(card, props.deck, poolEntry.typeLine)
    byGroup.get(group)?.push({
      key,
      index,
      // The deck's copies, not the cardpool's (basic lands are unlimited there).
      entry: { ...poolEntry, quantity: deckCardQuantity(card), unlimited: false },
      basic: isBasicLand(card.name),
      fault: props.validation.faultyCards.get(key),
    })
  })

  return props.deck.groups.map((name) => {
    const cards = sortGroupCards(byGroup.get(name) ?? [])
    return { name, cards, count: cards.reduce((sum, item) => sum + item.entry.quantity, 0) }
  })
})

/** The groups as rows for the list view; faults and the Maybeboard are marked like on the tiles. */
const listGroups = computed<CardListGroup[]>(() => groupedCards.value.map((group) => ({
  name: group.name,
  rows: group.cards.map((item) => {
    const base = props.decorate(item.entry)
    return {
      entry: item.entry,
      quantity: item.entry.quantity,
      decor: {
        ...base,
        highlight: item.fault ? 'faulty' : group.name === MAYBEBOARD_GROUP ? 'maybe' : null,
        label: item.fault ?? '',
        title: item.fault ? `${base.title}\n${item.fault}` : base.title,
        accentColor: undefined,
      },
    }
  }),
})))

function sortGroupCards(cards: DeckViewCard[]) {
  const sorted = [...cards]
  switch (props.deck.sortKey) {
    case 'manual':
      return sorted.sort((left, right) => left.index - right.index)
    case 'manaValue':
      return sorted.sort((left, right) =>
        (left.entry.manaValue ?? 0) - (right.entry.manaValue ?? 0) || left.entry.name.localeCompare(right.entry.name))
    default:
      return sorted.sort((left, right) => left.entry.name.localeCompare(right.entry.name))
  }
}

// The commanders' colour identity together (partners, a commander and its Background),
// once the card data of all of them is known.
const commanderIdentity = computed(() => {
  const identities = props.validation.commanders.map((name) => props.entries.get(cardNameKey(name))?.colorIdentity)
  if (!identities.length || identities.some((colors) => !colors)) return undefined
  return [...new Set(identities.flatMap((colors) => colors!))]
})
const onlyCommanderColors = ref(true)

const addableCards = computed(() =>
  [...props.entries.values()]
    .filter((entry) => props.visibleKeys.has(entry.id) && !deckKeys.value.has(entry.id))
    .filter((entry) => {
      const identity = commanderIdentity.value
      if (!onlyCommanderColors.value || !identity || !entry.colorIdentity) return true
      return entry.colorIdentity.every((color) => identity.includes(color))
    })
    .sort((left, right) => left.name.localeCompare(right.name)),
)

function isCustomGroup(group: string) {
  return !isDefaultDeckGroup(group)
}

/** The deck's own groups (not the type groups): shown in the list view even while empty. */
const customGroups = computed(() => props.deck.groups.filter(isCustomGroup))

// ── Collapsed groups: a view preference, kept per deck in this browser ───────

const COLLAPSED_STORAGE_KEY = 'cardpool:collapsed-groups:v1'
const collapsedByDeck = ref<Record<string, string[]>>({})

onMounted(() => {
  try {
    const stored = JSON.parse(localStorage.getItem(COLLAPSED_STORAGE_KEY) ?? '{}')
    if (stored && typeof stored === 'object') collapsedByDeck.value = stored
  } catch {
    // A broken entry only costs the remembered state.
  }
})

const collapsedGroups = computed(() => new Set(collapsedByDeck.value[props.deck.commanderNameKey] ?? []))
const allCollapsed = computed(() => props.deck.groups.every((group) => collapsedGroups.value.has(group)))

function isCollapsed(group: string) {
  return collapsedGroups.value.has(group)
}

function storeCollapsed(groups: Set<string>) {
  const next = { ...collapsedByDeck.value }
  if (groups.size) next[props.deck.commanderNameKey] = [...groups]
  else delete next[props.deck.commanderNameKey]
  collapsedByDeck.value = next
  try {
    localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Storage full or blocked: the state still holds for this visit.
  }
}

function toggleGroup(group: string) {
  const next = new Set(collapsedGroups.value)
  if (!next.delete(group)) next.add(group)
  storeCollapsed(next)
}

function setAllCollapsed(collapsed: boolean) {
  storeCollapsed(collapsed ? new Set(props.deck.groups) : new Set())
}

// ── Mutations: each emits a new deck, the panel saves it ─────────────────────

function update(patch: Partial<CardpoolDeck>) {
  emit('update', { ...props.deck, ...patch })
}

function setSortKey(sortKey: DeckSortKey) {
  update({ sortKey })
}

const colorPicker = ref<HTMLDetailsElement | null>(null)

function setColor(color: string) {
  if (colorPicker.value) colorPicker.value.open = false
  update({ color: color.toLowerCase() })
}

/** Dropping a card into its own type group stores "automatic" again. */
function storedGroupFor(key: string, group: string) {
  const entry = props.entries.get(key)
  const autoGroup = deckTypeGroup(props.deck, entry?.typeLine, isCommanderCard(entry?.name ?? key, deckCommanderName(props.deck)))
  return group === autoGroup ? '' : group
}

/**
 * Makes a card the deck's commander. If it can pair with the one commander
 * already set (Partner, Choose a Background …), both lead the deck; otherwise
 * the previous commander goes back to its type group. Cards outside the new
 * colour identity are flagged by the rules.
 */
function setCommander(key: string) {
  const target = props.deck.cards.find((card) => cardNameKey(card.name) === key)
  if (!target) return
  const others = props.validation.commanders.filter((name) => cardNameKey(name) !== key)
  const targetEntry = props.entries.get(key) ?? { name: target.name }
  const partner = others.length === 1
    && canPairCommanders(props.entries.get(cardNameKey(others[0]!)) ?? { name: others[0]! }, targetEntry)
    ? others[0]!
    : null
  const cards = props.deck.cards.map((card) => {
    if (cardNameKey(card.name) === key) return { ...card, group: '' }
    if (partner && cardNameKey(card.name) === cardNameKey(partner)) return { ...card, group: '' }
    const group = resolveDeckCardGroup(card, props.deck, props.entries.get(cardNameKey(card.name))?.typeLine)
    return group === 'Commander' ? { ...card, group: '' } : card
  })
  update({ cards, commander: partner ? [partner, target.name].join(COMMANDER_NAME_JOINER) : target.name })
}

function setQuantity(key: string, quantity: number) {
  if (!Number.isFinite(quantity)) return
  update({
    cards: props.deck.cards.map((card) => (
      cardNameKey(card.name) === key ? { ...card, quantity: deckCardQuantity({ name: card.name, quantity }) } : card
    )),
  })
}

function moveCard(key: string, group: string, beforeKey?: string) {
  // Only one commander: moving a card there switches the commander.
  if (group === 'Commander') {
    setCommander(key)
    return
  }
  const cards = [...props.deck.cards]
  const fromIndex = cards.findIndex((card) => cardNameKey(card.name) === key)
  if (fromIndex === -1) return
  const [card] = cards.splice(fromIndex, 1)
  const moved: DeckCard = { ...card, group: storedGroupFor(key, group) }

  const beforeIndex = beforeKey && beforeKey !== key
    ? cards.findIndex((entry) => cardNameKey(entry.name) === beforeKey)
    : -1
  if (beforeIndex === -1) cards.push(moved)
  else cards.splice(beforeIndex, 0, moved)

  update({ cards })
}

/** The picker goes back to the card's group: a move the panel refuses (no slot left) leaves the card where it is. */
function onGroupSelect(key: string, current: string, event: Event) {
  const select = event.target as HTMLSelectElement
  const group = select.value
  select.value = current
  if (group !== current) moveCard(key, group)
}

function addCard(key: string, group: string) {
  const entry = props.entries.get(key)
  if (!entry || deckKeys.value.has(key)) return
  update({ cards: [...props.deck.cards, { name: entry.name, group }] })
}

// ── Context menu: the Maybeboard is always one right click away ─────────────

const cardMenu = reactive<{ key: string | null, x: number, y: number }>({ key: null, x: 0, y: 0 })
const cardMenuEntry = computed(() => (cardMenu.key ? props.entries.get(cardMenu.key) ?? null : null))

function deckCardGroup(key: string) {
  const card = props.deck.cards.find((entry) => cardNameKey(entry.name) === key)
  return card ? resolveDeckCardGroup(card, props.deck, props.entries.get(key)?.typeLine) : null
}

const cardMenuItems = computed<CardMenuItem[]>(() => {
  const key = cardMenu.key
  if (!key) return []
  const extra = props.cardActions?.(key) ?? []
  // The panel's keys must not collide with the deck's own actions below.
  return [...deckMenuItems(key), ...extra.map((item) => ({ ...item, key: `${PANEL_ACTION_PREFIX}${item.key}` }))]
})

const PANEL_ACTION_PREFIX = 'panel:'

function deckMenuItems(key: string): CardMenuItem[] {
  const group = deckCardGroup(key)
  // A card from "Add cards", not in the deck yet.
  if (group === null) {
    if (props.entries.get(key)?.banned) {
      return [
        { key: 'add-maybe', label: 'Add to Maybeboard', icon: '◇', hint: 'Banned in Commander', disabled: true },
        { key: 'add-deck', label: 'Add to deck', icon: '+', hint: 'Banned in Commander', disabled: true },
      ]
    }
    return [
      { key: 'add-maybe', label: 'Add to Maybeboard', icon: '◇' },
      blockedByKey(key)
        ? { key: 'add-deck', label: 'Add to deck', icon: '+', hint: 'No game changer / combo slot left', disabled: true }
        : { key: 'add-deck', label: 'Add to deck', icon: '+' },
    ]
  }
  // The deck's own groups, so cards reach them without dragging (the list view has no group picker).
  const toCustom: CardMenuItem[] = customGroups.value
    .filter((name) => name !== group)
    .map((name) => ({ key: `${GROUP_ACTION_PREFIX}${name}`, label: `Move to ${name}`, icon: '→' }))
  if (group === MAYBEBOARD_GROUP) {
    return [
      { key: 'to-maybe', label: 'In the Maybeboard', icon: '✓', done: true, disabled: true },
      { key: 'to-deck', label: 'Move back into the deck', icon: '↩', hint: `To ${autoGroupFor(key)}` },
      ...toCustom,
    ]
  }
  const backToType: CardMenuItem[] = isCustomGroup(group)
    ? [{ key: 'to-deck', label: `Move back to ${autoGroupFor(key)}`, icon: '↩', hint: `From ${group}` }]
    : []
  return [{ key: 'to-maybe', label: 'Move to Maybeboard', icon: '◇', hint: `From ${group}` }, ...backToType, ...toCustom]
}

function blockedByKey(key: string) {
  const entry = props.entries.get(key)
  return Boolean(entry && props.decorate(entry).blocked)
}

const GROUP_ACTION_PREFIX = 'group:'

function onCardContextMenu(event: MouseEvent) {
  const tile = (event.target as Element | null)?.closest?.('[data-card-key]')
  const key = tile?.getAttribute('data-card-key')
  // Form controls on a tile keep the browser's own menu.
  if (!key || (event.target as Element).closest('select, input')) return
  event.preventDefault()
  cardMenu.key = key
  cardMenu.x = event.clientX
  cardMenu.y = event.clientY
  emit('menu', true)
}

function closeCardMenu() {
  cardMenu.key = null
  emit('menu', false)
}

// Switching decks re-uses this view; leaving it closes the menu.
watch(() => props.deck.commanderNameKey, () => {
  if (cardMenu.key !== null) closeCardMenu()
})
onBeforeUnmount(() => {
  if (cardMenu.key !== null) closeCardMenu()
})

/** The group a card falls into on its own: its type group, or Commander for the commander. */
function autoGroupFor(key: string) {
  const entry = props.entries.get(key)
  return deckTypeGroup(props.deck, entry?.typeLine, isCommanderCard(entry?.name ?? key, deckCommanderName(props.deck)))
}

function onCardMenuSelect(action: string) {
  const key = cardMenu.key
  if (!key) return
  if (action.startsWith(PANEL_ACTION_PREFIX)) emit('cardAction', action.slice(PANEL_ACTION_PREFIX.length), key)
  else if (action.startsWith(GROUP_ACTION_PREFIX)) moveCard(key, action.slice(GROUP_ACTION_PREFIX.length))
  else if (action === 'to-maybe') moveCard(key, MAYBEBOARD_GROUP)
  else if (action === 'to-deck') moveCard(key, autoGroupFor(key))
  else if (action === 'add-maybe') addCard(key, MAYBEBOARD_GROUP)
  else if (action === 'add-deck') addCard(key, '')
}

function removeCard(key: string) {
  update({ cards: props.deck.cards.filter((card) => cardNameKey(card.name) !== key) })
}

function moveGroup(group: string, delta: -1 | 1) {
  const groups = [...props.deck.groups]
  const index = groups.indexOf(group)
  const target = index + delta
  if (index === -1 || target < 0 || target >= groups.length) return
  ;[groups[index], groups[target]] = [groups[target], groups[index]]
  update({ groups })
}

function groupNameTaken(name: string, except?: string) {
  const lower = name.toLowerCase()
  return props.deck.groups.some((group) => group !== except && group.toLowerCase() === lower)
}

function addGroup() {
  const name = newGroupName.value.trim()
  if (!name || groupNameTaken(name)) return
  const groups = [...props.deck.groups]
  const maybeIndex = groups.indexOf(MAYBEBOARD_GROUP)
  groups.splice(maybeIndex === -1 ? groups.length : maybeIndex, 0, name)
  newGroupName.value = ''
  update({ groups })
}

function startRename(group: string) {
  renamingGroup.value = group
  renameValue.value = group
  nextTick(() => renameInput.value?.[0]?.focus())
}

function commitRename() {
  const from = renamingGroup.value
  const to = renameValue.value.trim()
  renamingGroup.value = null
  if (!from || !to || to === from || groupNameTaken(to, from) || DEFAULT_DECK_GROUPS.includes(to)) return
  update({
    groups: props.deck.groups.map((group) => (group === from ? to : group)),
    cards: props.deck.cards.map((card) => (card.group === from ? { ...card, group: to } : card)),
  })
}

/**
 * Deletes a group. Cards put into a custom group go back to their own group;
 * the cards of a deleted type group (Creature, Land …) move to Other.
 */
function deleteGroup(group: string) {
  if (isRequiredDeckGroup(group)) return
  update({
    groups: props.deck.groups.filter((name) => name !== group),
    cards: props.deck.cards.map((card) => (card.group === group ? { ...card, group: '' } : card)),
  })
}

// ── Drag and drop ────────────────────────────────────────────────────────────

function onDragStart(key: string, event: DragEvent) {
  dragKey.value = key
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', key)
  }
}

function onDragEnd() {
  dragKey.value = null
  dropGroup.value = null
}

function onDragOverGroup(group: string) {
  if (dragKey.value !== null) dropGroup.value = group
}

function onDragLeaveGroup(group: string, event: DragEvent) {
  const related = event.relatedTarget as Node | null
  if (related && (event.currentTarget as Node).contains(related)) return
  if (dropGroup.value === group) dropGroup.value = null
}

function onDrop(group: string, beforeKey?: string) {
  const key = dragKey.value
  onDragEnd()
  if (!key) return
  // Positions only matter in manual order; otherwise a drop just changes the group.
  moveCard(key, group, props.deck.sortKey === 'manual' ? beforeKey : undefined)
}
</script>

<style lang="scss" scoped>
$maybe-color: #6fa8d6;
$faulty-color: #e0605a;

.deck-view {
  display: flex;
  flex-direction: column;
  gap: $spacing-4;

  &__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: $spacing-3;
    padding: $spacing-2 $spacing-3;
    background: rgba(255, 255, 255, 0.02);
    border: 1px solid $border-color;
    border-left: 2px solid var(--deck-color);
  }

  &__color {
    position: relative;
  }

  &__color-toggle {
    display: inline-flex;
    align-items: center;
    gap: $spacing-2;
    padding: 5px 10px 5px 6px;
    border: 1px solid $border-color-strong;
    background: rgba(3, 3, 3, 0.6);
    cursor: pointer;
    list-style: none;

    &::-webkit-details-marker {
      display: none;
    }

    &:hover {
      border-color: var(--deck-color);
    }
  }

  &__color-swatch {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: var(--deck-color);
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.9), 0 0 10px -2px var(--deck-color);
  }

  &__color-menu {
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    z-index: 20;
    display: grid;
    grid-template-columns: repeat(6, 26px);
    gap: 6px;
    padding: $spacing-3;
    border: 1px solid $border-color-strong;
    background: #0a0908;
    box-shadow: 0 14px 30px -10px rgba(0, 0, 0, 0.9);
  }

  &__color-option {
    width: 26px;
    height: 26px;
    border: 2px solid transparent;
    border-radius: 50%;
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.9);
    cursor: pointer;
    transition: transform $transition-fast;

    &:hover {
      transform: scale(1.12);
    }

    &--active {
      border-color: #fff;
    }
  }

  &__color-custom {
    grid-column: 1 / -1;
    display: inline-flex;
    align-items: center;
    gap: $spacing-2;
    padding-top: $spacing-2;
    border-top: 1px solid $border-color;
    @include ui-label(0.64rem);
    color: $color-text-muted;
    cursor: pointer;

    input {
      width: 28px;
      height: 22px;
      padding: 0;
      border: 1px solid $border-color-strong;
      background: transparent;
      cursor: pointer;
    }
  }

  &__control {
    display: inline-flex;
    align-items: center;
    gap: $spacing-2;
  }

  &__control-label {
    @include ui-label(0.66rem);
    color: $color-text-muted;
  }

  &__select,
  &__input {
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

  &__new-group,
  &__rename {
    display: inline-flex;
    gap: $spacing-2;
  }

  &__input {
    width: 11rem;
  }

  &__button {
    padding: 7px 12px;
    border: 1px solid $border-color-strong;
    background: rgba(3, 3, 3, 0.6);
    color: $color-text;
    @include ui-label(0.68rem);
    cursor: pointer;
    transition: border-color $transition-fast, color $transition-fast;

    &:hover:not(:disabled) {
      border-color: $color-accent;
      color: $color-accent;
    }

    &:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    &--active {
      border-color: $color-accent;
      color: $color-accent;
      background: rgba($color-accent, 0.1);
    }

    &--primary {
      border-color: $color-accent;
      background: $color-accent;
      color: $color-text-inverse;

      &:hover:not(:disabled) {
        background: $color-accent-light;
        color: $color-text-inverse;
      }
    }
  }

  // Quiet, borderless and with an icon, on one shared plate: not to be taken for the deck's own buttons.
  &__tools {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 2px;
    padding: 2px;
    border-radius: $border-radius-full;
    background: rgba(255, 255, 255, 0.06);
  }

  &__tool {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 12px;
    border: 0;
    border-radius: $border-radius-full;
    background: transparent;
    color: $color-text-muted;
    font-family: $font-family-base;
    font-size: $font-size-sm;
    cursor: pointer;
    transition: background $transition-fast, color $transition-fast;

    &:hover {
      background: rgba(255, 255, 255, 0.08);
      color: $color-text;
    }

    &--active {
      background: rgba($color-accent, 0.16);
      color: $color-accent-light;
    }
  }

  &__tool-icon {
    width: 13px;
    height: 13px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  &__status {
    margin-left: auto;
    font-size: $font-size-xs;
    color: $color-text-muted;

    &--saved { color: $color-success; }
    &--error { color: $color-danger; }
  }

  // ── Commander rules status ─────────────────────────────────────────────────

  &__rules {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px $spacing-3;
    padding: $spacing-2 $spacing-3;
    border: 1px solid $border-color;
    font-size: $font-size-sm;
    color: $color-text-muted;

    strong {
      color: $color-text;
      font-weight: $font-weight-semibold;
    }

    &--faulty {
      border-color: rgba($faulty-color, 0.35);
      background: rgba($faulty-color, 0.05);
    }
  }

  &__rules-badge {
    padding: 2px 8px;
    border-radius: $border-radius-full;
    @include ui-label(0.62rem);
    letter-spacing: 0.14em;

    .deck-view__rules--legal & {
      background: rgba($color-success, 0.14);
      color: $color-success;
    }

    .deck-view__rules--faulty & {
      background: rgba($faulty-color, 0.16);
      color: $faulty-color;
    }
  }

  &__rules-sep {
    margin: 0 4px;
  }

  &__rules-pending {
    font-size: $font-size-xs;
    font-style: italic;
  }

  &__rules-issues {
    flex-basis: 100%;
    display: flex;
    flex-wrap: wrap;
    gap: 4px $spacing-4;
    margin: 0;
    padding: 0;
    list-style: none;
    color: $color-text;

    li::before {
      content: '•';
      margin-right: 6px;
      color: $faulty-color;
    }
  }

  &__check {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: $font-size-sm;
    color: $color-text-muted;
    cursor: pointer;

    input {
      accent-color: $color-accent;
    }
  }

  &__group-title--plain {
    display: inline-flex;
    align-items: center;
    gap: $spacing-2;
    font-family: $font-family-ui;
    font-weight: $font-weight-semibold;
  }

  &__card-qty {
    width: 44px;
    padding: 3px 4px;
    border: 1px solid $border-color-strong;
    background: rgba(3, 3, 3, 0.9);
    color: $color-text;
    font-size: 0.72rem;
    font-variant-numeric: tabular-nums;
    text-align: center;
  }

  &__empty {
    padding: $spacing-6;
    background: $color-bg-card;
    color: $color-text-muted;
    font-size: $font-size-sm;
    text-align: center;
  }

  &__group {
    display: flex;
    flex-direction: column;
    gap: $spacing-3;
    padding: $spacing-2;
    border: 1px solid transparent;
    transition: border-color $transition-fast, background $transition-fast;

    &--drop {
      border-color: rgba($color-accent, 0.6);
      background: rgba($color-accent, 0.05);
    }

    &--maybe .deck-view__group-toggle {
      color: $maybe-color;
    }

    &--pool {
      margin-top: $spacing-4;
      padding-top: $spacing-4;
      border-top: 1px solid $border-color;
    }
  }

  &--dragging &__group:not(.deck-view__group--pool) {
    border-style: dashed;
    border-color: $border-color-strong;

    &.deck-view__group--drop {
      border-color: $color-accent;
    }
  }

  &__group-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: $spacing-3;
    padding-bottom: 6px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  }

  &__group-title {
    margin: 0;
    font-size: $font-size-base;
  }

  &__group-toggle {
    display: inline-flex;
    align-items: center;
    gap: $spacing-2;
    padding: 4px 6px 4px 2px;
    border: 0;
    background: transparent;
    color: $color-text;
    font-family: $font-family-ui;
    font-size: $font-size-base;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.02em;
    cursor: pointer;

    &:hover {
      color: #fff;

      .deck-view__chevron {
        color: $color-text;
      }
    }

    &:focus-visible {
      outline: 1px solid $color-accent;
      outline-offset: 2px;
    }
  }

  &__chevron {
    width: 12px;
    height: 12px;
    color: $color-text-muted;
    transition: transform $transition-fast;

    .deck-view__group--collapsed & {
      transform: rotate(-90deg);
    }
  }

  &__group--collapsed {
    gap: 0;

    .deck-view__group-head {
      padding-bottom: 0;
      border-bottom-color: transparent;
    }
  }

  &__group-count {
    min-width: 22px;
    padding: 0 6px;
    border-radius: $border-radius-full;
    background: rgba(255, 255, 255, 0.06);
    font-size: $font-size-xs;
    font-weight: $font-weight-medium;
    color: $color-text-muted;
    text-align: center;
  }

  &__group-actions {
    display: inline-flex;
    gap: 2px;
    opacity: 0.35;
    transition: opacity $transition-fast;

    .deck-view__group-head:hover &,
    .deck-view__group-head:focus-within & {
      opacity: 1;
    }
  }

  &__icon {
    width: 26px;
    height: 26px;
    border: 1px solid transparent;
    background: transparent;
    color: $color-text-muted;
    font-size: 0.85rem;
    cursor: pointer;

    &:hover:not(:disabled) {
      border-color: $border-color-strong;
      color: $color-accent;
    }

    &:disabled {
      opacity: 0.3;
      cursor: default;
    }
  }

  &__drop-hint {
    padding: $spacing-4;
    color: $color-text-muted;
    font-size: $font-size-sm;
    text-align: center;
  }

  &__grid {
    display: grid;
    // The card size of the filter bar sets the narrowest a tile may get; tiles stretch to fill each row.
    grid-template-columns: repeat(auto-fill, minmax(min(100%, calc(150px * var(--cardpool-card-scale, 1))), 1fr));
    gap: $spacing-3;
    list-style: none;
  }

  &__card {
    cursor: grab;

    &--dragging {
      opacity: 0.35;
    }
  }

  &__card-select {
    flex: 1;
    min-width: 0;
    padding: 3px 4px;
    border: 1px solid $border-color-strong;
    background: rgba(3, 3, 3, 0.9);
    color: $color-text;
    font-size: 0.7rem;
  }

  &__card-remove,
  &__card-add {
    padding: 3px 8px;
    border: 1px solid $border-color-strong;
    background: rgba(3, 3, 3, 0.9);
    color: $color-text;
    font-family: $font-family-ui;
    font-size: 0.7rem;
    font-weight: $font-weight-bold;
    cursor: pointer;

    &:hover {
      border-color: $color-accent;
      color: $color-accent;
    }
  }

  &__card-remove:hover {
    border-color: $color-danger;
    color: $color-danger;
  }

  &__card-add {
    flex: 1;

    &--maybe:hover {
      border-color: $maybe-color;
      color: $maybe-color;
    }
  }
}
</style>
