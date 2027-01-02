<template>
  <div
    ref="rootEl"
    class="filters"
    :class="{
      'filters--disabled': disabled,
      'filters--compact': compact,
      'filters--slots': slots,
      'filters--row-wrapped': rowWraps,
      'filters--tight-groups': tightGroups,
      'filters--collapsed': isCollapsed,
    }"
  >
    <!-- Same astrolabe as the ornate page headings, faint behind the frame -->
    <svg class="filters__sigil" viewBox="0 0 400 160" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" stroke-width="1">
        <path d="M70 160 A130 130 0 0 1 330 160" />
        <path d="M100 160 A100 100 0 0 1 300 160" opacity="0.7" />
        <path d="M150 160 A50 50 0 0 1 250 160" opacity="0.45" />
        <path d="M200 8 L200 70" />
        <path d="M118 18 L178 66" opacity="0.8" />
        <path d="M282 18 L222 66" opacity="0.8" />
        <path d="M60 40 L150 82" opacity="0.4" />
        <path d="M340 40 L250 82" opacity="0.4" />
        <path d="M112 12 L124 24 M124 12 L112 24" />
        <path d="M276 12 L288 24 M288 12 L276 24" />
      </g>
      <path d="M200 30 L208 40 L200 50 L192 40 Z" fill="currentColor" opacity="0.85" />
    </svg>
    <span class="filters__corner filters__corner--tl" aria-hidden="true" />
    <span class="filters__corner filters__corner--tr" aria-hidden="true" />
    <span class="filters__corner filters__corner--bl" aria-hidden="true" />
    <span class="filters__corner filters__corner--br" aria-hidden="true" />

    <!-- Folded: the whole bar is gone, this button alone brings it back. -->
    <button
      v-if="isCollapsed"
      ref="openButton"
      type="button"
      class="filters__open"
      :aria-expanded="false"
      :aria-controls="`${rowId} ${groupsId}`"
      :title="activeCount ? `Show filters (${activeCount} on)` : 'Show filters'"
      @click="toggleCollapsed"
    >
      <svg viewBox="0 0 20 20" aria-hidden="true" class="filters__open-icon">
        <path d="M3 4 H17 L11.5 10.5 V16 L8.5 14.5 V10.5 Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" />
      </svg>
      Filters
      <span v-if="activeCount > 0" class="filters__open-badge">{{ activeCount }}</span>
      <svg viewBox="0 0 10 6" aria-hidden="true" class="filters__open-caret">
        <path d="M1 1 L5 5 L9 1" fill="none" stroke="currentColor" stroke-width="1.5" />
      </svg>
    </button>

    <div v-show="!isCollapsed" :id="rowId" ref="rowEl" class="filters__row">
      <div class="filters__search">
        <svg viewBox="0 0 20 20" aria-hidden="true" class="filters__search-icon">
          <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6" />
          <path d="M13 13 L18 18" stroke="currentColor" stroke-width="1.6" />
        </svg>
        <!-- The "?" beside the magnifier explains the search operators: on hover, on focus, or pinned by a click / tap. -->
        <button
          ref="helpButton"
          type="button"
          class="filters__search-help"
          :class="{ 'filters__search-help--open': helpOpen }"
          aria-label="Search help"
          :aria-expanded="helpOpen"
          :aria-describedby="helpOpen ? helpId : undefined"
          @mouseenter="openHelp"
          @mouseleave="!helpPinned && closeHelp()"
          @focus="openHelp"
          @blur="closeHelp"
          @click="toggleHelpPin"
          @keydown.esc="closeHelp"
        >
          <span class="filters__search-help-mark" aria-hidden="true">?</span>
        </button>
        <label class="filters__search-field">
          <span class="visually-hidden">Search cards</span>
          <input
            :value="query"
            type="search"
            class="filters__input"
            :placeholder="searchPlaceholder"
            :disabled="disabled"
            @input="emit('update:query', ($event.target as HTMLInputElement).value)"
          />
        </label>

        <Teleport to="body">
          <div
            v-if="helpOpen"
            :id="helpId"
            class="search-help"
            role="tooltip"
            :style="{ top: `${helpPosition.top}px`, left: `${helpPosition.left}px` }"
          >
            <p class="search-help__title">Searching the cardpool</p>
            <p class="search-help__intro">A word finds cards with it in their name, type line, rules text, set or tags.</p>
            <dl class="search-help__ops">
              <div class="search-help__op">
                <dt><kbd>+</kbd></dt>
                <dd>All terms must match<code>creature + graveyard</code></dd>
              </div>
              <div class="search-help__op">
                <dt><kbd>|</kbd></dt>
                <dd>Any one of them may match<code>elf | goblin</code></dd>
              </div>
              <div class="search-help__op">
                <dt><kbd>!</kbd></dt>
                <dd>Leave out cards that match<code>!in deck</code></dd>
              </div>
              <div class="search-help__op">
                <dt><kbd>type:</kbd></dt>
                <dd>Only the type line (<kbd>t:</kbd> for short)<code>type: creature + graveyard</code></dd>
              </div>
              <div class="search-help__op">
                <dt><kbd>%</kbd></dt>
                <dd>After a set code: every card of the set in order, the missing ones greyed out<code>fdn% + creature</code></dd>
              </div>
            </dl>
            <p class="search-help__note"><kbd>+</kbd> binds tighter than <kbd>|</kbd>: <code>type: dragon + flying | type: angel</code> is flying dragons or any angel.</p>
            <p class="search-help__subtitle">Tags</p>
            <p class="search-help__tags">
              <code>in deck</code><code>maybeboard</code><code>reserved</code><code>pending</code><code>irregular</code><code>in trade</code><code>requested</code><code>not found</code><code>foil</code><code>basic land</code>
            </p>
            <p class="search-help__subtitle">Set checklist</p>
            <p class="search-help__note">
              A set code with <kbd>%</kbd> after it, like <code>fdn%</code>, lists every card of that set in collector number order.
              Cards in the cardpool show normally (a copy in any printing counts), the missing ones greyed out, and a line above
              the cards counts how many of the set are there. Other terms and filters still apply: <code>fdn% + creature</code>.
              In a deck, <code>fdn%</code> only filters to the set's cards.
            </p>
          </div>
        </Teleport>
      </div>

      <label v-if="showSort" ref="sortEl" class="filters__sort">
        <span class="filters__legend">Order by</span>
        <select
          :value="sortKey"
          class="filters__select"
          :disabled="disabled"
          @change="emit('update:sortKey', ($event.target as HTMLSelectElement).value as CardpoolSortKey)"
        >
          <option value="color">Colour, then mana value</option>
          <option value="name">Name</option>
          <option value="rarity">Rarity</option>
          <option value="manaValue">Mana value</option>
          <option value="quantity">Copies</option>
          <option value="set">Set</option>
          <option value="recent">Recently added</option>
        </select>
      </label>

      <div v-if="$slots.actions" ref="actionsEl" class="filters__actions">
        <slot name="actions" />
      </div>

      <!-- Fold the whole bar away. -->
      <button
        ref="toggleButton"
        type="button"
        class="filters__toggle"
        :aria-expanded="true"
        :aria-controls="`${rowId} ${groupsId}`"
        title="Hide filters"
        @click="toggleCollapsed"
      >
        <svg viewBox="0 0 20 20" aria-hidden="true" class="filters__toggle-icon">
          <path d="M3 4 H17 L11.5 10.5 V16 L8.5 14.5 V10.5 Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
        </svg>
        <svg viewBox="0 0 10 6" aria-hidden="true" class="filters__toggle-caret">
          <path d="M1 5 L5 1 L9 5" fill="none" stroke="currentColor" stroke-width="1.3" />
        </svg>
      </button>
    </div>

    <div v-show="!isCollapsed" :id="groupsId" ref="groupsEl" class="filters__groups">
      <fieldset class="filters__group" :class="{ 'filters__group--narrowed': colors.size > 0 }">
        <legend class="filters__legend">Colour</legend>
        <div class="filters__symbols">
          <template v-for="(option, index) in colorOptions" :key="option.key">
            <!-- LLANOWAR ELVES (server/utils/elves): now and then a second green symbol, which filters nothing. -->
            <button
              v-if="index === elfAt && elfShown"
              type="button" class="filters__symbol" title="Green" aria-label="Green" aria-pressed="false"
              :disabled="disabled" @click="claimElves"
            >
              <img :src="manaSymbolUrl('G')" alt="" class="filters__symbol-img" draggable="false" />
            </button>
            <button
              type="button"
              class="filters__symbol"
              :class="{ 'filters__symbol--active': colors.has(option.key) }"
              :title="option.label"
              :aria-label="option.label"
              :aria-pressed="colors.has(option.key)"
              :disabled="disabled"
              @click="toggle('colors', option.key)"
            >
              <span v-if="option.key === 'M'" class="filters__multicolor" />
              <img v-else :src="manaSymbolUrl(option.key)" alt="" class="filters__symbol-img" draggable="false" />
            </button>
          </template>
        </div>
      </fieldset>

      <fieldset class="filters__group" :class="{ 'filters__group--narrowed': manaValues.size > 0 }">
        <legend class="filters__legend">Mana value</legend>
        <div class="filters__symbols">
          <button
            v-for="value in MANA_VALUE_FILTERS"
            :key="value"
            type="button"
            class="filters__symbol filters__symbol--cost"
            :class="{ 'filters__symbol--active': manaValues.has(value) }"
            :title="value === MANA_VALUE_FILTER_MAX ? 'Mana value 6 or more' : `Mana value ${value}`"
            :aria-label="value === MANA_VALUE_FILTER_MAX ? 'Mana value 6 or more' : `Mana value ${value}`"
            :aria-pressed="manaValues.has(value)"
            :disabled="disabled"
            @click="toggle('manaValues', value)"
          >
            <img :src="manaSymbolUrl(String(value))" alt="" class="filters__symbol-img" draggable="false" />
            <span v-if="value === MANA_VALUE_FILTER_MAX" class="filters__plus" aria-hidden="true">+</span>
          </button>
        </div>
      </fieldset>

      <fieldset class="filters__group">
        <legend class="filters__legend">Type</legend>
        <div class="filters__symbols">
          <!-- Looks like the other pills; a native select underneath, so keyboards and phones get their own picker. -->
          <label
            class="filters__pill filters__pill--select"
            :class="{ 'filters__pill--active': cardType !== 'all', 'filters__pill--disabled': disabled }"
          >
            <span class="visually-hidden">Card type</span>
            <svg v-if="cardType === 'Land'" viewBox="0 0 20 20" aria-hidden="true" class="filters__pill-icon">
              <path d="M2 16 L7.5 7 L10.5 11.5 L13 8 L18 16 Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
            </svg>
            <svg v-else-if="cardType === 'Commander'" viewBox="0 0 20 20" aria-hidden="true" class="filters__pill-icon">
              <path d="M3 15.5 L2.5 6 L7 10 L10 4 L13 10 L17.5 6 L17 15.5 Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
            </svg>
            <svg v-else viewBox="0 0 20 20" aria-hidden="true" class="filters__pill-icon">
              <rect x="5" y="2.5" width="10" height="15" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5" />
              <path d="M7.5 6 H12.5 M7.5 13.5 H12.5" stroke="currentColor" stroke-width="1.2" />
            </svg>
            <select
              :value="cardType"
              class="filters__pill-select"
              :disabled="disabled"
              @change="emit('update:cardType', ($event.target as HTMLSelectElement).value as CardpoolTypeFilter | 'all')"
            >
              <option value="all">All types</option>
              <option v-for="option in typeOptions" :key="option.key" :value="option.key">{{ option.label }}</option>
            </select>
            <svg viewBox="0 0 10 6" aria-hidden="true" class="filters__pill-caret">
              <path d="M1 1 L5 5 L9 1" fill="none" stroke="currentColor" stroke-width="1.3" />
            </svg>
          </label>
        </div>
      </fieldset>

      <fieldset class="filters__group" :class="{ 'filters__group--narrowed': rarity !== 'all' }">
        <legend class="filters__legend">
          Rarity<span v-if="rarity !== 'all'" class="filters__legend-value"> · {{ rarityLabel(rarity) }}</span>
        </legend>
        <div class="filters__symbols">
          <button
            v-for="option in rarityOptions"
            :key="option.key"
            type="button"
            class="filters__gem"
            :class="[`filters__gem--${option.key}`, { 'filters__symbol--active': rarity === option.key }]"
            :title="option.label"
            :aria-label="option.label"
            :aria-pressed="rarity === option.key"
            :disabled="disabled"
            @click="emit('update:rarity', rarity === option.key ? 'all' : option.key)"
          >
            <span class="filters__gem-stone" />
          </button>
        </div>
      </fieldset>

      <!-- Own cardpool: only the cards other players have on their wantlist. -->
      <fieldset v-if="wantedByOthers !== null" class="filters__group" :class="{ 'filters__group--narrowed': wantedByOthers }">
        <legend class="filters__legend">Wanted</legend>
        <div class="filters__symbols">
          <button
            type="button"
            class="filters__pill"
            :class="{ 'filters__pill--active': wantedByOthers }"
            :aria-pressed="wantedByOthers"
            :disabled="disabled"
            title="Only your cards that other players have on their wantlist"
            @click="emit('update:wantedByOthers', !wantedByOthers)"
          >
            <span aria-hidden="true">★</span>
            By others<template v-if="wantedCount !== undefined"> · {{ wantedCount }}</template>
          </button>
        </div>
      </fieldset>

      <div class="filters__end">
      <p
        v-if="activeCount > 0 && totalCount !== undefined && matchCount !== undefined"
        class="filters__hits"
        role="status"
        aria-live="polite"
      >
        <span class="filters__legend">Showing</span>
        <span class="filters__hits-value">
          <strong :class="{ 'filters__hits-none': matchCount === 0 }">{{ matchCount }}</strong>
          <span class="filters__hits-sep">/</span>{{ totalCount }}
          <button
            type="button"
            class="filters__clear"
            :title="`Clear filters (${activeCount})`"
            :aria-label="`Clear filters (${activeCount})`"
            @click="clearAll"
          >
            <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 2 L8 8 M8 2 L2 8" stroke="currentColor" stroke-width="1.4" /></svg>
          </button>
        </span>
      </p>
      <button
        v-else-if="activeCount > 0"
        type="button"
        class="filters__clear filters__clear--wide"
        @click="clearAll"
      >
        Clear filters ({{ activeCount }})
      </button>

      <!-- The deck on screen: game changer / combo slots still free. -->
      <p v-if="slots" class="filters__hits filters__slots" role="status" aria-live="polite" :title="slotsTitle">
        <span class="filters__legend">{{ slots.used > slots.total ? 'Slots over' : 'Slots left' }}</span>
        <span class="filters__hits-value">
          <span class="filters__slot-pips" aria-hidden="true">
            <i v-for="index in slots.total" :key="index" class="filters__slot-pip" :class="{ 'filters__slot-pip--free': index > slots.used }" />
          </span>
          <template v-if="slots.used > slots.total"><strong class="filters__slots-over">{{ slots.used - slots.total }}</strong></template>
          <template v-else>
            <strong :class="{ 'filters__hits-none': slots.used === slots.total }">{{ slots.total - slots.used }}</strong>
            <span class="filters__hits-sep">/</span>{{ slots.total }}
          </template>
        </span>
      </p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  CARDPOOL_TYPE_FILTERS,
  MANA_VALUE_FILTER_MAX,
  MANA_VALUE_FILTERS,
  type CardpoolColorFilter,
  type CardpoolRarity,
  type CardpoolSortKey,
  type CardpoolTypeFilter,
} from '~/utils/cardpool'
import { isUnlockFound } from '~/composables/unlocks/useUnlocks'

const props = withDefaults(defineProps<{
  query: string
  colors: Set<CardpoolColorFilter>
  manaValues: Set<number>
  rarity: CardpoolRarity | 'all'
  sortKey: CardpoolSortKey
  cardType?: CardpoolTypeFilter | 'all'
  showSort?: boolean
  disabled?: boolean
  /** Pinned under the top menu: tighter spacing. */
  compact?: boolean
  /** Cards left after filtering; shown as matchCount / totalCount while any filter is on. */
  matchCount?: number
  totalCount?: number
  /** Game changer / combo slots of the deck on screen, and what takes them. */
  slots?: { used: number, total: number, taken: string[] } | null
  searchPlaceholder?: string
  /** "Wanted by others" toggle (own cardpool); null hides it. */
  wantedByOthers?: boolean | null
  /** How many of the cards other players want, beside the toggle. */
  wantedCount?: number
}>(), {
  wantedByOthers: null,
  wantedCount: undefined,
  cardType: 'all',
  showSort: true,
  disabled: false,
  compact: false,
  slots: null,
  searchPlaceholder: 'Search name, type, text or set…',
})

const emit = defineEmits<{
  'update:query': [value: string]
  'update:colors': [value: Set<CardpoolColorFilter>]
  'update:manaValues': [value: Set<number>]
  'update:rarity': [value: CardpoolRarity | 'all']
  'update:sortKey': [value: CardpoolSortKey]
  'update:cardType': [value: CardpoolTypeFilter | 'all']
  'update:wantedByOthers': [value: boolean]
}>()

const TYPE_PLURALS: Record<CardpoolTypeFilter, string> = {
  Commander: 'Commanders',
  Creature: 'Creatures',
  Planeswalker: 'Planeswalkers',
  Battle: 'Battles',
  Instant: 'Instants',
  Sorcery: 'Sorceries',
  Artifact: 'Artifacts',
  Enchantment: 'Enchantments',
  Land: 'Lands',
}
const typeOptions = CARDPOOL_TYPE_FILTERS.map((key) => ({ key, label: TYPE_PLURALS[key] }))

// LLANOWAR ELVES (server/utils/elves): 1 time in ELF_CHANCE a cardpool's colours have a second
// green symbol, at a random place; clicking it unlocks. The server notes the offer before it shows.
const ELF_CHANCE = 1 / 150
const elfAt = ref(-1)
const elfClaimed = ref(false)
const elfShown = computed(() => elfAt.value >= 0 && !elfClaimed.value && !isUnlockFound('elves'))
onMounted(async () => {
  if (!useAuth().user.value || isUnlockFound('elves') || Math.random() >= ELF_CHANCE) return
  try {
    const { free } = await $fetch<{ free: boolean }>('/api/unlocks/elves')
    if (free) elfAt.value = Math.floor(Math.random() * colorOptions.length)
  } catch {
    // No elf today.
  }
})
function claimElves() {
  elfClaimed.value = true
  void $fetch('/api/unlocks/elves', { method: 'POST' }).catch(() => {})
}

const colorOptions: Array<{ key: CardpoolColorFilter, label: string }> = [
  { key: 'W', label: 'White' },
  { key: 'U', label: 'Blue' },
  { key: 'B', label: 'Black' },
  { key: 'R', label: 'Red' },
  { key: 'G', label: 'Green' },
  { key: 'C', label: 'Colourless' },
  { key: 'M', label: 'Multicolour' },
]

const rarityOptions: Array<{ key: CardpoolRarity, label: string }> = [
  { key: 'common', label: 'Common' },
  { key: 'uncommon', label: 'Uncommon' },
  { key: 'rare', label: 'Rare' },
  { key: 'mythic', label: 'Mythic' },
]

const activeCount = computed(() =>
  props.colors.size + props.manaValues.size + (props.rarity === 'all' ? 0 : 1) + (props.query.trim() ? 1 : 0)
    + (props.cardType === 'all' ? 0 : 1) + (props.wantedByOthers ? 1 : 0),
)

// ── Layout: a crowded bar tidies up, and the bar can fold away ───────────────

/** The search field's flex-basis in the stylesheet: below that it gives up its line. */
const SEARCH_MIN_REM = 18
/** The fold toggle's width in the stylesheet (counted in, so it never wraps alone). */
const TOGGLE_WIDTH = 46
const COLLAPSED_STORAGE_KEY = 'cardpool:filters-collapsed:v1'

const rowId = useId()
const groupsId = useId()
const rootEl = ref<HTMLElement | null>(null)
const rowEl = ref<HTMLElement | null>(null)
const toggleButton = ref<HTMLButtonElement | null>(null)
const openButton = ref<HTMLButtonElement | null>(null)
const sortEl = ref<HTMLElement | null>(null)
const actionsEl = ref<HTMLElement | null>(null)
const groupsEl = ref<HTMLElement | null>(null)

/** Search, order and actions no longer fit one line: the search takes the first line on its own. */
const rowWraps = ref(false)
/** Folded down to the "Filters" button, on any screen size; the choice is remembered. */
const isCollapsed = ref(false)

/** The groups move closer together: that alone keeps them (and the hit count) on one line. */
const tightGroups = ref(false)
/** Space between groups in rem, as the stylesheet sets --group-pad: loose (16px with deck slots or on phones), tight. */
const GROUP_PAD_LOOSE_REM = 1.5
const GROUP_PAD_NARROW_REM = 1
const GROUP_PAD_TIGHT_REM = 0.75

/**
 * The groups' own widths without the space between them, the count of those spaces, and the hit count's width.
 * Kept from when they were last visible: folded away they measure 0.
 */
const groupsSize = { content: 0, pads: 0, rest: 0 }
/** Room search, order, actions and toggle need on one line; kept like groupsSize. */
let rowNeed = 0
/** The frame's padding and border around the lines, kept too: folded, the frame has neither. */
let frameInset = 0

function measureLayout() {
  layoutFrame = 0
  const root = rootEl.value
  const row = rowEl.value
  if (!root || !row) return
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  if (row.offsetParent !== null) {
    frameInset = root.offsetWidth - row.clientWidth
    const gap = Number.parseFloat(getComputedStyle(row).columnGap) || 0
    // Natural widths only: none of these depend on whether the row is wrapped, so the result cannot flip-flop.
    const parts = [SEARCH_MIN_REM * rem, sortEl.value?.getBoundingClientRect().width ?? 0, actionsEl.value?.getBoundingClientRect().width ?? 0, TOGGLE_WIDTH]
      .filter((width) => width > 0)
    rowNeed = parts.reduce((sum, width) => sum + width, 0) + gap * (parts.length - 1)
  }
  // The outer box keeps its width when folded, so the lines' room is known even then.
  const available = root.offsetWidth - frameInset
  rowWraps.value = rowNeed > available + 0.5

  const groups = groupsEl.value
  if (groups && groups.offsetParent !== null) {
    const children = [...groups.children] as HTMLElement[]
    groupsSize.content = 0
    groupsSize.pads = 0
    groupsSize.rest = 0
    for (const child of children) {
      const width = child.getBoundingClientRect().width
      if (!child.classList.contains('filters__group')) {
        groupsSize.rest += width
        continue
      }
      // Without its padding, so the sum holds whichever spacing is on right now.
      const style = getComputedStyle(child)
      const paddingLeft = Number.parseFloat(style.paddingLeft) || 0
      const paddingRight = Number.parseFloat(style.paddingRight) || 0
      groupsSize.content += width - paddingLeft - paddingRight
      groupsSize.pads += (paddingLeft > 0 ? 1 : 0) + (paddingRight > 0 ? 1 : 0)
    }
    // A group that opens a new line drops its divider and moves flush left (a data attribute: Vue leaves it alone).
    let lineBottom = -Infinity
    for (const child of children) {
      const bottom = child.offsetTop + child.offsetHeight
      child.toggleAttribute('data-line-start', bottom > lineBottom + 8)
      lineBottom = Math.max(lineBottom, bottom)
    }
  }
  const narrow = Boolean(props.slots) || window.matchMedia('(max-width: 768px)').matches
  const needWith = (padRem: number) => groupsSize.content + groupsSize.rest + groupsSize.pads * padRem * rem
  const fitsLoose = needWith(narrow ? GROUP_PAD_NARROW_REM : GROUP_PAD_LOOSE_REM) <= available + 0.5
  const fitsTight = needWith(GROUP_PAD_TIGHT_REM) <= available + 0.5
  tightGroups.value = !fitsLoose && fitsTight
}

let layoutFrame = 0
let layoutObserver: ResizeObserver | null = null
function scheduleLayout() {
  if (!layoutFrame) layoutFrame = requestAnimationFrame(measureLayout)
}

function toggleCollapsed() {
  isCollapsed.value = !isCollapsed.value
  try { localStorage.setItem(COLLAPSED_STORAGE_KEY, isCollapsed.value ? '1' : '0') } catch { /* only the remembered choice is lost */ }
  nextTick(() => {
    // The pressed button is gone: keep the focus on its counterpart.
    const counterpart = isCollapsed.value ? openButton.value : toggleButton.value
    counterpart?.focus({ preventScroll: true })
    if (!isCollapsed.value) revealBar()
  })
}

/** On phones only the folded button is pinned: opened further down the page, the bar is back at the top, out of sight. */
function revealBar() {
  const root = rootEl.value
  if (!root) return
  const pinnedAt = Number.parseFloat(getComputedStyle(root).scrollMarginTop) || 0
  if (root.getBoundingClientRect().top < pinnedAt - 1) root.scrollIntoView({ block: 'start' })
}

onMounted(() => {
  try { isCollapsed.value = localStorage.getItem(COLLAPSED_STORAGE_KEY) === '1' } catch { /* see above */ }
  measureLayout()
  if (typeof ResizeObserver === 'undefined') return
  layoutObserver = new ResizeObserver(scheduleLayout)
  for (const element of [rootEl.value, rowEl.value, groupsEl.value]) if (element) layoutObserver.observe(element)
})

// The parts whose width counts come and go (sort hidden on a deck, slider only in card view …).
watch([sortEl, actionsEl], (elements, previous) => {
  if (!layoutObserver) return
  for (const element of previous ?? []) if (element) layoutObserver.unobserve(element)
  for (const element of elements) if (element) layoutObserver.observe(element)
  scheduleLayout()
}, { flush: 'post' })

// The hit count and the deck slots come and go with the filters: the groups may need less room (or more).
watch(() => [activeCount.value, props.matchCount, props.totalCount, props.slots], scheduleLayout, { flush: 'post' })

// Unfolded again: measure afresh (counts, legends and actions may have changed meanwhile).
watch(isCollapsed, (folded) => {
  if (!folded) nextTick(scheduleLayout)
})

onBeforeUnmount(() => {
  layoutObserver?.disconnect()
  if (layoutFrame) cancelAnimationFrame(layoutFrame)
})

const slotsTitle = computed(() => [
  'Game changers and 2-card combos take one slot each.',
  'Combos of bracket 4 and up are recognised automatically (data: Commander Spellbook and EDHREC).',
  ...(props.slots?.taken.length ? ['In slots:', ...props.slots.taken] : []),
].join('\n'))

/** Scryfall's mana symbol artwork (W, U, B, R, G, C, 0–6 …). */
function manaSymbolUrl(symbol: string) {
  return `https://svgs.scryfall.io/card-symbols/${symbol}.svg`
}

function rarityLabel(key: CardpoolRarity | 'all') {
  return rarityOptions.find((option) => option.key === key)?.label ?? ''
}

function toggle(kind: 'colors', value: CardpoolColorFilter): void
function toggle(kind: 'manaValues', value: number): void
function toggle(kind: 'colors' | 'manaValues', value: CardpoolColorFilter | number) {
  if (kind === 'colors') {
    const next = new Set(props.colors)
    if (!next.delete(value as CardpoolColorFilter)) next.add(value as CardpoolColorFilter)
    emit('update:colors', next)
  } else {
    const next = new Set(props.manaValues)
    if (!next.delete(value as number)) next.add(value as number)
    emit('update:manaValues', next)
  }
}

// ── Search help popover ──────────────────────────────────────────────────────

const HELP_WIDTH = 360
const VIEWPORT_MARGIN = 8

const helpId = useId()
const helpButton = ref<HTMLButtonElement | null>(null)
const helpOpen = ref(false)
/** Clicked or tapped open: stays until clicked again, Escape or focus moves on. */
const helpPinned = ref(false)
const helpPosition = reactive({ top: 0, left: 0 })

/** Below the "?" button, kept inside the viewport (fixed, so the pinned filter bar can carry it). */
function placeHelp() {
  const rect = helpButton.value?.getBoundingClientRect()
  if (!rect) return
  const width = Math.min(HELP_WIDTH, window.innerWidth - VIEWPORT_MARGIN * 2)
  helpPosition.top = rect.bottom + 10
  helpPosition.left = Math.max(VIEWPORT_MARGIN, Math.min(rect.left - 10, window.innerWidth - width - VIEWPORT_MARGIN))
}

function openHelp() {
  placeHelp()
  helpOpen.value = true
}

function closeHelp() {
  helpOpen.value = false
  helpPinned.value = false
}

function toggleHelpPin() {
  helpPinned.value = !helpPinned.value
  if (helpPinned.value) openHelp()
  else helpOpen.value = false
}

// The page moves under a fixed popover: follow the "?" button.
function onViewportChange() {
  if (helpOpen.value) placeHelp()
}

// A press anywhere else closes a pinned popover (Safari does not focus, so never blurs, a clicked button).
function onPointerDown(event: PointerEvent) {
  if (helpOpen.value && !helpButton.value?.contains(event.target as Node)) closeHelp()
}

onMounted(() => {
  window.addEventListener('scroll', onViewportChange, { passive: true, capture: true })
  window.addEventListener('resize', onViewportChange, { passive: true })
  document.addEventListener('pointerdown', onPointerDown)
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onViewportChange, { capture: true })
  window.removeEventListener('resize', onViewportChange)
  document.removeEventListener('pointerdown', onPointerDown)
})

function clearAll() {
  emit('update:query', '')
  emit('update:colors', new Set())
  emit('update:manaValues', new Set())
  emit('update:rarity', 'all')
  emit('update:cardType', 'all')
  if (props.wantedByOthers) emit('update:wantedByOthers', false)
}
</script>

<style lang="scss" scoped>
$gilt: $color-accent;
$frame-bg: #0b0908;
$slot-color: #c79bff;

.filters {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: $spacing-4;
  padding: $spacing-4 $spacing-6 $spacing-4;
  border: 1px solid rgba($gilt, 0.22);
  background:
    radial-gradient(70% 120% at 50% 0%, rgba($gilt, 0.07), transparent 65%),
    linear-gradient(180deg, #0f0d0b, $frame-bg);
  box-shadow:
    inset 0 0 0 3px $frame-bg,
    inset 0 0 0 4px rgba($gilt, 0.1),
    0 12px 28px -18px rgba(0, 0, 0, 0.9);
  isolation: isolate;
  // The pinned toolbar around it lets clicks through.
  pointer-events: auto;
  // Clear of the sticky top menu when scrolled to (see revealBar).
  scroll-margin-top: calc(var(--cardpool-sticky-top, 66px) + #{$spacing-3});
  transition: padding $transition-fast, gap $transition-fast;

  &--disabled {
    opacity: 0.55;
  }

  &--compact {
    gap: $spacing-2;
    padding: $spacing-2 $spacing-4;
    background: linear-gradient(180deg, rgba(15, 13, 11, 0.98), rgba(11, 9, 8, 0.98));
    box-shadow:
      inset 0 0 0 3px $frame-bg,
      inset 0 0 0 4px rgba($gilt, 0.1),
      0 14px 28px -12px rgba(0, 0, 0, 0.95);

    .filters__sigil {
      display: none;
    }

    .filters__groups {
      padding-top: $spacing-2;
    }

    .filters__group {
      gap: 4px;
    }
  }

  &__sigil {
    position: absolute;
    top: 2px;
    left: 50%;
    z-index: -1;
    width: min(420px, 70%);
    transform: translateX(-50%);
    color: rgba($gilt, 0.09);
    pointer-events: none;
  }

  // Gilt corner pieces: an L with a small diamond at its knee.
  &__corner {
    position: absolute;
    width: 18px;
    height: 18px;
    border-color: rgba($gilt, 0.6);
    border-style: solid;
    border-width: 0;
    pointer-events: none;

    &::after {
      content: '';
      position: absolute;
      width: 5px;
      height: 5px;
      background: $gilt;
      transform: rotate(45deg);
    }

    &--tl { top: -1px; left: -1px; border-top-width: 1px; border-left-width: 1px; &::after { top: -3px; left: -3px; } }
    &--tr { top: -1px; right: -1px; border-top-width: 1px; border-right-width: 1px; &::after { top: -3px; right: -3px; } }
    &--bl { bottom: -1px; left: -1px; border-bottom-width: 1px; border-left-width: 1px; &::after { bottom: -3px; left: -3px; } }
    &--br { bottom: -1px; right: -1px; border-bottom-width: 1px; border-right-width: 1px; &::after { bottom: -3px; right: -3px; } }
  }

  // ── Search row ─────────────────────────────────────────────────────────────

  &__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: $spacing-3;
  }

  &__search {
    position: relative;
    flex: 1 1 18rem;
    display: flex;
    align-items: center;
  }

  &__search-field {
    flex: 1;
    display: flex;
  }

  // The magnifier: decoration only.
  &__search-icon {
    position: absolute;
    top: 50%;
    left: 11px;
    z-index: 1;
    width: 16px;
    height: 16px;
    color: rgba($gilt, 0.7);
    transform: translateY(-50%);
    pointer-events: none;
  }

  // The "?" beside it: hover, focus or tap for the search help.
  &__search-help {
    position: absolute;
    top: 50%;
    left: 31px;
    z-index: 1;
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: rgba($gilt, 0.7);
    cursor: help;
    transform: translateY(-50%);
    transition: color $transition-fast, background $transition-fast;

    &:hover,
    &--open {
      color: $gilt;
      background: rgba($gilt, 0.1);
    }

    &:focus-visible {
      outline: 2px solid $gilt;
      outline-offset: 1px;
    }
  }

  &__search-help-mark {
    display: grid;
    place-items: center;
    width: 15px;
    height: 15px;
    border: 1.4px solid currentColor;
    border-radius: 50%;
    font-family: $font-family-ui;
    font-size: 0.62rem;
    font-weight: $font-weight-bold;
    line-height: 1;
  }

  &__input,
  &__select {
    width: 100%;
    padding: 9px 12px;
    border: 1px solid rgba($gilt, 0.3);
    background: rgba(3, 3, 3, 0.85);
    color: $color-text;
    font: inherit;
    font-size: $font-size-sm;
    transition: border-color $transition-fast, box-shadow $transition-fast;

    &:focus {
      outline: none;
      border-color: $gilt;
      box-shadow: 0 0 0 3px rgba($gilt, 0.12);
    }
  }

  &__input {
    padding-left: 60px;
  }

  &__sort {
    display: inline-flex;
    align-items: center;
    gap: $spacing-2;
  }

  &__select {
    width: auto;
    min-width: 9.5rem;
    cursor: pointer;
  }

  // Beside the hit count: a small × that clears every filter.
  &__clear {
    display: inline-grid;
    place-items: center;
    width: 22px;
    height: 22px;
    margin-left: 10px;
    padding: 0;
    border: 1px solid rgba($gilt, 0.35);
    border-radius: 50%;
    background: transparent;
    color: $color-text-muted;
    cursor: pointer;
    vertical-align: middle;
    transition: border-color $transition-fast, color $transition-fast, background $transition-fast;

    svg {
      width: 9px;
      height: 9px;
    }

    &:hover {
      border-color: $gilt;
      background: rgba($gilt, 0.1);
      color: $gilt;
    }

    &:focus-visible {
      outline: 2px solid $gilt;
      outline-offset: 2px;
    }

    // No hit count to sit beside (no totals given): spelled out.
    &--wide {
      width: auto;
      height: 32px;
      margin: 0;
      padding: 0 12px;
      border-radius: 0;
      @include ui-label(0.64rem);
      letter-spacing: 0.14em;
    }
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: $spacing-2;
    margin-left: auto;
  }

  // ── Stacked bar: the search on a line of its own, order left and actions right below it ──

  &--row-wrapped &__search {
    flex-basis: 100%;
  }

  &--row-wrapped &__sort {
    margin-right: auto;
  }

  // ── Fold toggle ────────────────────────────────────────────────────────────

  &__toggle {
    position: relative;
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    gap: 5px;
    width: 46px; // TOGGLE_WIDTH in the script
    height: 34px;
    margin-left: auto;
    padding: 0;
    border: 1px solid rgba($gilt, 0.3);
    background: rgba(3, 3, 3, 0.85);
    color: $color-text-muted;
    cursor: pointer;
    transition: border-color $transition-fast, color $transition-fast, box-shadow $transition-fast;

    &:hover {
      border-color: $gilt;
      color: $color-text;
    }

    &:focus-visible {
      outline: 2px solid $gilt;
      outline-offset: 2px;
    }
  }

  &__actions + &__toggle {
    margin-left: 0;
  }

  &__toggle-icon {
    width: 16px;
    height: 16px;
  }

  &__toggle-caret {
    width: 9px;
    height: 6px;
    opacity: 0.8;
  }

  // ── Folded: no frame, only the gilt button at the right ─────────────────────

  // The box stays full width (the script measures it), but lets clicks through to the cards around the button.
  &--collapsed {
    flex-direction: row;
    justify-content: flex-end;
    padding: 0;
    border: 0;
    background: none;
    box-shadow: none;
    pointer-events: none;

    .filters__sigil,
    .filters__corner {
      display: none;
    }
  }

  // Solid gilt with a dark ring and a glow: stands out over card art as well as the page.
  &__open {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    height: 38px;
    padding: 0 14px 0 12px;
    border: 1px solid $color-accent-light;
    background: linear-gradient(180deg, $color-accent-light, $gilt 60%);
    color: $frame-bg;
    @include ui-label(0.7rem);
    letter-spacing: 0.18em;
    cursor: pointer;
    pointer-events: auto;
    box-shadow:
      0 0 0 3px rgba($frame-bg, 0.92),
      0 0 0 4px rgba($gilt, 0.55),
      0 0 22px 2px rgba($gilt, 0.45),
      0 12px 26px -10px rgba(0, 0, 0, 0.95);
    transition: filter $transition-fast, box-shadow $transition-fast, transform $transition-fast;

    &:hover {
      filter: brightness(1.1);
      transform: translateY(-1px);
      box-shadow:
        0 0 0 3px rgba($frame-bg, 0.92),
        0 0 0 4px $gilt,
        0 0 28px 4px rgba($gilt, 0.6),
        0 14px 28px -10px rgba(0, 0, 0, 0.95);
    }

    &:focus-visible {
      outline: 2px solid $color-text;
      outline-offset: 6px;
    }
  }

  &__open-icon {
    width: 16px;
    height: 16px;
  }

  &__open-caret {
    width: 10px;
    height: 6px;
  }

  // How many filters are on, so they are not forgotten while folded away.
  &__open-badge {
    display: grid;
    place-items: center;
    min-width: 19px;
    height: 19px;
    padding: 0 5px;
    border-radius: 10px;
    background: $frame-bg;
    color: $color-accent-light;
    font-family: $font-family-ui;
    font-size: 0.7rem;
    font-weight: $font-weight-bold;
    letter-spacing: 0;
    line-height: 1;
  }

  // ── Filter groups ──────────────────────────────────────────────────────────

  &__groups {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: $spacing-3 0;
    padding-top: $spacing-4;
    border-top: 1px solid rgba($gilt, 0.14);
  }

  &__group {
    --group-pad: #{$spacing-6};
    position: relative;
    display: flex;
    flex-direction: column;
    gap: $spacing-2;
    margin: 0;
    padding: 0 var(--group-pad);
    border: 0;
    min-inline-size: 0;

    &:first-child {
      padding-left: 0;
    }

    // First on a wrapped line: no divider, flush with the line above. Shifted, not unpadded,
    // so the widths the script measures stay the same whichever line a group lands on.
    &[data-line-start]:not(:first-child) {
      left: calc(-1 * var(--group-pad));

      &::before,
      &::after {
        display: none;
      }
    }

    // Divider with a small diamond between groups.
    & + &::before {
      content: '';
      position: absolute;
      left: 0;
      top: 6px;
      bottom: 4px;
      width: 1px;
      background: linear-gradient(180deg, transparent, rgba($gilt, 0.3) 30%, rgba($gilt, 0.3) 70%, transparent);
    }

    & + &::after {
      content: '';
      position: absolute;
      left: -3px;
      top: 50%;
      width: 7px;
      height: 7px;
      background: $frame-bg;
      border: 1px solid rgba($gilt, 0.55);
      transform: translateY(-50%) rotate(45deg);
    }
  }

  &__legend {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0;
    @include ui-label(0.64rem);
    letter-spacing: 0.22em;
    color: $color-text-muted;

    &::before {
      content: '';
      width: 5px;
      height: 5px;
      background: rgba($gilt, 0.7);
      transform: rotate(45deg);
    }
  }

  &__sort &__legend::before {
    display: none;
  }

  &__legend-value {
    color: $gilt;
  }

  // A deck on screen: the groups move closer, so its slots fit on the same line.
  &--slots &__group {
    --group-pad: #{$spacing-4};
  }

  // Closer still when that is all it takes to keep the groups and the hit count on one line
  // (GROUP_PAD_TIGHT_REM in the script; the two above are GROUP_PAD_LOOSE_REM and GROUP_PAD_NARROW_REM).
  &--tight-groups &__group {
    --group-pad: #{$spacing-3};
  }

  // ── Hit count and deck slots (right end of the filter groups) ──────────────

  &__end {
    display: flex;
    align-items: flex-end;
    gap: $spacing-3;
    margin-left: auto;

    // Narrow legends: both counts fit beside the groups.
    .filters__legend {
      letter-spacing: 0.14em;

      &::before {
        display: none;
      }
    }

    &:empty {
      display: none;
    }
  }

  &__hits {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: $spacing-2;
    margin: 0;
  }

  &__hits-value {
    font-family: $font-family-ui;
    font-size: 1.1rem;
    line-height: 32px;
    color: $color-text-muted;
    font-variant-numeric: tabular-nums;

    strong {
      color: $gilt;
      font-size: 1.35rem;
      font-weight: $font-weight-bold;

      &.filters__hits-none {
        color: $color-text-muted;
      }
    }
  }

  &__slots {
    cursor: help;
  }

  &__slot-pips {
    display: inline-flex;
    gap: 7px;
    margin-right: 12px;
  }

  &__slot-pip {
    width: 10px;
    height: 10px;
    border: 1px solid rgba($slot-color, 0.45);
    transform: rotate(45deg);

    &--free {
      border-color: $slot-color;
      background: $slot-color;
      box-shadow: 0 0 8px rgba($slot-color, 0.6);
    }
  }

  &__slots-over {
    // Over the limit: the deck is not legal.
    .filters__hits-value & {
      color: $color-danger;
    }
  }

  &__hits-sep {
    margin: 0 4px;
    opacity: 0.5;
  }

  &__symbols {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  // ── Symbol buttons (mana symbols, gems) ────────────────────────────────────

  &__symbol,
  &__gem {
    position: relative;
    display: inline-grid;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    cursor: pointer;
    transition: transform $transition-fast, filter $transition-fast, opacity $transition-fast, box-shadow $transition-fast;

    &:hover:not(:disabled) {
      transform: translateY(-2px);
    }

    &:focus-visible {
      outline: 2px solid $gilt;
      outline-offset: 3px;
    }

    &:disabled {
      cursor: not-allowed;
    }
  }

  // Mana values are the main sorting lens of a deck: a touch larger.
  &__symbol--cost {
    width: 36px;
    height: 36px;
  }

  &__symbol-img {
    width: 100%;
    height: 100%;
    border-radius: 50%;
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.8);
    user-select: none;
  }

  // Five-colour disc for "multicolour", drawn like a mana symbol.
  &__multicolor {
    width: 100%;
    height: 100%;
    border-radius: 50%;
    background: conic-gradient(#f8f4d8 0 72deg, #6fb3e8 72deg 144deg, #a69f9d 144deg 216deg, #ec7b5a 216deg 288deg, #6bb07a 288deg 360deg);
    box-shadow: inset 0 0 0 2px rgba(0, 0, 0, 0.35), 0 2px 6px rgba(0, 0, 0, 0.8);
  }

  &__plus {
    position: absolute;
    right: -5px;
    top: -5px;
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: #1a1512;
    border: 1px solid rgba($gilt, 0.7);
    color: $gilt;
    font-family: $font-family-ui;
    font-size: 0.7rem;
    font-weight: $font-weight-bold;
    line-height: 1;
  }

  &__symbol--active,
  &__gem.filters__symbol--active {
    transform: translateY(-2px);
    box-shadow:
      0 0 0 2px $frame-bg,
      0 0 0 3.5px $gilt,
      0 0 16px 2px rgba($gilt, 0.45);
  }

  // ── Text toggles (Lands) ───────────────────────────────────────────────────

  &__pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    padding: 0 12px;
    border: 1px solid rgba($gilt, 0.3);
    background: rgba(3, 3, 3, 0.85);
    color: $color-text-muted;
    @include ui-label(0.64rem);
    letter-spacing: 0.14em;
    cursor: pointer;
    transition: border-color $transition-fast, color $transition-fast, box-shadow $transition-fast;

    &:hover:not(:disabled) {
      border-color: $gilt;
      color: $color-text;
    }

    &--active {
      border-color: $gilt;
      color: $gilt;
      box-shadow: 0 0 0 1px $gilt, 0 0 14px rgba($gilt, 0.35);
    }

    &:disabled {
      cursor: not-allowed;
    }
  }

  &__pill-icon {
    flex-shrink: 0;
    width: 16px;
    height: 16px;
  }

  // Type picker: the pill's look around a native select.
  &__pill--select {
    position: relative;
    padding-right: 10px;

    &:focus-within {
      border-color: $gilt;
      color: $color-text;
    }

    &.filters__pill--active {
      color: $gilt;
    }

    &.filters__pill--disabled {
      cursor: not-allowed;
    }
  }

  &__pill-select {
    appearance: none;
    // Fill the pill's height and centre the text in it, whatever the browser's own select box does.
    display: inline-flex;
    align-items: center;
    align-self: stretch;
    height: auto;
    min-block-size: 0;
    margin: 0;
    padding: 0 14px 0 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    line-height: 1;
    // As wide as the chosen type, not the longest one ("Planeswalkers"): no gap before the caret.
    field-sizing: content;
    color: inherit;
    font: inherit;
    letter-spacing: inherit;
    text-transform: inherit;
    cursor: pointer;

    &:focus {
      outline: none;
    }

    &:disabled {
      cursor: not-allowed;
    }

    // Fallback (browsers without customizable select): at least a dark native popup.
    color-scheme: dark;

    option {
      background: $frame-bg;
      color: $color-text;
      text-transform: none;
      letter-spacing: normal;
    }

    // Customizable select (Chromium): the popup gets the gilt frame of the search help.
    @supports (appearance: base-select) {
      &,
      &::picker(select) {
        appearance: base-select;
      }

      &::picker-icon {
        display: none; // the pill draws its own caret
      }

      // Hang the popup from the whole pill, not just the select inside it.
      &::picker(select) {
        position-anchor: --type-pill;
        min-inline-size: anchor-size(inline);
        margin-block: 6px;
        padding: 4px;
        border: 1px solid rgba($gilt, 0.4);
        background: linear-gradient(180deg, #13100d, $frame-bg);
        box-shadow:
          inset 0 0 0 3px $frame-bg,
          inset 0 0 0 4px rgba($gilt, 0.1),
          0 18px 36px -12px rgba(0, 0, 0, 0.95);
        color: $color-text;
      }

      option {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 7px 12px;
        border: 0;
        background: transparent;
        color: $color-text-muted;
        font-family: $font-family-ui;
        font-size: $font-size-sm;
        cursor: pointer;
        transition: background $transition-fast, color $transition-fast;

        // A gilt diamond marks the chosen type, like the legends.
        &::checkmark {
          content: '';
          flex-shrink: 0;
          width: 5px;
          height: 5px;
          background: $gilt;
          transform: rotate(45deg);
        }

        &:hover,
        &:focus-visible {
          outline: none;
          background: rgba($gilt, 0.12);
          color: $color-text;
        }

        &:checked {
          color: $gilt;
        }
      }
    }
  }

  &__pill-caret {
    position: absolute;
    right: 10px;
    width: 9px;
    height: 6px;
    opacity: 0.7;
    pointer-events: none;
    transition: transform $transition-fast;
  }

  @supports (appearance: base-select) {
    &__pill--select {
      anchor-name: --type-pill;
      anchor-scope: --type-pill; // one per filter bar, even with several on a page

      &:has(select:open) .filters__pill-caret {
        transform: rotate(180deg);
      }
    }
  }

  // ── Rarity gems ────────────────────────────────────────────────────────────

  &__gem {
    border-radius: 0;

    &.filters__symbol--active {
      border-radius: 50%;
    }
  }

  &__gem-stone {
    width: 20px;
    height: 20px;
    transform: rotate(45deg);
    background: linear-gradient(135deg, var(--gem-light), var(--gem) 55%, var(--gem-dark));
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.25), 0 0 0 1px rgba(0, 0, 0, 0.9), 0 2px 6px rgba(0, 0, 0, 0.8);
  }

  &__gem--common { --gem-light: #6b6b6b; --gem: #2a2a2a; --gem-dark: #0d0d0d; }
  &__gem--uncommon { --gem-light: #e8f0f4; --gem: #a5b4bc; --gem-dark: #5d6b72; }
  &__gem--rare { --gem-light: #fbe7a6; --gem: #d4aa4f; --gem-dark: #7f5f1e; }
  &__gem--mythic { --gem-light: #ffc08a; --gem: #e8602c; --gem-dark: #8c2a10; }
}

// Once a group narrows the list, its unchosen symbols recede.
.filters__group--narrowed .filters__symbol:not(.filters__symbol--active),
.filters__group--narrowed .filters__gem:not(.filters__symbol--active) {
  opacity: 0.38;
  filter: grayscale(0.7);

  &:hover:not(:disabled) {
    opacity: 0.8;
    filter: none;
  }
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

@media (max-width: $breakpoint-md) {
  .filters {
    padding: $spacing-3;
  }

  .filters--collapsed {
    padding: 0;
  }

  .filters__group {
    --group-pad: #{$spacing-4};
  }

  .filters__groups {
    gap: $spacing-4 0;
  }

  // On the left, clear of the deck list's tab at the screen's right edge.
  .filters__end {
    gap: $spacing-6;
    margin-left: 0;
  }

  .filters__hits {
    align-items: flex-start;
  }
}
</style>

<!-- Teleported to <body>: not scoped. -->
<style lang="scss">
.search-help {
  position: fixed;
  z-index: 10050;
  width: min(360px, calc(100vw - 16px));
  padding: $spacing-3 $spacing-4;
  border: 1px solid rgba($color-accent, 0.4);
  background: linear-gradient(180deg, #13100d, #0b0908);
  box-shadow: inset 0 0 0 3px #0b0908, inset 0 0 0 4px rgba($color-accent, 0.1), 0 18px 36px -12px rgba(0, 0, 0, 0.95);
  color: $color-text;
  font-size: $font-size-xs;
  line-height: 1.5;
  pointer-events: none;

  p {
    margin: 0;
  }

  &__title,
  &__subtitle {
    @include ui-label(0.64rem);
    letter-spacing: 0.2em;
    color: $color-accent;
  }

  &__subtitle {
    margin-top: $spacing-3 !important;
  }

  &__intro,
  &__note {
    margin-top: $spacing-2 !important;
    color: $color-text-muted;
  }

  &__ops {
    display: grid;
    gap: 6px;
    margin: $spacing-3 0 0;
    padding-top: $spacing-2;
    border-top: 1px solid rgba($color-accent, 0.16);
  }

  &__op {
    display: grid;
    grid-template-columns: 3.4rem 1fr;
    align-items: baseline;
    gap: $spacing-2;

    dt {
      text-align: right;
    }

    dd {
      display: flex;
      flex-direction: column;
      gap: 2px;
      margin: 0;
    }
  }

  kbd {
    padding: 0 5px;
    border: 1px solid rgba($color-accent, 0.45);
    background: rgba($color-accent, 0.08);
    color: $color-accent;
    font-family: $font-family-ui;
    font-size: 0.72rem;
    font-weight: $font-weight-bold;
  }

  code {
    color: $color-text-muted;
    font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
    font-size: 0.7rem;
  }

  &__op code {
    align-self: flex-start;
  }

  &__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: $spacing-2 !important;

    code {
      padding: 1px 6px;
      border: 1px solid rgba($color-accent, 0.22);
      color: $color-text;
    }
  }
}
</style>
