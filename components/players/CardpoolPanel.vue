<template>
  <!-- Hover previews cover the cards and the deck building list beside them. -->
  <section
    class="cardpool cardpool--with-decks"
    :style="sectionStyle"
    aria-labelledby="cardpool-title"
    @mouseover="onPreviewOver"
    @mousemove="onPreviewMove"
    @focusin="onPreviewFocus"
    @mouseleave="hidePreview"
    @dragstart="hidePreview"
  >
    <!-- Deck building: a card dragged out of the deck list and dropped here leaves the deck. -->
    <div
      class="cardpool__main"
      :class="{ 'cardpool__main--drop': poolDropActive }"
      @dragover="onPoolDragOver"
      @dragleave="onPoolDragLeave"
      @drop="onPoolDrop"
    >
      <header class="cardpool__header">
        <div>
          <p class="cardpool__eyebrow">
            <template v-if="wantlistOpen">{{ isOwner ? 'Cards you want' : `${shownPlayerName}'s wantlist · cards you own` }}</template>
            <template v-else-if="building">Deck building · {{ shownPlayerName }}</template>
            <template v-else-if="selectedDeck">Deck · {{ shownPlayerName }}<template v-if="selectedDeck.name"> · {{ deckCommanderName(selectedDeck) }}</template></template>
            <template v-else>{{ shownPlayerName }}'s collection</template>
          </p>
          <h2 id="cardpool-title" class="cardpool__title">
            <template v-if="wantlistOpen">Wantlist</template>
            <template v-else-if="building?.step === 'commander'">New deck</template>
            <template v-else>{{ selectedDeck ? deckDisplayName(selectedDeck) : 'Cardpool' }}</template>
          </h2>
        </div>
        <dl class="cardpool__summary">
          <div v-for="item in summaryItems" :key="item.label" class="cardpool__summary-item">
            <dt>{{ item.label }}</dt>
            <dd :class="{ 'is-accent': 'accent' in item }">{{ item.value }}</dd>
          </div>
        </dl>
      </header>

      <!-- Phones: Import sits above the filters, full width, instead of inside them. -->
      <button
        v-if="isOwner"
        type="button"
        class="cardpool-import-wide"
        :title="importTitle"
        @click="openImportChooser"
      >
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3 V13 M5.5 8.5 L10 13 L14.5 8.5 M3.5 16.5 H16.5" fill="none" stroke="currentColor" stroke-width="1.8" /></svg>
        {{ buildingDeck ? 'Import cards into deck' : 'Import cards' }}
      </button>

      <!-- Filters, view switch and the mode bars stay pinned under the top menu. -->
      <div ref="toolbarEl" class="cardpool__toolbar" :class="{ 'cardpool__toolbar--stuck': toolbarStuck }">
      <PlayersCardpoolFilters
        v-model:query="query"
        v-model:colors="activeColors"
        v-model:mana-values="activeManaValues"
        v-model:rarity="rarity"
        v-model:sort-key="sortKey"
        v-model:card-type="cardType"
        :wanted-by-others="showWantedFilter ? wantedByOthersOn : null"
        :wanted-count="wantedByOthersCount"
        @update:wanted-by-others="wantedByOthersOn = $event"
        :show-sort="wantlistOpen || !selectedDeck || Boolean(building)"
        :disabled="wantlistOpen ? !wantlistCounts.total : isEmpty"
        :compact="toolbarStuck"
        :match-count="wantlistOpen ? wantlistCounts.match : filterMatchCount"
        :total-count="wantlistOpen ? wantlistCounts.total : filterTotalCount"
        :slots="slotSummary"
        :search-placeholder="wantlistOpen ? 'Search the wantlist…' : selectedDeck && !building ? 'Search this deck…' : undefined"
      >
        <template #actions>
          <!-- Card size: smaller or bigger tiles, always filling whole rows. Double-click resets it. -->
          <label
            v-if="viewMode === 'cards'"
            class="cardpool-card-size"
            title="Card size (double-click to reset)"
            @dblclick="cardScale = 1"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true" class="cardpool-card-size__icon cardpool-card-size__icon--small">
              <rect x="6.5" y="5" width="7" height="10" rx="1" fill="none" stroke="currentColor" stroke-width="1.5" />
            </svg>
            <input
              v-model.number="cardScale"
              type="range"
              class="cardpool-card-size__range"
              aria-label="Card size"
              :min="CARD_SCALE_MIN"
              :max="CARD_SCALE_MAX"
              step="0.05"
              :disabled="isEmpty"
              @change="balanceCardScale"
            />
            <svg viewBox="0 0 20 20" aria-hidden="true" class="cardpool-card-size__icon">
              <rect x="4" y="1.5" width="12" height="17" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5" />
            </svg>
          </label>
          <div class="cardpool-view-toggle" role="group" aria-label="Show cards as">
            <button
              type="button"
              class="cardpool-view-toggle__button"
              :class="{ 'cardpool-view-toggle__button--active': viewMode === 'cards' }"
              :aria-pressed="viewMode === 'cards'"
              title="Card images"
              @click="viewMode = 'cards'"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2.5" y="3" width="6" height="8" /><rect x="11.5" y="3" width="6" height="8" /><rect x="2.5" y="13" width="6" height="4" /><rect x="11.5" y="13" width="6" height="4" /></g></svg>
              Cards
            </button>
            <button
              type="button"
              class="cardpool-view-toggle__button"
              :class="{ 'cardpool-view-toggle__button--active': viewMode === 'list' }"
              :aria-pressed="viewMode === 'list'"
              title="Text list"
              @click="viewMode = 'list'"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5 H17 M3 10 H17 M3 15 H17" fill="none" stroke="currentColor" stroke-width="1.5" /></svg>
              List
            </button>
          </div>
          <button
            v-if="isOwner"
            type="button"
            class="cardpool-action cardpool-action--primary cardpool-action--import"
            :title="importTitle"
            @click="openImportChooser"
          >
            Import
          </button>
          <button
            v-if="isOwner && !isEmpty"
            type="button"
            class="cardpool-action"
            :title="exportDeck ? `Download ${deckDisplayName(exportDeck)} as a comma separated list` : 'Download your whole cardpool as a comma separated list'"
            @click="exportCurrent"
          >
            Export CSV
          </button>
        </template>
      </PlayersCardpoolFilters>

      <div v-if="showTradeBar && tradeWithPlayer" class="cardpool-trade-bar" role="status">
        <span class="cardpool-trade-bar__sigil" aria-hidden="true">⇄</span>
        <div class="cardpool-trade-bar__text">
          <p class="cardpool-trade-bar__title">
            Trade in progress with <strong>{{ shownPlayerName }}</strong>
            <span class="cardpool-trade-bar__count">{{ requestedKeys.size }} picked</span>
          </p>
          <p class="cardpool-trade-bar__hint">Click cards to select them and request them together, or right-click a card and choose “Request for trade”.</p>
        </div>
        <button type="button" class="cardpool-trade-bar__button" @click="backToTrade">Back to trade →</button>
        <button type="button" class="cardpool-trade-bar__close" aria-label="Hide" @click="pickingFor = null">×</button>
      </div>

      <!-- Someone else's cardpool: cards picked with a click, requested together. -->
      <div v-if="!isOwner && tradeSelection.size > 0" class="cardpool-select-bar" role="status">
        <span class="cardpool-select-bar__count">{{ tradeSelection.size }}</span>
        <div class="cardpool-select-bar__text">
          <strong>{{ tradeSelection.size === 1 ? 'card' : 'cards' }} selected</strong>
          <span>Click more cards to add them, or click a selected card to drop it.</span>
        </div>
        <button type="button" class="cardpool-select-bar__clear" :disabled="requestingSelection" @click="clearTradeSelection">Clear</button>
        <button type="button" class="cardpool-select-bar__button" :disabled="requestingSelection" @click="requestSelectedCards">
          {{ requestingSelection ? 'Requesting…' : `Request ${tradeSelection.size === 1 ? 'it' : `all ${tradeSelection.size}`} for trade` }}
        </button>
      </div>

      <!-- Deck building, step 1: the commander (and a partner, if it has one). -->
      <div v-if="!isEmpty && building?.step === 'commander'" class="cardpool-build-bar" role="status">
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
      </div>

      <p v-if="cardDataProgress" class="cardpool__loading" aria-live="polite">
        Loading card data… {{ cardDataProgress.loaded }} / {{ cardDataProgress.total }}
      </p>

      <!-- "FDN%" in the search: how much of the set the cardpool holds. -->
      <p
        v-if="setChecklistNote && !wantlistOpen && !isEmpty && !building && !selectedDeck"
        class="cardpool__filter-note"
        role="status"
      >
        {{ setChecklistNote }}
      </p>

      <PlayersCardpoolWantlist
        v-if="wantlistOpen"
        :player-name="playerName"
        :data="wantlistData"
        :loading="wantlistLoading"
        :query="query"
        :colors="activeColors"
        :mana-values="activeManaValues"
        :rarity="rarity"
        :card-type="cardType"
        :sort-key="sortKey"
        :view-mode="viewMode"
        @counts="(match, total) => (wantlistCounts = { match, total })"
      />

      <div v-else-if="isEmpty" class="cardpool__empty">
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
          <template v-else>{{ shownPlayerName }} has no free cards in the cardpool right now.</template>
        </p>
      </div>

      <template v-else-if="building?.step === 'commander'">
        <p v-if="commanderChoices.length === 0" class="cardpool__no-match">
          <template v-if="cardDataProgress">Loading card data…</template>
          <template v-else-if="allCommanderEntries.length === 0">There are no legendary creatures in your cardpool yet.</template>
          <template v-else>No commanders match these filters.</template>
        </p>
        <PlayersCardpoolGrid
          v-else-if="viewMode === 'cards'"
          :cards="commanderChoices"
          :decorate="decorateCommanderChoice"
          class="cardpool__grid cardpool__grid--pickable"
          @click="onCommanderGridClick"
        />
        <div v-else class="cardpool__list cardpool__list--pickable" @click="onCommanderGridClick">
          <PlayersCardpoolListView :groups="listGroups" />
        </div>
      </template>

      <template v-else-if="building && buildingDeck">
        <p v-if="buildPoolCards.length === 0" class="cardpool__no-match">
          No cards in your cardpool match these filters and the commander's colours.
        </p>
        <PlayersCardpoolGrid
          v-else-if="viewMode === 'cards'"
          :cards="buildPoolCards"
          :decorate="decorateBuildCard"
          drag-cards
          class="cardpool__grid cardpool__grid--pickable"
          @click="onBuildGridClick"
          @contextmenu="onCardContextMenu"
          @dragstart="onPoolDragStart"
        />
        <div
          v-else
          class="cardpool__list cardpool__list--pickable"
          @click="onBuildGridClick"
          @contextmenu="onCardContextMenu"
          @dragstart="onPoolDragStart"
        >
          <PlayersCardpoolListView :groups="listGroups" drag-rows />
        </div>
      </template>

      <template v-else-if="selectedDeck">
        <p v-if="hiddenDeckCards" class="cardpool__filter-note" role="status">
          {{ hiddenDeckCards }} card{{ hiddenDeckCards === 1 ? '' : 's' }} of this deck {{ hiddenDeckCards === 1 ? 'is' : 'are' }} hidden by the filters.
          <button type="button" class="cardpool__filter-clear" @click="clearFilters">Show all</button>
        </p>
        <PlayersCardpoolDeckView
          :deck="selectedDeck"
          :entries="shownEntriesByKey"
          :visible-keys="visibleKeys"
          :decorate="decorateDeckCard"
          :deck-color="deckColors.get(selectedDeck.commanderNameKey) ?? DECK_COLOR_PALETTE[0]!"
          :validation="selectedValidation!"
          :save-state="saveState[selectedDeck.commanderNameKey]"
          :view="viewMode"
          :card-actions="deckCardMenuItems"
          @update="changeDeck"
          @card-action="onDeckCardAction"
          @export="exportDeckCsv(selectedDeck)"
          @menu="onDeckMenu"
          @edit="startEditing(selectedDeck.commanderNameKey)"
          @rename="openDeckRename(selectedDeck.commanderNameKey)"
          :retiring="deckRetiring === selectedDeck.commanderNameKey"
          @retire="setDeckRetired(selectedDeck.commanderNameKey, $event)"
        />
      </template>

      <p v-else-if="poolCards.length === 0" class="cardpool__no-match">
        No cards match these filters.
      </p>

      <!-- Right click a card for its actions (not in deck building, where the deck view has its own). -->
      <PlayersCardpoolGrid
        v-else-if="viewMode === 'cards'"
        :cards="poolCards"
        :decorate="decorateCard"
        class="cardpool__grid"
        :class="{ 'cardpool__grid--pickable': !isOwner }"
        @click="onTradePickClick"
        @contextmenu="onCardContextMenu"
      />
      <div
        v-else
        class="cardpool__list"
        :class="{ 'cardpool__list--pickable': !isOwner }"
        @click="onTradePickClick"
        @contextmenu="onCardContextMenu"
      >
        <PlayersCardpoolListView :groups="listGroups" />
      </div>

    </div>

    <!-- Narrow screens: the deck list is a drawer off the right edge, opened by a tab. -->
    <div
      class="cardpool__aside-backdrop"
      :class="{ 'cardpool__aside-backdrop--open': asideOpen }"
      aria-hidden="true"
      @click="asideOpen = false"
    />
    <button
      type="button"
      class="cardpool-aside-toggle"
      :class="{ 'cardpool-aside-toggle--open': asideOpen }"
      aria-controls="cardpool-aside"
      :aria-expanded="asideOpen"
      :aria-label="asideOpen ? 'Close the deck list' : 'Open the deck list'"
      @click="asideOpen = !asideOpen"
    >
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 4.5 L7 10 L12.5 15.5" fill="none" stroke="currentColor" stroke-width="2" /></svg>
      <span class="cardpool-aside-toggle__label">{{ building ? 'Deck' : isOwner ? 'Decks' : 'Wantlist' }}</span>
    </button>
    <div
      id="cardpool-aside"
      class="cardpool__aside"
      :class="{ 'cardpool__aside--open': asideOpen }"
      :inert="(asideDrawer && !asideOpen) || undefined"
    >
      <PlayersCardpoolDeckBuilder
        v-if="building"
        :deck="buildingDeck"
        :pending-commanders="commanderPicks"
        :entries="shownEntriesByKey"
        :validation="buildingDeck ? deckValidations.get(buildingDeck.commanderNameKey) ?? null : null"
        :deck-color="buildingDeck ? deckColors.get(buildingDeck.commanderNameKey) ?? DECK_COLOR_PALETTE[0]! : DECK_COLOR_PALETTE[0]!"
        :identity="buildIdentity"
        :search-pool="buildSearchPool"
        :slot-marks="slotUse?.marks"
        :blocked="isBuildBlocked"
        :save-state="buildingDeck ? saveState[buildingDeck.commanderNameKey] : undefined"
        :deleting="Boolean(buildingDeck) && deletingKey === buildingDeck?.commanderNameKey"
        @add="addToBuildingDeck($event, '')"
        @remove="removeFromBuildingDeck"
        @quantity="setBuildingQuantity"
        @end="endBuilding"
        @rename="buildingDeck && openDeckRename(buildingDeck.commanderNameKey)"
        @delete="buildingDeck && deleteDeck(buildingDeck.commanderNameKey)"
        @contextmenu="onCardContextMenu"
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
        :owner="isOwner"
        :wantlist-active="wantlistOpen"
        :wantlist-count="wantlistData ? wantlistData.cards.length : null"
        @select="selectDeck"
        @wantlist="openWantlist"
        @new-deck="openNewDeckChooser"
        @menu="openDeckListMenu"
      />
    </div>

    <PlayersCardpoolContextMenu
      :open="deckListMenu.key !== null"
      :title="deckListMenuDeck ? deckDisplayName(deckListMenuDeck) : ''"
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

    <PlayersCardpoolPrintingPicker
      skin
      :card-name="skinPicker.key ? entriesByKey.get(skinPicker.key)?.name ?? null : null"
      :current-id="skinPicker.key ? deckSkins.get(skinPicker.key) ?? scryfallCards.get(skinPicker.key)?.id : undefined"
      :has-skin="Boolean(skinPicker.key && deckSkins.has(skinPicker.key))"
      @select="chooseSkin"
      @clear="setSkin(skinPicker.key, undefined)"
      @close="skinPicker.key = null"
    />

    <Teleport to="body">
      <p v-if="toast" class="cardpool-toast" role="status">{{ toast }}</p>
      <!-- previewEntry last: read on its own it would re-render the panel on every hover. -->
      <img
        v-if="(previewInstant || altHeld && viewMode === 'cards') && previewEntry?.imageUrl"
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
          <div class="commander-dialog__panel" :class="{ 'commander-dialog__panel--existing': existingDecksForPicks.length }">
            <p class="commander-dialog__eyebrow">New deck</p>
            <h2 id="commander-dialog-title" class="commander-dialog__title">
              {{ existingDecksForPicks.length ? 'You already have a deck for this' : `Your commander${commanderPicks.length > 1 ? 's' : ''}` }}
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

            <!-- Decks these commanders already lead: edit one of them, or start another. -->
            <div v-if="existingDecksForPicks.length" class="commander-dialog__existing">
              <p class="commander-dialog__note">
                Edit {{ existingDecksForPicks.length === 1 ? 'your existing deck' : 'one of your existing decks' }}, or create a new one for the same commander{{ commanderPicks.length > 1 ? 's' : '' }}.
              </p>
              <ul class="commander-dialog__decks">
                <li v-for="deck in existingDecksForPicks" :key="deck.commanderNameKey">
                  <button
                    type="button"
                    class="commander-dialog__deck"
                    :style="{ '--deck-color': deckColors.get(deck.commanderNameKey) }"
                    @click="editExistingDeck(deck.commanderNameKey)"
                  >
                    <span class="commander-dialog__deck-name">{{ deckDisplayName(deck) }}</span>
                    <span class="commander-dialog__deck-meta">{{ deckValidations.get(deck.commanderNameKey)?.mainCount ?? 0 }} / {{ deckValidations.get(deck.commanderNameKey)?.mainSize ?? COMMANDER_DECK_SIZE }} cards</span>
                    <span class="commander-dialog__deck-action">Edit →</span>
                  </button>
                </li>
              </ul>
              <label class="commander-dialog__name-field">
                <span>Name for the new deck</span>
                <input
                  v-model="newDeckName"
                  type="text"
                  class="cardpool-modal__input"
                  :maxlength="MAX_DECK_NAME_LENGTH"
                  :placeholder="`e.g. ${commanderPicks[0]?.name ?? ''} Tokens`"
                  autocomplete="off"
                  @keydown.enter.prevent="createDeckFromPicks"
                />
              </label>
            </div>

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
                @click="createDeckFromPicks"
              >
                {{ existingDecksForPicks.length ? 'Create new deck' : `Confirm commander${commanderPicks.length > 1 ? 's' : ''}` }}
              </button>
            </div>
          </div>
        </div>
      </Transition>

      <!-- Import, step 1: scan with the camera, or paste a link or list. Two card-shaped choices. -->
      <Transition name="commander-dialog">
        <div
          v-if="importChooserOpen"
          class="commander-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-choice-title"
          @click.self="importChooserOpen = false"
          @keydown.esc="importChooserOpen = false"
        >
          <div class="commander-dialog__panel">
            <p class="commander-dialog__eyebrow">{{ buildingDeck ? `Deck · ${deckDisplayName(buildingDeck)}` : 'Cardpool' }}</p>
            <h2 id="import-choice-title" class="commander-dialog__title">How do you want to add cards?</h2>

            <div class="commander-dialog__cards import-choice__cards">
              <button
                ref="importChoiceCamera"
                type="button"
                class="import-choice"
                :class="{ 'import-choice--blocked': cameraAccess === 'denied' || cameraAccess === 'unsupported' }"
                :disabled="cameraRequesting"
                @click="chooseCameraImport"
              >
                <svg class="import-choice__icon" viewBox="0 0 64 64" aria-hidden="true">
                  <path d="M9 21h10l4.5-7h17l4.5 7h10v29H9z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" />
                  <circle cx="32" cy="35" r="9.5" fill="none" stroke="currentColor" stroke-width="2.4" />
                  <circle cx="32" cy="35" r="4" fill="currentColor" opacity="0.35" />
                  <path d="M49 27h3" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
                </svg>
                <span class="import-choice__title">{{ cameraRequesting ? 'Asking for camera…' : 'Scan with camera' }}</span>
                <span class="import-choice__text">Hold your cards up to the camera, one after another.</span>
              </button>

              <button type="button" class="import-choice" @click="chooseTextImport">
                <svg class="import-choice__icon" viewBox="0 0 64 64" aria-hidden="true">
                  <path d="M16 7h23l11 11v39H16z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" />
                  <path d="M39 7v11h11" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" />
                  <text x="33" y="44" text-anchor="middle" fill="currentColor" font-size="12" font-weight="700" font-family="Jost, sans-serif" letter-spacing="1">CSV</text>
                  <path d="M22 50h22" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity="0.5" />
                </svg>
                <span class="import-choice__title">{{ buildingDeck ? 'Import a deck' : 'Paste a list or link' }}</span>
                <span class="import-choice__text">
                  {{ buildingDeck ? 'An Archidekt or Moxfield deck link, or a list: its cards from your cardpool go into the deck.' : 'An Archidekt or Moxfield deck link, or a card list.' }}
                </span>
              </button>
            </div>

            <p v-if="cameraAccess === 'denied' || cameraAccess === 'unsupported'" class="commander-dialog__note" role="alert">
              {{ cameraAccess === 'denied' ? 'The camera is blocked.' : 'The camera cannot be used here.' }} {{ cameraHint }}.
            </p>

            <div class="commander-dialog__actions">
              <button type="button" class="commander-dialog__button" @click="importChooserOpen = false">Cancel</button>
            </div>
          </div>
        </div>
      </Transition>

      <!-- New deck: pick its commander from the cardpool, or import a deck from Archidekt or Moxfield. -->
      <Transition name="commander-dialog">
        <div
          v-if="newDeckChooserOpen"
          class="commander-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-deck-choice-title"
          @click.self="newDeckChooserOpen = false"
          @keydown.esc="newDeckChooserOpen = false"
        >
          <div class="commander-dialog__panel">
            <p class="commander-dialog__eyebrow">New deck</p>
            <h2 id="new-deck-choice-title" class="commander-dialog__title">How do you want to start?</h2>

            <div class="commander-dialog__cards import-choice__cards">
              <button ref="newDeckChoicePick" type="button" class="import-choice" @click="chooseCommanderPick">
                <svg class="import-choice__icon" viewBox="0 0 64 64" aria-hidden="true">
                  <path d="M14 46l4-22 9 9 5-15 5 15 9-9 4 22z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" />
                  <path d="M14 52h36" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
                </svg>
                <span class="import-choice__title">Choose a commander</span>
                <span class="import-choice__text">Pick a legendary creature from your cardpool and build around it.</span>
              </button>

              <button type="button" class="import-choice" @click="chooseDeckImport">
                <svg class="import-choice__icon" viewBox="0 0 64 64" aria-hidden="true">
                  <path d="M32 8v30M20 27l12 12 12-12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
                  <path d="M12 42v12h40V42" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" />
                </svg>
                <span class="import-choice__title">Import a deck</span>
                <span class="import-choice__text">From Archidekt or Moxfield. Its commander has to be in your cardpool.</span>
              </button>
            </div>

            <div class="commander-dialog__actions">
              <button type="button" class="commander-dialog__button" @click="newDeckChooserOpen = false">Cancel</button>
            </div>
          </div>
        </div>
      </Transition>

      <!-- Deck import: check the list against the cardpool, then decide about the missing cards. -->
      <div v-if="deckImport.open" class="cardpool-modal" role="dialog" aria-modal="true" aria-labelledby="deck-import-title" @mousedown.self="closeDeckImport">
        <form v-if="deckImport.step === 'source'" class="cardpool-modal__panel" @submit.prevent="checkDeckImport">
          <p class="cardpool-modal__eyebrow">{{ deckImport.commanderName ? `Deck · ${deckImport.label}` : 'New deck' }}</p>
          <h2 id="deck-import-title" class="cardpool-modal__title">{{ deckImport.commanderName ? 'Import into this deck' : 'Import a deck' }}</h2>
          <p class="cardpool-modal__text">
            Paste an <strong>Archidekt</strong> or <strong>Moxfield</strong> deck link (or a deck list with a Commander section).
            <template v-if="!deckImport.commanderName">The deck's commander has to be in your cardpool.</template>
            Cards from your cardpool go into the deck; none are added to your cardpool again.
            Cards your cardpool lacks are listed next, for you to decide about.
          </p>
          <textarea
            ref="deckImportInput"
            v-model="deckImport.source"
            class="cardpool-modal__input cardpool-modal__input--area"
            rows="6"
            placeholder="https://archidekt.com/decks/…  ·  https://moxfield.com/decks/…"
            :disabled="deckImport.busy"
          />
          <p v-if="deckImport.error" class="cardpool-modal__error" role="alert">{{ deckImport.error }}</p>
          <div class="cardpool-modal__actions">
            <button type="button" class="commander-dialog__button" :disabled="deckImport.busy" @click="closeDeckImport">Cancel</button>
            <button type="submit" class="commander-dialog__button commander-dialog__button--primary" :disabled="deckImport.busy || !deckImport.source.trim()">
              {{ deckImport.busy ? 'Checking…' : 'Import deck' }}
            </button>
          </div>
        </form>

        <form v-else-if="deckImport.check" class="cardpool-modal__panel" @submit.prevent="commitDeckImport">
          <p class="cardpool-modal__eyebrow">{{ deckImport.commanderName ? `Deck · ${deckImport.label}` : deckImport.check.name || deckImport.check.commanders.join(' & ') }}</p>
          <h2 id="deck-import-title" class="cardpool-modal__title">
            {{ deckImport.check.missing.length }} card{{ deckImport.check.missing.length === 1 ? ' is' : 's are' }} not in your cardpool
          </h2>
          <p class="cardpool-modal__text">
            {{ deckImport.check.owned }} card{{ deckImport.check.owned === 1 ? '' : 's' }} of the deck {{ deckImport.check.owned === 1 ? 'is' : 'are' }} in your cardpool and go into the deck.
            Ticked cards below are added to your cardpool as <strong>irregular</strong>: they stay in the deck but wait for an admin's confirmation,
            and the deck is not legal until then. Unticked cards are left out of the deck.
          </p>
          <div class="deck-import__bulk">
            <button type="button" class="deck-import__link" @click="setAllDeckImportCards(true)">Tick all</button>
            <button type="button" class="deck-import__link" @click="setAllDeckImportCards(false)">Untick all</button>
            <span>{{ deckImport.accept.size }} of {{ deckImport.check.missing.length }} added as irregular</span>
          </div>
          <ul class="deck-import__list">
            <li v-for="card in deckImport.check.missing" :key="card.name">
              <label class="deck-import__row" :class="{ 'deck-import__row--off': !deckImport.accept.has(card.name) }">
                <input type="checkbox" :checked="deckImport.accept.has(card.name)" @change="toggleDeckImportCard(card.name)" />
                <span class="deck-import__name">{{ card.quantity > 1 ? `${card.quantity}× ` : '' }}{{ card.name }}</span>
                <span class="deck-import__state">{{ deckImport.accept.has(card.name) ? 'Add as irregular' : 'Leave out' }}</span>
              </label>
            </li>
          </ul>
          <p v-if="deckImport.error" class="cardpool-modal__error" role="alert">{{ deckImport.error }}</p>
          <div class="cardpool-modal__actions">
            <button type="button" class="commander-dialog__button" :disabled="deckImport.busy" @click="deckImport.step = 'source'">Back</button>
            <button type="submit" class="commander-dialog__button commander-dialog__button--primary" :disabled="deckImport.busy">
              {{ deckImport.busy ? 'Importing…' : deckImport.commanderName ? 'Import into deck' : 'Create deck' }}
            </button>
          </div>
        </form>
      </div>

      <!-- Import: a deck link or a pasted list, into the cardpool. -->
      <div v-if="importDialog.open" class="cardpool-modal" role="dialog" aria-modal="true" aria-labelledby="cardpool-import-title" @mousedown.self="closeImport">
        <form class="cardpool-modal__panel" @submit.prevent="runImport">
          <p class="cardpool-modal__eyebrow">Cardpool</p>
          <h2 id="cardpool-import-title" class="cardpool-modal__title">Import cards</h2>
          <p class="cardpool-modal__text">
            Paste an <strong>Archidekt</strong> or <strong>Moxfield</strong> deck link, or a card list
            (“1 Sol Ring (CMR) 472”, one card per line, or comma separated rows with a Name column).
            Every card the list names is added to your cardpool; next you say where the cards came from.
            Maybeboard and sideboard cards are not added.
          </p>
          <textarea
            ref="importInput"
            v-model="importDialog.source"
            class="cardpool-modal__input cardpool-modal__input--area"
            rows="9"
            placeholder="https://archidekt.com/decks/…  ·  https://moxfield.com/decks/…  ·  1 Sol Ring"
            :disabled="importDialog.busy"
          />
          <p v-if="importDialog.error" class="cardpool-modal__error" role="alert">{{ importDialog.error }}</p>
          <div class="cardpool-modal__actions">
            <button type="button" class="commander-dialog__button" :disabled="importDialog.busy" @click="closeImport">Cancel</button>
            <button type="submit" class="commander-dialog__button commander-dialog__button--primary" :disabled="importDialog.busy || !importDialog.source.trim()">
              {{ importDialog.busy ? 'Importing…' : 'Import into cardpool' }}
            </button>
          </div>
        </form>
      </div>

      <!-- Renaming a deck: its own name, to tell decks with the same commander apart. -->
      <div v-if="deckRename.key" class="cardpool-modal" role="dialog" aria-modal="true" aria-labelledby="cardpool-deck-rename-title" @mousedown.self="deckRename.key = null">
        <form class="cardpool-modal__panel cardpool-modal__panel--narrow" @submit.prevent="runDeckRename">
          <p class="cardpool-modal__eyebrow">Rename deck</p>
          <h2 id="cardpool-deck-rename-title" class="cardpool-modal__title">{{ deckRenameDeck ? deckDisplayName(deckRenameDeck) : '' }}</h2>
          <p class="cardpool-modal__text">
            Give the deck a name of its own, to tell it apart from other decks with the same commander.
            Leave it empty to call it after its commander again.
          </p>
          <input
            ref="deckRenameInput"
            v-model="deckRename.value"
            type="text"
            class="cardpool-modal__input"
            :maxlength="MAX_DECK_NAME_LENGTH"
            :placeholder="deckRenameDeck?.commanderName ?? ''"
            autocomplete="off"
            aria-label="Deck name"
            @keydown.esc="deckRename.key = null"
          />
          <div class="cardpool-modal__actions">
            <button type="button" class="commander-dialog__button" @click="deckRename.key = null">Cancel</button>
            <button type="submit" class="commander-dialog__button commander-dialog__button--primary">Save name</button>
          </div>
        </form>
      </div>

      <!-- Fixing a card name Scryfall does not know (a typo). -->
      <div v-if="renameDialog.key" class="cardpool-modal" role="dialog" aria-modal="true" aria-labelledby="cardpool-rename-title" @mousedown.self="closeRename">
        <form class="cardpool-modal__panel cardpool-modal__panel--narrow" @submit.prevent="runRename">
          <p class="cardpool-modal__eyebrow">Fix card name</p>
          <h2 id="cardpool-rename-title" class="cardpool-modal__title">{{ renameDialog.from }}</h2>
          <p class="cardpool-modal__text">
            Type the card's correct name. Every copy, your decks and the looster it came from take the new name,
            and its card data is fetched again.
          </p>
          <input
            ref="renameInput"
            v-model="renameDialog.to"
            type="text"
            maxlength="200"
            class="cardpool-modal__input"
            list="cardpool-rename-suggestions"
            autocomplete="off"
            aria-label="Correct card name"
            :disabled="renameDialog.busy"
          />
          <datalist id="cardpool-rename-suggestions">
            <option v-for="name in renameDialog.suggestions" :key="name" :value="name" />
          </datalist>
          <ul v-if="renameDialog.suggestions.length" class="cardpool-modal__suggestions">
            <li v-for="name in renameDialog.suggestions" :key="name">
              <button type="button" class="cardpool-modal__suggestion" @click="renameDialog.to = name">{{ name }}</button>
            </li>
          </ul>
          <p v-if="renameDialog.error" class="cardpool-modal__error" role="alert">{{ renameDialog.error }}</p>
          <div class="cardpool-modal__actions">
            <button type="button" class="commander-dialog__button" :disabled="renameDialog.busy" @click="closeRename">Cancel</button>
            <button type="submit" class="commander-dialog__button commander-dialog__button--primary" :disabled="renameDialog.busy || !renameDialog.to.trim()">
              {{ renameDialog.busy ? 'Looking it up…' : 'Rename card' }}
            </button>
          </div>
        </form>
      </div>

      <!-- Removing copies of a card by hand: admins are informed. -->
      <div v-if="removeDialog.key" class="cardpool-modal" role="dialog" aria-modal="true" aria-labelledby="cardpool-remove-title" @mousedown.self="closeRemove">
        <form class="cardpool-modal__panel cardpool-modal__panel--narrow" @submit.prevent="runRemove">
          <p class="cardpool-modal__eyebrow">Remove from cardpool</p>
          <h2 id="cardpool-remove-title" class="cardpool-modal__title">{{ removeDialog.name }}</h2>
          <p class="cardpool-modal__warning" role="note">
            <strong>An admin will be informed.</strong>
            Removals are logged, and the league's admins are notified that you took this card out of your cardpool.
          </p>
          <label v-if="removeDialog.owned > 1" class="cardpool-modal__field">
            <span>Copies to remove (you have {{ removeDialog.owned }})</span>
            <input
              v-model.number="removeDialog.quantity"
              type="number"
              min="1"
              :max="removeDialog.owned"
              step="1"
              class="cardpool-modal__input cardpool-modal__input--number"
              :disabled="removeDialog.busy"
            />
          </label>
          <p v-if="removeEntry?.irregular" class="cardpool-modal__text">
            Irregular copies are removed first.
          </p>
          <p v-if="removeLeavesDecks.length" class="cardpool-modal__text">
            This is your last copy: it also leaves {{ removeLeavesDecks.length === 1 ? 'the deck' : 'the decks' }}
            <strong>{{ removeLeavesDecks.join(', ') }}</strong>.
          </p>
          <p v-if="removeDialog.error" class="cardpool-modal__error" role="alert">{{ removeDialog.error }}</p>
          <div class="cardpool-modal__actions">
            <button type="button" class="commander-dialog__button" :disabled="removeDialog.busy" @click="closeRemove">Cancel</button>
            <button type="submit" class="commander-dialog__button commander-dialog__button--primary" :disabled="removeDialog.busy">
              {{ removeDialog.busy ? 'Removing…' : 'Remove and inform admins' }}
            </button>
          </div>
        </form>
      </div>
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
import { formatApproxCents } from '~/utils/cardValue'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import type { WantedByOthers, WantlistResponse } from '~/utils/wantlist'
import type { ExternalDeckCheck, ExternalDeckResult } from '~/utils/cardSourceOptions'
import {
  addToCombo,
  availableCopies,
  buildCardDeckUsage,
  canPairCommanders,
  cardNameKey,
  COMMANDER_DECK_SIZE,
  COMMANDER_NAME_JOINER,
  createDeckCardCounter,
  deckRuleData,
  toCardpoolColors,
  DECK_COLOR_PALETTE,
  deckCardQuantity,
  deckCommanderName,
  comboPartnersPlayed,
  deckDisplayName,
  deckSkinImageUrl,
  deckSlotUse,
  MAX_DECK_NAME_LENGTH,
  DEFAULT_CARDPOOL_SORT,
  DEFAULT_DECK_GROUPS,
  fileSlug,
  filterCardpool,
  groupEntriesByType,
  isBasicLand,
  isUntradableCard,
  isIrregularCard,
  MAYBEBOARD_GROUP,
  DRAG_DECK_CARD,
  DRAG_POOL_CARD,
  normalizeDeckCombos,
  openDeckCombo,
  parseSetChecklistQuery,
  removeFromCombo,
  resolveDeckColors,
  splitCommanderNames,
  validateDeck,
  sortCardpool,
  summarizeCardpool,
  toCsv,
  resolveDeckCardGroup,
  type CardpoolColor,
  type CardpoolColorFilter,
  type CardpoolDeck,
  type CardpoolEntry,
  type CardpoolRarity,
  type CardpoolResponse,
  type CardpoolSortKey,
  type CardpoolTypeFilter,
  type CardMenuItem,
  type CardPrinting,
  type CardTileDecor,
  withBannedMark,
  withComboMark,
  withDeckCards,
  withGameChangerMark,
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
  /** Called after every saved deck. Not an event: the last save ends when the panel is gone and cannot emit anymore. */
  deckSaved?: () => void
}>(), {
  data: null,
  commanderNames: () => [],
  loading: false,
  deckSaved: undefined,
})

// The player is shown by display name; playerName stays the key for API calls.
const { displayName } = usePlayerNames()
const shownPlayerName = computed(() => displayName(props.playerName))

const emit = defineEmits<{
  /** The cardpool changed on the server (import, renamed card): load it again. */
  refresh: []
}>()

const RARITIES: CardpoolRarity[] = ['common', 'uncommon', 'rare', 'mythic', 'special']

const query = ref('')
const rarity = ref<CardpoolRarity | 'all'>('all')
const sortKey = ref<CardpoolSortKey>(DEFAULT_CARDPOOL_SORT)
const activeColors = ref(new Set<CardpoolColorFilter>())
const activeManaValues = ref(new Set<number>())
const cardType = ref<CardpoolTypeFilter | 'all'>('all')

// Card images or the text list: a view preference, kept in this browser.
const VIEW_STORAGE_KEY = 'cardpool:view:v1'
const viewMode = ref<'cards' | 'list'>('cards')
onMounted(() => {
  try {
    if (localStorage.getItem(VIEW_STORAGE_KEY) === 'list') viewMode.value = 'list'
  } catch {
    // Blocked storage only costs the remembered view.
  }
})
watch(viewMode, (mode) => {
  try {
    localStorage.setItem(VIEW_STORAGE_KEY, mode)
  } catch {
    // See above.
  }
})

// Card size in the card view: a factor on the tiles' narrowest width, kept in this browser.
// The grids stretch their tiles to fill every row, so the size moves in steps of whole columns.
const CARD_SCALE_STORAGE_KEY = 'cardpool:card-scale:v1'
const CARD_SCALE_MIN = 0.6
const CARD_SCALE_MAX = 2.4
const cardScale = ref(1)
// PERFECTLY BALANCED (unlock 'thanos'): the slider let go at its exact middle, half way between
// the smallest and the largest size (1.5). Asked once per page load.
let balanceAsked = false
function balanceCardScale() {
  if (isUnlockFound('thanos')) return // somebody has it already
  if (balanceAsked || Math.abs(cardScale.value - (CARD_SCALE_MIN + CARD_SCALE_MAX) / 2) > 1e-6) return
  balanceAsked = true
  void $fetch('/api/unlocks/thanos', { method: 'POST' }).catch(() => { balanceAsked = false })
}
onMounted(() => {
  try {
    const stored = Number(localStorage.getItem(CARD_SCALE_STORAGE_KEY))
    if (stored >= CARD_SCALE_MIN && stored <= CARD_SCALE_MAX) cardScale.value = stored
  } catch {
    // Blocked storage only costs the remembered size.
  }
})
watch(cardScale, (scale) => {
  try {
    localStorage.setItem(CARD_SCALE_STORAGE_KEY, String(scale))
  } catch {
    // See above.
  }
})
// The virtual grid measures its columns again when the size changes (its width stays the same).
provide('cardpool-card-scale', cardScale)

const isOwner = computed(() => Boolean(props.data?.isOwner))

// ── Card data from Scryfall (type line, image, colours …) ────────────────────

const scryfallCards = shallowRef(new Map<string, ScryfallCard | null>())
const cardDataProgress = ref<{ loaded: number, total: number } | null>(null)
/** Printings switched in this visit, until the cardpool is loaded again. */
const printingOverrides = ref(new Map<string, CardPrinting>())
/** Foil copy counts changed in this visit, until the cardpool is loaded again. */
const foilOverrides = ref(new Map<string, number>())
let cardDataRequest = 0

/** Exact printing when its Scryfall id is known, else its set, else the catalog's default. */
function cardIdentifier(name: string, printing?: CardPrinting): ScryfallCardIdentifier {
  if (printing?.id) return { name, id: printing.id }
  if (printing?.set) return { name, setCode: printing.set }
  return { name }
}

watch(() => props.data?.cards, async (cards) => {
  printingOverrides.value = new Map()
  foilOverrides.value = new Map()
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

/** What a cardpool entry reads from a card's catalog data. */
function catalogFields(scryfall: ScryfallCard | null | undefined) {
  const rules = scryfall ? deckRuleData(scryfall) : undefined
  return {
    scryfallUri: scryfall?.scryfall_uri,
    typeLine: scryfall?.type_line,
    manaValue: scryfall?.cmc,
    colors: toCardpoolColors(scryfall?.colors ?? scryfall?.color_identity),
    colorIdentity: rules?.colorIdentity,
    canBeCommander: rules?.canBeCommander,
    manaCost: scryfall?.mana_cost,
    oracleText: scryfall?.oracle_text,
    pairing: rules?.pairing,
    rarity: RARITIES.includes(scryfall?.rarity as CardpoolRarity) ? scryfall?.rarity as CardpoolRarity : undefined,
    setCode: scryfall?.set,
    setName: scryfall?.set_name,
    imageUrl: scryfall ? getCardImageUrl(scryfall) ?? undefined : undefined,
  } satisfies Partial<CardpoolEntry>
}

function toEntry(card: CardpoolResponse['cards'][number]): CardpoolEntry {
  const key = cardNameKey(card.name)
  const scryfall = scryfallCards.value.get(key)
  const foilCopies = foilOverrides.value.get(key) ?? card.foil ?? 0
  return {
    id: key,
    name: card.name,
    quantity: card.quantity,
    foil: foilCopies > 0,
    foilCopies,
    reserved: card.reserved,
    inDeck: card.inDeck,
    unlimited: card.unlimited,
    irregular: card.irregular,
    gameChanger: card.gameChanger,
    banned: card.banned,
    comboPartners: card.comboPartners,
    // Looked up and not found (only known once the card data has loaded).
    missing: scryfallCards.value.has(key) && scryfall === null,
    printing: printingOverrides.value.get(key) ?? card.printing,
    ...catalogFields(scryfall),
  }
}

const allEntries = computed(() => (props.data?.cards ?? []).map(toEntry))
const entriesByKey = computed(() => new Map(allEntries.value.map((entry) => [entry.id, entry])))
const isEmpty = computed(() => allEntries.value.length === 0)

// ── Set checklist: "FDN%" shows the whole set, the cards not owned greyed out ──

interface SetChecklist {
  code: string
  name: string
  /** Every card of the set in collector number order, as entries of quantity 0. */
  cards: CardpoolEntry[]
  /** Position in the set of a card name key (full name and front face) and of each checklist entry id. */
  order: Map<string, number>
}

/** Checklist entries are not cardpool cards: their ids miss every lookup by card key. */
const SET_CHECKLIST_ID_PREFIX = 'set-checklist:'
const isChecklistEntry = (entry: CardpoolEntry) => entry.id.startsWith(SET_CHECKLIST_ID_PREFIX)

const setChecklistQuery = computed(() => parseSetChecklistQuery(query.value))
/** Loaded sets by code, kept for the visit. */
const setChecklists = shallowRef(new Map<string, SetChecklist | 'loading' | 'error'>())
const setChecklistState = computed(() => {
  const code = setChecklistQuery.value?.setCode
  return code ? setChecklists.value.get(code) ?? 'loading' : null
})
const loadedSetChecklist = computed(() => (typeof setChecklistState.value === 'object' ? setChecklistState.value : null))

watch(() => setChecklistQuery.value?.setCode, async (code) => {
  if (!code || !import.meta.client) return
  const known = setChecklists.value.get(code)
  if (known && known !== 'error') return
  const store = (state: SetChecklist | 'loading' | 'error') => {
    setChecklists.value = new Map(setChecklists.value).set(code, state)
  }
  store('loading')
  try {
    // The set's names in collector number order; listing them puts the set's printings in the catalog.
    const list = await $fetch<{ code: string, name: string, names: string[] }>('/api/card-catalog/set-names', { query: { set: code } })
    const identifiers = list.names.map((name) => ({ name, setCode: code }))
    const found = identifiers.length ? await fetchCardsByIdentifiers(identifiers) : new Map<string, ScryfallCard | null>()
    const order = new Map<string, number>()
    const cards = identifiers.map((identifier, index): CardpoolEntry => {
      const { name } = identifier
      const id = SET_CHECKLIST_ID_PREFIX + cardNameKey(name)
      for (const key of [cardNameKey(name), cardNameKey(name.split(' // ')[0] ?? name), id]) {
        if (!order.has(key)) order.set(key, index)
      }
      const scryfall = found.get(cardIdentifierKey(identifier))
      return { id, name, quantity: 0, ...catalogFields(scryfall), setCode: scryfall?.set ?? code }
    })
    store({ code, name: list.name || code.toUpperCase(), cards, order })
  } catch {
    store('error')
  }
}, { immediate: true })

const filteredEntries = computed(() => {
  const checklist = setChecklistQuery.value
  const entries = filterCardpool(allEntries.value, {
    query: checklist ? checklist.query : query.value,
    colors: activeColors.value,
    rarity: rarity.value,
    manaValues: activeManaValues.value,
    cardType: cardType.value,
    tags: cardSearchTags,
  }).filter((entry) => !wantedFilterActive.value || wantedByFor(entry).length > 0)
  if (!checklist) return entries
  // Cards of the set: by name once the set is loaded (any printing counts), and by their own printing's set.
  const order = loadedSetChecklist.value?.order
  return entries.filter((entry) =>
    (entry.setCode ?? entry.printing?.set)?.toLowerCase() === checklist.setCode || Boolean(order?.has(entry.id)))
})
const visibleKeys = computed(() => new Set(filteredEntries.value.map((entry) => entry.id)))

/** Position of a card in the loaded set checklist; cards of the set's printing it does not list come last. */
function setChecklistRank(entry: CardpoolEntry) {
  return loadedSetChecklist.value?.order.get(entry.id) ?? Number.MAX_SAFE_INTEGER
}

const visibleCards = computed(() => {
  if (!loadedSetChecklist.value) return sortCardpool(filteredEntries.value, sortKey.value)
  // A set checklist is in the set's order.
  return [...filteredEntries.value].sort((left, right) =>
    setChecklistRank(left) - setChecklistRank(right) || left.name.localeCompare(right.name))
})

/** Cards of the checklist's set the player has none of (in any printing), as the other filters leave them. */
const setChecklistMissing = computed(() => {
  const set = loadedSetChecklist.value
  const checklist = setChecklistQuery.value
  if (!set || !checklist) return []
  const owned = new Set(allEntries.value.flatMap((entry) => {
    const index = set.order.get(entry.id)
    return index === undefined ? [] : [index]
  }))
  return filterCardpool(set.cards.filter((_, index) => !owned.has(index)), {
    query: checklist.query,
    colors: activeColors.value,
    rarity: rarity.value,
    manaValues: activeManaValues.value,
    cardType: cardType.value,
  })
})
const setChecklistMissingByKey = computed(() => new Map(setChecklistMissing.value.map((entry) => [entry.id, entry])))

/** The total cardpool on screen: with a set checklist, the cards still missing join in, greyed out. */
const poolCards = computed(() => {
  if (!setChecklistMissing.value.length) return visibleCards.value
  return [...visibleCards.value, ...setChecklistMissing.value].sort((left, right) => setChecklistRank(left) - setChecklistRank(right))
})

/** "Foundations (FDN): you have 123 of 517 cards (24 %)", or why the checklist is not there. */
const setChecklistNote = computed(() => {
  const state = setChecklistState.value
  const code = setChecklistQuery.value?.setCode.toUpperCase()
  if (!state || !code) return ''
  if (state === 'loading') return `Loading the cards of ${code}…`
  if (state === 'error') return `The cards of ${code} could not be loaded. Try again in a minute.`
  if (!state.cards.length) return `No set has the code ${code}.`
  const have = visibleCards.value.filter((entry) => state.order.has(entry.id)).length
  const total = have + setChecklistMissing.value.length
  const who = isOwner.value ? 'you have' : `${shownPlayerName.value} has`
  const share = total ? ` (${Math.round((have / total) * 100)} %)` : ''
  return `${state.name} (${code}): ${who} ${have} of ${total} card${total === 1 ? '' : 's'}${share}.`
})

// ── Decks (owner only) ───────────────────────────────────────────────────────

const decks = ref<CardpoolDeck[]>([])
const selectedKey = ref<string | null>(null)
/** Deck saves waiting for the typing to stop, by deck key. */
const saveTimers = new Map<string, ReturnType<typeof setTimeout>>()
/** Saves on their way to the server, so a delete (or an import) can wait for them. */
const savesInFlight = new Map<string, Promise<void>>()

/**
 * Deck building mode. "commander": a new deck's commander (and partner) is
 * being picked; "cards": a click on a cardpool card adds it to the deck.
 */
type BuildState =
  | { step: 'commander', picks: string[], returnKey: string | null }
  | { step: 'cards', key: string }
const building = ref<BuildState | null>(null)

/** Decks in the list: by the name they show. */
function byDeckName(left: CardpoolDeck, right: CardpoolDeck) {
  return deckDisplayName(left).localeCompare(deckDisplayName(right))
}

// Played commanders get an (empty) deck entry; existing local decks are never replaced,
// so a recomputed commander list cannot drop unsaved edits.
function withCommanderDecks(source: CardpoolDeck[]) {
  const byKey = new Map(source.map((deck) => [deck.commanderNameKey, deck]))
  for (const commanderName of props.commanderNames) {
    const key = normalizeDeckIdentityKey(commanderName)
    if (!key || byKey.has(key)) continue
    byKey.set(key, { commanderName, commanderNameKey: key, cards: [], groups: [...DEFAULT_DECK_GROUPS], sortKey: 'name' })
  }
  return [...byKey.values()].sort(byDeckName)
}

watch(() => props.data, (data) => {
  // A reload (live update, import) must not drop deck edits still on their way to the server.
  const pending = new Map(decks.value
    .filter((deck) => saveTimers.has(deck.commanderNameKey) || savesInFlight.has(deck.commanderNameKey))
    .map((deck) => [deck.commanderNameKey, deck]))
  decks.value = data?.isOwner
    ? withCommanderDecks((data.decks ?? []).map((deck) => pending.get(deck.commanderNameKey) ?? deck)
      .concat([...pending.values()].filter((deck) => !(data.decks ?? []).some((saved) => saved.commanderNameKey === deck.commanderNameKey))))
    : []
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

// ── Skins: the printing a deck shows a card in (only a look) ────────────────

/** Skins of the deck on screen (also while it is being built), by card key. */
const deckSkins = computed(() => new Map(
  (selectedDeck.value?.cards ?? []).flatMap((card) => (card.skin ? [[cardNameKey(card.name), card.skin] as const] : [])),
))

/** A card as the deck on screen shows it: in its skin, when it has one. */
function withSkin(entry: CardpoolEntry): CardpoolEntry {
  const skin = deckSkins.value.get(entry.id)
  return skin ? { ...entry, imageUrl: deckSkinImageUrl(skin) ?? entry.imageUrl } : entry
}

/** Cards by key, in the skins of the deck on screen. Only for showing them: rules read entriesByKey. */
const shownEntriesByKey = computed(() => (deckSkins.value.size
  ? new Map([...entriesByKey.value].map(([key, entry]) => [key, withSkin(entry)]))
  : entriesByKey.value))

const skinPicker = reactive({ key: null as string | null })

/** Owner only, for a card of the deck on screen (Maybeboard included). */
function skinMenuItem(entry: CardpoolEntry): CardMenuItem | null {
  const deck = selectedDeck.value
  if (!deck || !isOwner.value || !deck.cards.some((card) => cardNameKey(card.name) === entry.id)) return null
  const skinned = deckSkins.value.has(entry.id)
  return {
    key: 'skin',
    label: skinned ? 'Change skin…' : 'Choose a skin…',
    icon: '✦',
    hint: skinned ? 'Shown in this deck and at the table' : 'Another printing, only as a look',
    disabled: entry.missing,
  }
}

function chooseSkin(card: ScryfallCard) {
  const key = skinPicker.key
  // The printing the cardpool holds needs no skin.
  setSkin(key, key && scryfallCards.value.get(key)?.id === card.id ? undefined : card.id)
}

function setSkin(key: string | null, skin: string | undefined) {
  const deck = selectedDeck.value
  const entry = key ? entriesByKey.value.get(key) : undefined
  skinPicker.key = null
  if (!deck || !key || !entry) return
  updateDeck({
    ...deck,
    cards: deck.cards.map((card) => {
      if (cardNameKey(card.name) !== key) return card
      const { skin: _old, ...rest } = card
      return skin ? { ...rest, skin } : rest
    }),
  })
  showToast(skin ? `${entry.name} wears its new skin in ${deckDisplayName(deck)}.` : `${entry.name} shows its own printing again.`)
}

const usage = computed(() => buildCardDeckUsage(decks.value))
const deckColors = computed(() => resolveDeckColors(decks.value))
const deckColorByName = computed(() =>
  new Map(decks.value.map((deck) => [deck.commanderName, deckColors.value.get(deck.commanderNameKey) ?? DECK_COLOR_PALETTE[0]!])),
)

/** Game changer / combo slots every deck of this player has. */
const deckSlots = computed(() => props.data?.deckSlots ?? 1)

// Commander rules per deck (the sidebar flags faulty decks, the deck view explains why).
const deckValidations = computed(() =>
  new Map(decks.value.map((deck) => [deck.commanderNameKey, validateDeck(deck, entriesByKey.value, deckSlots.value)])),
)
const selectedValidation = computed(() =>
  selectedDeck.value ? deckValidations.value.get(selectedDeck.value.commanderNameKey) ?? null : null,
)

// ── Game changer / combo slots of the deck on screen ─────────────────────────

const slotUse = computed(() => (selectedDeck.value ? deckSlotUse(selectedDeck.value, entriesByKey.value) : null))
const slotSummary = computed(() =>
  slotUse.value ? { used: slotUse.value.used, total: deckSlots.value, taken: slotUse.value.taken } : null,
)
const slotsFull = computed(() => Boolean(slotUse.value && slotUse.value.used >= deckSlots.value))

/** Cards the deck on screen plays (not its Maybeboard), by card key. */
const mainDeckCards = computed(() => new Map(
  (selectedDeck.value?.cards ?? [])
    .filter((card) => card.group !== MAYBEBOARD_GROUP)
    .map((card) => [cardNameKey(card.name), card]),
))

/** Everything the deck on screen plays, by card key: a commander counts even when the card list leaves it out. */
const playedKeys = computed(() => new Set([
  ...mainDeckCards.value.keys(),
  ...(selectedDeck.value ? splitCommanderNames(deckCommanderName(selectedDeck.value)).map(cardNameKey) : []),
]))

/** The cards of the deck on screen this card makes a listed combo with. */
function comboPartnersInDeck(card: CardpoolEntry) {
  return selectedDeck.value ? comboPartnersPlayed(card, playedKeys.value, deckCommanderName(selectedDeck.value)) : []
}

/**
 * A game changer or combo piece the deck has no slot for anymore: greyed out, it cannot go in.
 * It takes one slot for itself as a game changer, and one for each listed combo it completes.
 */
function isSlotBlocked(card: CardpoolEntry) {
  if (!slotUse.value || playedKeys.value.has(card.id)) return false
  const needed = Number(Boolean(card.gameChanger)) + comboPartnersInDeck(card).length
  return needed > 0 && slotUse.value.used + needed > deckSlots.value
}

/** A card that cannot go into the deck being built: banned, or no slot left for it. */
function isBuildBlocked(card: CardpoolEntry) {
  return Boolean(card.banned) || isSlotBlocked(card)
}

/** What a card has to do with the deck's slots, on top of its usual decoration. A banned card is greyed out. */
function decorateDeckCard(card: CardpoolEntry): CardTileDecor {
  const base = decorateBaseCard(card)
  if (card.banned) return withBannedMark(card, base, true)
  const slotMark = slotUse.value?.marks.get(card.id)
  if (slotMark) return { ...base, title: `${base.title}\n${slotMark.title}`, slotMark }
  const partners = comboPartnersInDeck(card)
  const reasons = [...(card.gameChanger ? ['Game changer'] : []), ...(partners.length ? [`2-card combo with ${partners.map((partner) => partner.name).join(', ')}`] : [])]
  if (!reasons.length) return base
  return isSlotBlocked(card)
    ? { ...base, title: `${base.title}\n${reasons.join('\n')}: this deck has no slot left for it`, blocked: true }
    : { ...base, title: `${base.title}\n${reasons.join('\n')}: takes a slot` }
}

/** Saves a changed deck, unless the change adds a banned card or needs a slot the deck does not have. */
function changeDeck(next: CardpoolDeck) {
  const current = decks.value.find((deck) => deck.commanderNameKey === next.commanderNameKey)
  const held = new Set((current?.cards ?? []).map((card) => cardNameKey(card.name)))
  const banned = next.cards.find((card) => !held.has(cardNameKey(card.name)) && entriesByKey.value.get(cardNameKey(card.name))?.banned)
  if (banned) {
    showToast(`${banned.name} is banned in Commander: it cannot go into a deck.`)
    return false
  }
  const before = current ? deckSlotUse(current, entriesByKey.value) : null
  const after = deckSlotUse({ ...next, cards: normalizeDeckCombos(next.cards) }, entriesByKey.value)
  // A deck that is over the limit already (an import) can still be changed, just not further over it.
  if (after.used > deckSlots.value && after.used > (before?.used ?? 0)) {
    showToast(deckSlots.value === 0
      ? 'Decks get their first game changer / combo slot with the start of Season 2.'
      : `No game changer / combo slot left in this deck${before?.taken.length ? ` (taken by ${before.taken.join(', ')})` : ''}.`)
    return false
  }
  updateDeck(next)
  return true
}

/**
 * The combo entries of a deck card's menu: one to mark it for a (further) 2-card
 * combo, and one per combo it is part of, to undo that combo. A card can be in
 * several combos (A + B, A + C); each takes a slot.
 */
function comboMenuItems(entry: CardpoolEntry): CardMenuItem[] {
  if (!selectedDeck.value || isBasicLand(entry.name)) return []
  const card = mainDeckCards.value.get(entry.id)
  if (!card) return [{ key: 'combo', label: 'Part of a 2-card combo', icon: '∞', hint: 'Only for cards in the deck', disabled: true }]

  const existing = slotUse.value?.combosByCard.get(entry.id) ?? []
  const undo: CardMenuItem[] = existing.map(({ combo, partner, listed }) => (listed
    ? { key: `combo-listed:${combo}`, label: `Combo with ${partner}`, icon: '✓', done: true, hint: 'Recognised automatically, takes a slot', disabled: true }
    : { key: `combo-remove:${combo}`, label: `Combo with ${partner}`, icon: '✓', done: true, hint: 'Takes a slot. Click to undo' }))
  const open = openDeckCombo(selectedDeck.value.cards)
  const item = { key: 'combo', label: existing.length ? 'Part of another 2-card combo' : 'Part of a 2-card combo', icon: '∞' }
  if (open?.key === entry.id) {
    return [...undo, { key: `combo-remove:${open.combo}`, label: 'Part of a 2-card combo', icon: '✓', done: true, hint: 'Waiting for the second card. Click to undo' }]
  }
  const openName = slotUse.value?.openCombo
  if (open && existing.some(({ partner }) => cardNameKey(partner) === open.key)) {
    return [...undo, { ...item, hint: `Already a combo with ${openName}`, disabled: true }]
  }
  if (slotsFull.value) {
    return [...undo, { ...item, hint: deckSlots.value === 0 ? 'Slots open with Season 2' : 'No slot left in this deck', disabled: true }]
  }
  return [...undo, {
    ...item,
    hint: openName ? `Completes the combo with ${openName}` : 'Then mark the second card the same way',
  }]
}

function onComboAction(action: string, entry: CardpoolEntry) {
  const deck = selectedDeck.value
  const card = mainDeckCards.value.get(entry.id)
  if (!deck || !card) return
  if (action.startsWith('combo-remove:')) {
    changeDeck({ ...deck, cards: removeFromCombo(deck.cards, entry.id, Number(action.slice('combo-remove:'.length))) })
    return
  }
  const open = slotUse.value?.openCombo
  if (!changeDeck({ ...deck, cards: addToCombo(deck.cards, entry.id) })) return
  showToast(open
    ? `${open} + ${entry.name} are a combo now: it takes a slot.`
    : `Marked ${entry.name}. Mark the second card of the combo the same way.`)
}

function isComboAction(action: string) {
  return action === 'combo' || action.startsWith('combo-remove:')
}

const summaryItems = computed(() => {
  if (wantlistOpen.value) {
    return [{ label: isOwner.value ? 'Wanted' : 'You own', value: wantlistCounts.value.total }]
  }
  if (selectedDeck.value) {
    const maybe = selectedDeck.value.cards.filter((card) => card.group === MAYBEBOARD_GROUP).length
    return [
      { label: 'Cards', value: `${selectedValidation.value?.mainCount ?? 0} / ${selectedValidation.value?.mainSize ?? COMMANDER_DECK_SIZE}` },
      { label: 'Maybeboard', value: maybe },
    ]
  }
  const summary = summarizeCardpool(allEntries.value)
  return [
    { label: 'Unique', value: summary.unique },
    { label: 'Copies', value: summary.copies },
    { label: 'Sets', value: summary.sets },
    ...(isOwner.value ? [{ label: 'In decks', value: allEntries.value.filter((entry) => usage.value.get(entry.id)?.decks.length).length }] : []),
    // Only the owner gets the value (Cardmarket trend prices), never another player's pool.
    ...(isOwner.value && typeof props.data?.valueCents === 'number' ? [{ label: 'Value', value: formatApproxCents(props.data.valueCents), accent: true }] : []),
  ]
})

/** A card tile in the cardpool (not deck building): game changers and combo pieces carry their mark. */
function decorateCard(card: CardpoolEntry): CardTileDecor {
  if (isChecklistEntry(card)) {
    const owner = isOwner.value ? 'your' : `${shownPlayerName.value}'s`
    return { highlight: null, label: '', title: `${card.name}\nNot in ${owner} cardpool`, dots: [], blocked: true }
  }
  const decor = withWantedBy(card, withBannedMark(card, withComboMark(card, withGameChangerMark(card, decorateBaseCard(card)))))
  return cardType.value === 'Commander' ? withDeckCards(decor, countDeckCards.value([card]), poolOwnerLabel.value) : decor
}

/** With the "wanted by others" filter on: who wants the card, across its middle. */
function withWantedBy(card: CardpoolEntry, decor: CardTileDecor): CardTileDecor {
  if (!wantedFilterActive.value) return decor
  const wantedBy = wantedByFor(card)
  if (!wantedBy.length) return decor
  return { ...decor, wantedBy, title: `${decor.title}\nOn the wantlist of ${wantedBy.join(', ')}` }
}

/** How many cards of this cardpool a commander's deck can choose from. */
const countDeckCards = computed(() => createDeckCardCounter(allEntries.value))
const poolOwnerLabel = computed(() => (isOwner.value ? 'your' : `${shownPlayerName.value}'s`))

/**
 * Highlight, label, tooltip and deck dots of a card tile. Others learn that a
 * deck plays a card, never which one.
 */
function decorateBaseCard(card: CardpoolEntry): CardTileDecor {
  if (!isOwner.value) {
    return { ...decorateOthersCard(card), selected: tradeSelection.value.has(card.id), wanted: myWantlist.has(card.name) }
  }
  return decorateOwnCard(card)
}

/** Someone else's card: whether a deck or Maybeboard holds it, and whether it is in your trade. */
function decorateOthersCard(card: CardpoolEntry): CardTileDecor {
  const requested = requestedKeys.value.has(card.id)
  const trade = requested ? 'Requested' : undefined
  const tradeLine = requested ? `\nIn your open trade with ${shownPlayerName.value}` : ''
  if (card.unlimited) return { highlight: null, label: '', title: `${card.name}\nBasic land: every player has as many as they need`, dots: [] }
  if (card.irregular) {
    return {
      highlight: 'irregular',
      label: irregularLabel(card),
      title: `${card.name}\n${irregularLine(card)}${isAdmin.value ? '\nRight-click → Confirm legality' : ''}${tradeLine}`,
      dots: [],
      trade,
    }
  }
  if (card.inDeck) {
    return {
      highlight: 'in-deck',
      label: 'In deck',
      title: `${card.name}\nIn one of ${shownPlayerName.value}'s decks. You can still ask for it: if they agree, it leaves their deck.${tradeLine}`,
      dots: [],
      trade,
    }
  }
  return card.reserved
    ? {
        highlight: 'reserved',
        label: 'Reserved',
        title: `${card.name}\nReserved: on the Maybeboard of one of ${shownPlayerName.value}'s decks${tradeLine}`,
        dots: [],
        trade,
      }
    : { highlight: null, label: '', title: card.name + tradeLine, dots: [], trade }
}

function decorateOwnCard(card: CardpoolEntry): CardTileDecor {
  // Own cards other players asked for in open trades.
  const askedBy = myTradeCards.value.get(card.id)
  const trade = askedBy ? 'In trade' : undefined
  const tradeLine = askedBy ? `\nIn your open trade with ${askedBy.join(', ')}` : ''
  if (card.missing) {
    return {
      highlight: 'faulty',
      label: 'Not found',
      title: `${card.name}\nScryfall knows no card by this name. Right-click → Fix card name.`,
      dots: [],
      trade,
    }
  }

  const cardUsage = usage.value.get(card.id)
  if (card.irregular) {
    return {
      highlight: 'irregular',
      label: irregularLabel(card),
      title: `${card.name}\n${irregularLine(card)}${cardUsage?.decks.length ? `\nIn: ${cardUsage.decks.join(', ')}` : ''}${tradeLine}`,
      dots: cardUsage ? cardUsage.decks.map((name) => ({ color: deckColorByName.value.get(name) ?? DECK_COLOR_PALETTE[0]!, label: name })) : [],
      trade,
    }
  }
  if (!cardUsage) return { highlight: null, label: '', title: card.name + tradeLine, dots: [], trade }

  const dots: CardTileDot[] = [
    ...cardUsage.decks.map((name) => ({ color: deckColorByName.value.get(name) ?? DECK_COLOR_PALETTE[0]!, label: name })),
    ...cardUsage.maybeboards.map((name) => ({ color: deckColorByName.value.get(name) ?? DECK_COLOR_PALETTE[0]!, label: name, maybe: true })),
  ]
  const lines = [card.name]
  if (cardUsage.decks.length) lines.push(`In: ${cardUsage.decks.join(', ')}`)
  if (cardUsage.maybeboards.length) lines.push(`Maybeboard: ${cardUsage.maybeboards.join(', ')}`)
  const free = card.unlimited ? Infinity : availableCopies(card.quantity, cardUsage)
  if (!card.unlimited) lines.push(`${free} of ${card.quantity} free`)
  if (askedBy) lines.push(tradeLine.trim())

  if (cardUsage.decks.length) {
    return {
      highlight: 'in-deck',
      label: free > 0 && !card.unlimited ? `In deck · ${free} free` : 'In deck',
      title: lines.join('\n'),
      // One deck: its colour. Several: the neutral gilt edge, the dots tell which.
      accentColor: cardUsage.decks.length === 1 ? deckColorByName.value.get(cardUsage.decks[0]!) : undefined,
      dots,
      trade,
    }
  }
  return { highlight: 'maybe', label: 'Maybe', title: lines.join('\n'), dots, trade }
}

/**
 * The tags the search box finds a card by ("in deck", "!in deck" …), matching
 * what its tile shows: your own decks for your cards, the server's flags for others'.
 */
function cardSearchTags(card: CardpoolEntry): string[] {
  const tags: string[] = []
  if (card.irregular) tags.push('irregular', 'pending')
  if (card.foil) tags.push('foil')
  if (card.unlimited) tags.push('basic land', 'unlimited')
  if (isOwner.value) {
    if (card.missing) tags.push('not found', 'missing')
    const cardUsage = usage.value.get(card.id)
    if (cardUsage?.decks.length) tags.push('in deck', 'in decks')
    if (cardUsage?.maybeboards.length) tags.push('maybeboard', 'reserved')
    if (myTradeCards.value.has(card.id)) tags.push('in trade')
  } else {
    if (card.inDeck) tags.push('in deck', 'in decks')
    if (card.reserved) tags.push('reserved', 'maybeboard')
    if (requestedKeys.value.has(card.id)) tags.push('requested', 'in trade')
    if (myWantlist.has(card.name)) tags.push('wanted', 'wantlist')
  }
  return tags
}

/**
 * "Pending", or "1 pending" when confirmed copies are there too. Flagged copies are
 * irregular cards or Event-Set cards: both wait for an admin.
 */
function irregularLabel(card: CardpoolEntry) {
  return isIrregularCard(card) ? 'Pending' : `${card.irregular} pending`
}

function irregularLine(card: CardpoolEntry) {
  const copies = card.irregular ?? 0
  return isIrregularCard(card)
    ? 'Pending: waits for an admin to confirm it. Until then it cannot go into a deck.'
    : `${copies} of ${card.quantity} copies are pending and wait for an admin's confirmation.`
}

// ── Hover preview: the card, bigger, beside the cursor ───────────────────────

const PREVIEW_WIDTH = 280
const PREVIEW_HEIGHT = Math.round(PREVIEW_WIDTH * 88 / 63)
const PREVIEW_GAP = 20
const previewKey = ref<string | null>(null)
const preview = reactive({ x: 0, y: 0 })
/** A card on screen by its key: a cardpool card, or a set checklist's missing card. */
function shownEntry(key: string) {
  return shownEntriesByKey.value.get(key) ?? setChecklistMissingByKey.value.get(key)
}
const previewEntry = computed(() => (previewKey.value ? shownEntry(previewKey.value) ?? null : null))

/** List view: the card shown beside the list stays until another one is hovered. */
const listPreviewKey = ref<string | null>(null)
watch(previewKey, (key) => {
  if (key) listPreviewKey.value = key
})
const listPreviewEntry = computed(() =>
  (listPreviewKey.value ? shownEntry(listPreviewKey.value) : undefined) ?? visibleCards.value[0] ?? null,
)
// Read by CardpoolListPreview directly, so a hover re-renders that card and not the whole list.
provide('cardpool-list-preview', listPreviewEntry)

// Card view: the enlarged card only shows while Alt is held, so it never covers the grid by surprise.
const altHeld = ref(false)
// The deck building list's rows (marked data-instant-preview) show it at once: the list has no images of its own.
const previewInstant = ref(false)
function onAltKey(event: KeyboardEvent) {
  if (event.key !== 'Alt') return
  altHeld.value = event.type === 'keydown'
  // Alt on its own would focus the browser's menu (bar) while previewing.
  if (previewKey.value) event.preventDefault()
}
function onWindowBlur() {
  altHeld.value = false
}
onMounted(() => {
  window.addEventListener('keydown', onAltKey)
  window.addEventListener('keyup', onAltKey)
  window.addEventListener('blur', onWindowBlur)
})
onBeforeUnmount(() => {
  if (!import.meta.client) return
  window.removeEventListener('keydown', onAltKey)
  window.removeEventListener('keyup', onAltKey)
  window.removeEventListener('blur', onWindowBlur)
})

const NO_DECKS: ReadonlyMap<string, 'deck' | 'maybe'> = new Map()
/** The decks holding the hovered card light up in the deck list: in the deck itself, or only on its Maybeboard. */
const hoveredDecks = computed(() => {
  const cardUsage = previewKey.value ? usage.value.get(previewKey.value) : undefined
  // Always the same empty map: moving between cards in no deck then changes nothing.
  if (!cardUsage) return NO_DECKS
  const marks = new Map<string, 'deck' | 'maybe'>()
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

// While ↑/↓ walk the list, the page scrolls under a resting cursor and the browser
// fires mouse events for the card now beneath it: those are ignored until the mouse really moves.
const pointer = { x: -1, y: -1 }
let keyboardPreview = false
function isStillPointer(event: MouseEvent) {
  if (keyboardPreview && event.clientX === pointer.x && event.clientY === pointer.y) return true
  keyboardPreview = false
  pointer.x = event.clientX
  pointer.y = event.clientY
  return false
}

// One delegated listener for every tile (total grid, deck groups, "add cards").
function onPreviewOver(event: MouseEvent) {
  if (cardMenu.key !== null || deckMenuOpen.value || isStillPointer(event)) return
  const tile = (event.target as Element | null)?.closest?.('[data-card-key]')
  previewKey.value = tile?.getAttribute('data-card-key') ?? null
  previewInstant.value = Boolean(tile?.hasAttribute('data-instant-preview'))
  altHeld.value = event.altKey
  if (previewKey.value) placePreview(event)
}

function onPreviewMove(event: MouseEvent) {
  if (isStillPointer(event)) return
  altHeld.value = event.altKey
  if (previewKey.value) placePreview(event)
}

// A list row focused from the keyboard shows like a hovered one.
function onPreviewFocus(event: FocusEvent) {
  const row = event.target as HTMLElement | null
  if (!row?.hasAttribute?.('data-list-row') || cardMenu.key !== null || deckMenuOpen.value) return
  keyboardPreview = true
  previewInstant.value = false
  previewKey.value = row.getAttribute('data-card-key')
}

function hidePreview() {
  previewKey.value = null
  previewInstant.value = false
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
  // A set checklist's missing card is not in the cardpool: nothing to act on.
  if (!key || key.startsWith(SET_CHECKLIST_ID_PREFIX)) return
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

function scryfallMenuItem(entry: CardpoolEntry): CardMenuItem {
  return { key: 'scryfall', label: 'View on Scryfall', icon: '↗', disabled: !entry.scryfallUri }
}

/** Actions on a card of your own cardpool, offered wherever it shows up (total, deck building, a deck). */
function ownCardMenuItems(entry: CardpoolEntry): CardMenuItem[] {
  const printing: CardMenuItem = { key: 'printing', label: 'Switch card printing…', icon: '⟲', hint: printingLabel(entry),
    // Free basic lands without owned copies have no copy to switch.
    disabled: entry.missing || (entry.unlimited && entry.quantity === 0) }
  // Only a name Scryfall does not know can be fixed (a typo): a matched card is that card.
  const rename: CardMenuItem | null = entry.unlimited || !entry.missing
    ? null
    : { key: 'rename', label: 'Fix card name…', icon: '✎', hint: 'Not found on Scryfall' }
  const remove: CardMenuItem | null = entry.unlimited || entry.quantity < 1
    ? null
    : { key: 'remove', label: 'Remove from cardpool…', icon: '🗑', hint: 'Admins are informed' }
  return [...legalityMenuItems(entry), printing, ...foilMenuItems(entry), ...(rename ? [rename] : []), scryfallMenuItem(entry), ...(remove ? [remove] : [])]
}

/** Foil is per copy: one copy is marked or unmarked at a time. Free basic lands have no copies to mark. */
function foilMenuItems(entry: CardpoolEntry): CardMenuItem[] {
  if (entry.unlimited || isChecklistEntry(entry) || entry.quantity < 1) return []
  const foil = entry.foilCopies ?? 0
  const several = entry.quantity > 1
  const items: CardMenuItem[] = []
  if (entry.quantity - foil > 0) {
    items.push({
      key: 'foil-on',
      label: several ? 'Mark a copy as foil' : 'Mark as foil',
      icon: '❖',
      hint: several ? `${foil} of ${entry.quantity} foil` : undefined,
      disabled: foilBusyKey.value !== null || entry.missing,
    })
  }
  if (foil > 0) {
    items.push({
      key: 'foil-off',
      label: several ? 'Remove foil from a copy' : 'Remove foil',
      icon: '❖',
      hint: several ? `${foil} of ${entry.quantity} foil` : undefined,
      disabled: foilBusyKey.value !== null,
    })
  }
  return items
}

const foilBusyKey = ref<string | null>(null)

/** When the player last chose not to be warned about foils: in this browser only, for a week. */
const FOIL_WARNING_STORAGE_KEY = 'cardpool:foil-warning-off'
const FOIL_WARNING_OFF_MS = 7 * 24 * 60 * 60 * 1000

function foilWarningOff() {
  try {
    const since = Number(localStorage.getItem(FOIL_WARNING_STORAGE_KEY))
    return since > 0 && Date.now() - since < FOIL_WARNING_OFF_MS
  } catch {
    return false
  }
}

/** Foil only for copies the player owns in foil: says so before marking one, unless turned off. */
async function confirmFoil(entry: CardpoolEntry) {
  if (foilWarningOff()) return true
  const { confirmed, checked } = await askConfirmWithCheckbox({
    eyebrow: 'Foil',
    title: `Mark ${entry.name} as foil?`,
    message: 'Only mark a copy as foil if you own it physically in foil.',
    notice: 'An admin can ask you to show the foil card as proof.',
    checkbox: 'Don\'t warn me again',
    confirmLabel: 'Mark as foil',
  })
  if (confirmed && checked) {
    try { localStorage.setItem(FOIL_WARNING_STORAGE_KEY, String(Date.now())) } catch { /* warned again next time */ }
  }
  return confirmed
}

async function setFoil(entry: CardpoolEntry, foil: boolean) {
  if (foilBusyKey.value) return
  if (foil && !await confirmFoil(entry)) return
  foilBusyKey.value = entry.id
  try {
    const result = await $fetch<{ foil: number }>(`/api/players/${encodeURIComponent(props.playerName)}/cardpool/foil`, {
      method: 'PUT',
      body: { cardName: entry.name, foil },
    })
    foilOverrides.value = new Map(foilOverrides.value).set(entry.id, result.foil)
    showToast(foil ? `${entry.name} is foil now.` : `${entry.name} lost its foil.`)
  } catch (error: any) {
    showToast(error?.data?.statusMessage ?? 'Could not change the foil.')
  } finally {
    foilBusyKey.value = null
  }
}

/** Irregular copies: admins confirm them; their owner sees that they wait. */
function legalityMenuItems(entry: CardpoolEntry): CardMenuItem[] {
  if (!entry.irregular) return []
  if (isAdmin.value) {
    return [{
      key: 'confirm-legality',
      label: 'Confirm legality',
      icon: '✓',
      hint: `${entry.irregular} pending cop${entry.irregular === 1 ? 'y' : 'ies'}`,
      disabled: confirmingKey.value !== null,
    }]
  }
  return isOwner.value
    ? [{ key: 'irregular', label: 'Waiting for an admin', icon: '!', hint: 'Pending: not playable in decks yet', disabled: true }]
    : []
}

/** The deck view's menu: the same own-card actions, below its Maybeboard and group moves. */
function deckCardMenuItems(key: string): CardMenuItem[] {
  const entry = entriesByKey.value.get(key)
  if (!entry || !isOwner.value) return []
  const skin = skinMenuItem(entry)
  return [...comboMenuItems(entry), ...(skin ? [skin] : []), ...ownCardMenuItems(entry)]
}

function onOwnCardAction(action: string, entry: CardpoolEntry) {
  if (action === 'skin') {
    skinPicker.key = entry.id
  } else if (action === 'printing') {
    printingPicker.key = entry.id
    printingPicker.error = ''
  } else if (action === 'foil-on' || action === 'foil-off') {
    void setFoil(entry, action === 'foil-on')
  } else if (action === 'rename') {
    openRename(entry)
  } else if (action === 'remove') {
    openRemove(entry)
  } else if (action === 'confirm-legality') {
    void confirmLegality(entry)
  } else if (action === 'scryfall' && entry.scryfallUri) {
    window.open(entry.scryfallUri, '_blank', 'noopener')
  }
}

// ── Confirming irregular cards (admins) ──────────────────────────────────────

const { isAdmin } = useAuth()
const confirmingKey = ref<string | null>(null)

async function confirmLegality(entry: CardpoolEntry) {
  if (confirmingKey.value) return
  confirmingKey.value = entry.id
  try {
    await $fetch(`/api/players/${encodeURIComponent(props.playerName)}/cardpool/confirm`, {
      method: 'POST',
      body: { cardName: entry.name },
    })
    showToast(`Confirmed ${entry.name} for ${shownPlayerName.value}. It can go into decks now.`)
    emit('refresh')
  } catch (error: any) {
    showToast(error?.data?.statusMessage ?? 'Could not confirm this card.')
  } finally {
    confirmingKey.value = null
  }
}

function onDeckCardAction(action: string, key: string) {
  const entry = entriesByKey.value.get(key)
  if (!entry) return
  if (isComboAction(action)) onComboAction(action, entry)
  else onOwnCardAction(action, entry)
}

const cardMenuItems = computed<CardMenuItem[]>(() => {
  const entry = cardMenuEntry.value
  if (!entry) return []
  const scryfall = scryfallMenuItem(entry)
  if (isOwner.value) {
    const own = ownCardMenuItems(entry)
    if (!buildingDeck.value) return [...newDeckMenuItems(entry), ...offerMenuItems(entry), ...own]
    const inDeck = buildingDeckCards.value.get(entry.id)
    const basic = isBasicLand(entry.name)
    const skin = skinMenuItem(entry)
    return [
      inDeck && inDeck.group !== MAYBEBOARD_GROUP && !basic
        ? { key: 'add-deck', label: 'In the deck', icon: '✓', done: true, disabled: true }
        : isSlotBlocked(entry)
          ? { key: 'add-deck', label: 'Add to deck', icon: '+', hint: 'No game changer / combo slot left', disabled: true }
          : { key: 'add-deck', label: inDeck && basic ? 'Add another copy' : 'Add to deck', icon: '+' },
      inDeck
        ? { key: 'remove-deck', label: 'Remove from deck', icon: '×', danger: true }
        : { key: 'add-maybe', label: 'Add to Maybeboard', icon: '◇' },
      ...comboMenuItems(entry),
      ...(skin ? [skin] : []),
      ...own,
    ]
  }
  const requested = requestedKeys.value.has(entry.id)
  if (entry.unlimited) {
    return [{ key: 'trade', label: 'Basic lands are free', icon: '⇄', hint: 'Every player has as many as they need', disabled: true }, scryfall]
  }
  if (isUntradableCard(entry.name)) {
    return [...legalityMenuItems(entry), { key: 'trade', label: 'Not tradable', icon: '⇄', hint: 'This card stays with its player', disabled: true }, scryfall]
  }
  return [
    ...legalityMenuItems(entry),
    requested
      ? { key: 'trade', label: 'Requested for trade', icon: '✓', hint: `In your open trade with ${shownPlayerName.value}`, done: true, disabled: true }
      : {
          key: 'trade',
          label: 'Request for trade',
          icon: '⇄',
          hint: entry.inDeck ? `In one of ${shownPlayerName.value}'s decks; it would leave it` : `Ask ${shownPlayerName.value} for this card`,
          disabled: requestingKey.value !== null,
        },
    myWantlist.has(entry.name)
      ? { key: 'unwant', label: 'Remove from wantlist', icon: '☆', danger: true, disabled: myWantlist.busy.value !== null }
      : { key: 'want', label: 'Add to wantlist', icon: '★', hint: 'Players who own it can offer it to you', disabled: myWantlist.busy.value !== null },
    scryfall,
  ]
})

function onCardMenuSelect(action: string) {
  const entry = cardMenuEntry.value
  if (!entry) return
  if (action === 'add-deck') {
    addToBuildingDeck(entry.id, '')
  } else if (action === 'add-maybe') {
    addToBuildingDeck(entry.id, MAYBEBOARD_GROUP)
  } else if (action === 'remove-deck') {
    removeFromBuildingDeck(entry.id)
  } else if (isComboAction(action)) {
    onComboAction(action, entry)
  } else if (action === 'trade') {
    void requestTrade(entry)
  } else if (action === 'new-deck') {
    startDeckWith(entry)
  } else if (action.startsWith(OFFER_ACTION)) {
    void offerToWanter(entry, action.slice(OFFER_ACTION.length))
  } else if (action === 'want' || action === 'unwant') {
    void toggleWanted(entry, action === 'want')
  } else if (action === 'confirm-legality') {
    void confirmLegality(entry)
  } else {
    onOwnCardAction(action, entry)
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
  // Also the trade the bar shows when it closes (e.g. an empty one discarded).
  if (changed && (findTradeWithPlayer([changed]) || changed.id === tradeWithPlayer.value?.id)) {
    tradeWithPlayer.value = changed.status === 'open' ? changed : null
    requestedKeys.value = collectRequested([changed])
  }
})

function backToTrade() {
  if (tradeWithPlayer.value) openTrade(tradeWithPlayer.value.id)
}

/** Own cards in open trades: card key → the players they would go to. */
const { openTrades, refreshOpenCount } = useOpenTrades()
const myTradeCards = computed(() => {
  const result = new Map<string, string[]>()
  if (!isOwner.value) return result
  const me = normalizeDeckIdentityKey(props.playerName)
  for (const trade of openTrades.value) {
    const iAmOwner = normalizeDeckIdentityKey(trade.owner) === me
    const iAmRequester = normalizeDeckIdentityKey(trade.requester) === me
    if (!iAmOwner && !iAmRequester) continue
    const counterpart = iAmOwner ? trade.requester : trade.owner
    for (const card of iAmOwner ? trade.requestedCards : trade.offeredCards) {
      const names = result.get(cardNameKey(card.name)) ?? []
      if (!names.includes(counterpart)) names.push(counterpart)
      result.set(cardNameKey(card.name), names)
    }
  }
  return result
})

const { tradeRevision } = useRealtimeNotifications()

// ── Wantlist ─────────────────────────────────────────────────────────────────
// Own cardpool: the cards you want, and who has them. Someone else's: the cards
// on their wantlist you own, to offer them. Opened from the list beside the cards.

const myWantlist = useWantlist()
onMounted(() => void myWantlist.ensure())

const wantlistOpen = ref(false)
const wantlistData = ref<WantlistResponse | null>(null)
const wantlistLoading = ref(false)
const wantlistCounts = ref({ match: 0, total: 0 })
let wantlistRequest = 0

async function loadWantlist() {
  if (!import.meta.client) return
  const request = ++wantlistRequest
  wantlistLoading.value = true
  try {
    const result = await $fetch<WantlistResponse>(`/api/players/${encodeURIComponent(props.playerName)}/wantlist`)
    if (request === wantlistRequest) wantlistData.value = result
  } catch {
    // The count stays unknown; opening the wantlist tries again.
  } finally {
    if (request === wantlistRequest) wantlistLoading.value = false
  }
}

watch(() => props.playerName, () => {
  wantlistOpen.value = false
  wantlistData.value = null
  void loadWantlist()
}, { immediate: true })
// Your wantlist changed, a cardpool changed (who owns what), or a trade moved cards.
const { cardpoolChange } = useRealtimeNotifications()
let wantlistReload: ReturnType<typeof setTimeout> | undefined
watch([() => myWantlist.revision.value, () => cardpoolChange.value.seq, tradeRevision, () => props.data], () => {
  clearTimeout(wantlistReload)
  wantlistReload = setTimeout(() => void loadWantlist(), 300)
})
onBeforeUnmount(() => clearTimeout(wantlistReload))

// ── Wanted by others (own cardpool) ──────────────────────────────────────────
// A filter for your cards that other players have on their wantlist; each card
// then shows who wants it.

const wantedByOthersOn = ref(false)
const wantedByOthers = ref<Record<string, string[]>>({})
let wantedByOthersRequest = 0

/** Only on the cardpool itself: not in the wantlist, a deck or deck building. */
const showWantedFilter = computed(() => isOwner.value && !wantlistOpen.value && !selectedDeck.value && !building.value)
const wantedFilterActive = computed(() => showWantedFilter.value && wantedByOthersOn.value)

function wantedByFor(card: CardpoolEntry) {
  return wantedByOthers.value[cardNameKey(card.name)] ?? []
}

const wantedByOthersCount = computed(() => allEntries.value.filter((entry) => wantedByFor(entry).length > 0).length)

async function loadWantedByOthers() {
  if (!import.meta.client || !isOwner.value) return
  const request = ++wantedByOthersRequest
  const result = await $fetch<WantedByOthers>('/api/wantlist/wanted-by-others').catch(() => null)
  if (result && request === wantedByOthersRequest) wantedByOthers.value = result.cards
}

watch(isOwner, (owner) => {
  wantedByOthers.value = {}
  if (!owner) wantedByOthersOn.value = false
  else void loadWantedByOthers()
}, { immediate: true })
// Another player's wantlist is not announced: load again when the filter is switched on, and when cards move.
watch(wantedByOthersOn, (on) => { if (on) void loadWantedByOthers() })
let wantedByOthersReload: ReturnType<typeof setTimeout> | undefined
watch([() => cardpoolChange.value.seq, tradeRevision, () => props.data], () => {
  if (!isOwner.value) return
  clearTimeout(wantedByOthersReload)
  wantedByOthersReload = setTimeout(() => void loadWantedByOthers(), 300)
})
onBeforeUnmount(() => clearTimeout(wantedByOthersReload))

// Offering a wanted card: it goes into the open trade with that player (or a new
// one), and the trade opens.
const OFFER_ACTION = 'offer:'
const offeringKey = ref<string | null>(null)

/** With the filter on: one "Offer to …" per player who wants the card. */
function offerMenuItems(entry: CardpoolEntry): CardMenuItem[] {
  if (!wantedFilterActive.value || entry.unlimited || entry.quantity < 1) return []
  const inTradeWith = new Set((myTradeCards.value.get(cardNameKey(entry.name)) ?? []).map(normalizeDeckIdentityKey))
  return wantedByFor(entry).map((player) => {
    const key = normalizeDeckIdentityKey(player)
    if (inTradeWith.has(key)) {
      return { key: OFFER_ACTION + player, label: `Open trade with ${player}`, icon: '⇄', hint: 'Already offered there' }
    }
    const hasTrade = openTrades.value.some((trade) => trade.status === 'open'
      && [trade.owner, trade.requester].some((name) => normalizeDeckIdentityKey(name) === key))
    return {
      key: OFFER_ACTION + player,
      label: `Offer to ${player}`,
      icon: '⇄',
      hint: hasTrade ? 'Adds it to your open trade with them' : 'Opens a trade with them',
      disabled: offeringKey.value !== null,
    }
  })
}

async function offerToWanter(entry: CardpoolEntry, player: string) {
  if (offeringKey.value) return
  offeringKey.value = entry.id
  try {
    const result = await $fetch<{ created: boolean, added: string[], skipped: string[], trade: TradeRecord }>('/api/trades/offer', {
      method: 'POST',
      // From the cardpool's own "Offer to …" (unlock AN OFFER YOU CAN'T REFUSE, server/api/trades/offer.post.ts).
      body: { to: player, cardNames: [entry.name], from: 'cardpool' },
    })
    void refreshOpenCount()
    openTrade(result.trade.id)
    if (result.added.length) {
      showToast(result.created
        ? `Offered ${entry.name} to ${player} in a new trade.`
        : `Offered ${entry.name} to ${player} in your open trade with them.`)
    }
  } catch (error: any) {
    showToast(error?.data?.statusMessage ?? 'Could not offer this card.')
  } finally {
    offeringKey.value = null
  }
}

function openWantlist() {
  selectedKey.value = null
  wantlistOpen.value = true
  if (asideDrawer.value) asideOpen.value = false
  void loadWantlist()
}

function selectDeck(key: string | null) {
  wantlistOpen.value = false
  selectedKey.value = key
  if (asideDrawer.value) asideOpen.value = false
}

// Deck building has its own list beside the cards: the wantlist closes.
watch(() => Boolean(building.value), (active) => {
  if (active) wantlistOpen.value = false
})

async function toggleWanted(entry: CardpoolEntry, add: boolean) {
  try {
    if (add) await myWantlist.add(entry.name)
    else await myWantlist.remove(entry.name)
    showToast(add ? `${entry.name} is on your wantlist now.` : `${entry.name} is off your wantlist.`)
  } catch (error: any) {
    showToast(error?.data?.statusMessage ?? 'Could not change your wantlist.')
  }
}
watch(() => [props.data?.isOwner, props.playerName, tradeRevision.value] as const, async ([owner]) => {
  requestedKeys.value = new Set()
  tradeWithPlayer.value = null
  if (!import.meta.client || owner !== false) return
  const response = await $fetch<{ trades: TradeRecord[] }>('/api/trades').catch(() => ({ trades: [] }))
  requestedKeys.value = collectRequested(response.trades)
  tradeWithPlayer.value = findTradeWithPlayer(response.trades)
}, { immediate: true })

// Cards picked with a click, requested in one go.
const tradeSelection = ref(new Set<string>())
const requestingSelection = ref(false)

watch(() => props.playerName, () => (tradeSelection.value = new Set()))
// Cards that left the cardpool, or are in the trade by now, drop out of the selection.
watch([entriesByKey, requestedKeys], () => {
  const kept = [...tradeSelection.value].filter((key) => entriesByKey.value.has(key) && !requestedKeys.value.has(key))
  if (kept.length !== tradeSelection.value.size) tradeSelection.value = new Set(kept)
})

function onTradePickClick(event: MouseEvent) {
  if (isOwner.value || !props.data) return
  const key = (event.target as Element | null)?.closest?.('[data-card-key]')?.getAttribute('data-card-key')
  const entry = key ? entriesByKey.value.get(key) : undefined
  if (!key || !entry) return
  const next = new Set(tradeSelection.value)
  if (next.delete(key)) {
    tradeSelection.value = next
    return
  }
  if (entry.unlimited) {
    showToast('Basic lands are free: every player has as many as they need.')
    return
  }
  if (isUntradableCard(entry.name)) {
    showToast(`${entry.name} cannot be traded.`)
    return
  }
  if (requestedKeys.value.has(key)) {
    showToast(`${entry.name} is already in your open trade with ${shownPlayerName.value}.`)
    return
  }
  next.add(key)
  tradeSelection.value = next
}

function clearTradeSelection() {
  tradeSelection.value = new Set()
}

async function requestSelectedCards() {
  const names = [...tradeSelection.value]
    .map((key) => entriesByKey.value.get(key)?.name)
    .filter((name): name is string => Boolean(name))
  if (names.length === 0 || requestingSelection.value) return
  requestingSelection.value = true
  try {
    const result = await $fetch<{ alreadyRequested: boolean, added: string[], skipped: string[], trade: TradeRecord }>('/api/trades', {
      method: 'POST',
      body: { owner: props.playerName, cardNames: names },
    })
    requestedKeys.value = collectRequested([result.trade])
    tradeWithPlayer.value = result.trade
    if (!pickingFor.value) pickingFor.value = { tradeId: result.trade.id, player: props.playerName }
    tradeSelection.value = new Set()
    const added = result.added.length
    const skipped = result.skipped.length ? ` ${result.skipped.length} could not be requested.` : ''
    showToast(added
      ? `Requested ${added === 1 ? result.added[0] : `${added} cards`} from ${shownPlayerName.value}. ${added === 1 ? 'It is' : 'They are'} in your open trade with them.${skipped}`
      : `These cards are already in your open trade with ${shownPlayerName.value}.${skipped}`)
  } catch (error: any) {
    showToast(error?.data?.statusMessage ?? 'Could not request these cards.')
  } finally {
    requestingSelection.value = false
  }
}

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
      ? `${entry.name} is already in your open trade with ${shownPlayerName.value}.`
      : `Requested ${entry.name} from ${shownPlayerName.value}. It's in your open trade with them.`)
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

/** With the Commander filter on: build a deck led by this card. */
function newDeckMenuItems(entry: CardpoolEntry): CardMenuItem[] {
  if (cardType.value !== 'Commander' || !entry.canBeCommander || building.value || selectedDeck.value || wantlistOpen.value) return []
  return [{
    key: 'new-deck',
    label: 'Build a deck with it',
    icon: '✦',
    hint: entry.banned ? 'Banned in Commander' : 'Starts deck building',
    disabled: entry.banned,
  }]
}

/**
 * Straight into deck building with this commander. The commander dialog still
 * asks when it already leads a deck, or when it can have a partner.
 */
function startDeckWith(entry: CardpoolEntry) {
  if (entry.banned) return
  // The Commander filter would hide every other card while building.
  clearFilters()
  building.value = { step: 'commander', picks: [entry.id], returnKey: selectedKey.value }
  selectedKey.value = null
  if (existingDecksForPicks.value.length || partnerOptions.value.length) {
    scrollToTop()
    openCommanderDialog()
    return
  }
  createDeckFromPicks()
}

function startEditing(key: string) {
  building.value = { step: 'cards', key }
  selectedKey.value = key
  query.value = ''
  scrollToTop()
}

function endBuilding() {
  const state = building.value
  if (state?.step === 'cards') finishedLegal(state.key)
  building.value = null
  // Filters set while browsing for cards would hide part of the finished deck.
  clearFilters()
  // Cancelling a new deck goes back to where the player was.
  if (state?.step === 'commander') selectedKey.value = state.returnKey
}

// FORGED IN PERFECTION (unlock 'masterpiece'): deck building ended on a legal deck. Its last change
// is saved first; the server checks the deck as saved (server/api/unlocks/masterpiece).
function finishedLegal(key: string) {
  if (!isOwner.value || isUnlockFound('masterpiece') || !deckValidations.value.get(key)?.valid) return
  void (async () => {
    if (saveTimers.has(key)) await saveDeck(key)
    else await savesInFlight.get(key)
    if (saveState[key] === 'error') return
    await $fetch('/api/unlocks/masterpiece', { method: 'POST', body: { commanderNameKey: key } })
  })().catch(() => {})
}

function clearFilters() {
  cardType.value = 'all'
  query.value = ''
  rarity.value = 'all'
  activeColors.value = new Set()
  activeManaValues.value = new Set()
  wantedByOthersOn.value = false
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
  const entry = entriesByKey.value.get(key)
  if (entry?.banned && !picks.includes(key)) {
    showToast(`${entry.name} is banned in Commander: it cannot lead a deck.`)
    return
  }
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
  newDeckName.value = ''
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

// ── Narrow screens: the deck list as a drawer ──────────────────────────────
// Below the large breakpoint the aside leaves the grid and waits off the right
// edge; the tab beside it slides it in over the cards.
const asideOpen = ref(false)
const asideDrawer = ref(false)
let asideQuery: MediaQueryList | null = null

function onAsideQuery() {
  asideDrawer.value = Boolean(asideQuery?.matches)
  if (!asideDrawer.value) asideOpen.value = false
}

function onAsideKey(event: KeyboardEvent) {
  if (event.key === 'Escape') asideOpen.value = false
}

watch(asideOpen, (open) => {
  if (!import.meta.client) return
  if (open) window.addEventListener('keydown', onAsideKey)
  else window.removeEventListener('keydown', onAsideKey)
})

// Picking a deck, or moving on in deck building, shows the cards: the drawer gets out of the way.
watch([selectedKey, () => building.value?.step], () => {
  if (asideDrawer.value) asideOpen.value = false
})

onMounted(() => {
  asideQuery = window.matchMedia('(max-width: 1024px)')
  onAsideQuery()
  asideQuery.addEventListener('change', onAsideQuery)
})

onBeforeUnmount(() => {
  if (!import.meta.client) return
  asideQuery?.removeEventListener('change', onAsideQuery)
  window.removeEventListener('keydown', onAsideKey)
})

const importTitle = computed(() =>
  buildingDeck.value
    ? `Import cards into your cardpool and ${deckDisplayName(buildingDeck.value)}`
    : 'Scan cards with your camera, or import them from Archidekt, Moxfield or a list',
)

// Sticky bars sit below the top menu. The menu wraps on narrower screens, so
// its height is measured instead of assumed.
const stickyTop = ref<number | null>(null)
let stickyObserver: ResizeObserver | null = null

// The toolbar (filters, view switch, mode bars) is pinned too; once it sticks it
// tightens up, and its height tells the list view's card preview where to sit.
const toolbarEl = ref<HTMLElement | null>(null)
const toolbarStuck = ref(false)
const toolbarHeight = ref(0)
let toolbarFrame = 0
let toolbarObserver: ResizeObserver | null = null

function checkToolbar() {
  toolbarFrame = 0
  const element = toolbarEl.value
  if (!element) return
  const top = element.getBoundingClientRect().top
  const pinnedAt = (stickyTop.value ?? 66) + 12
  toolbarStuck.value = top <= pinnedAt + 1 && window.scrollY > 0
}

function scheduleToolbarCheck() {
  if (!toolbarFrame) toolbarFrame = requestAnimationFrame(checkToolbar)
}

onMounted(() => {
  window.addEventListener('scroll', scheduleToolbarCheck, { passive: true })
  checkToolbar()
  if (typeof ResizeObserver === 'undefined' || !toolbarEl.value) return
  toolbarObserver = new ResizeObserver(([entry]) => {
    toolbarHeight.value = Math.ceil(entry?.contentRect.height ?? 0)
  })
  toolbarObserver.observe(toolbarEl.value)
})

onBeforeUnmount(() => {
  if (!import.meta.client) return
  window.removeEventListener('scroll', scheduleToolbarCheck)
  cancelAnimationFrame(toolbarFrame)
  toolbarObserver?.disconnect()
})

const sectionStyle = computed(() => ({
  ...(stickyTop.value ? { '--cardpool-sticky-top': `${stickyTop.value}px` } : {}),
  '--cardpool-toolbar-height': `${toolbarHeight.value}px`,
  '--cardpool-card-scale': String(cardScale.value),
}))

function measureStickyTop() {
  const menu = document.querySelector<HTMLElement>('.top-menu')
  if (!menu) return
  stickyTop.value = Math.ceil(menu.getBoundingClientRect().height)
}

onMounted(() => {
  measureStickyTop()
  window.addEventListener('resize', measureStickyTop)
  if (typeof ResizeObserver === 'undefined') return
  stickyObserver = new ResizeObserver(measureStickyTop)
  const menu = document.querySelector('.top-menu')
  if (menu) stickyObserver.observe(menu)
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
  const base = decorateBaseCard(card)
  const picked = commanderPicks.value.some((entry) => entry.id === card.id)
  const decor: CardTileDecor = picked
    ? { ...base, highlight: 'in-deck', label: 'Commander', accentColor: undefined }
    : withBannedMark(card, { ...base, highlight: null, label: '', accentColor: undefined }, true)
  if (card.banned) return decor
  // A second commander brings its colours along: count for the pair.
  const first = choosingPartner.value ? commanderPicks.value[0] : undefined
  const pair = first && first.id !== card.id ? [first, card] : [card]
  return withDeckCards(decor, countDeckCards.value(pair), poolOwnerLabel.value)
}

/** Decks led by exactly these commanders, copies ("Atraxa (2)") included. */
function findDecksFor(names: string[]) {
  const key = normalizeDeckIdentityKey(names.join(COMMANDER_NAME_JOINER))
  const wanted = names.map(cardNameKey)
  return decks.value.filter((deck) => {
    if (deck.commanderNameKey === key) return true
    const commanderName = deckCommanderName(deck)
    if (wanted.length === 1) return cardNameKey(commanderName) === wanted[0]
    const parts = splitCommanderNames(commanderName).map(cardNameKey)
    return parts.length === wanted.length && wanted.every((name) => parts.includes(name))
  })
}

const pickedCommanderNames = computed(() => commanderPicks.value.map((entry) => entry.name))

/** Decks with cards that the picked commanders already lead: the dialog offers to edit one of them. */
const existingDecksForPicks = computed(() =>
  pickedCommanderNames.value.length ? findDecksFor(pickedCommanderNames.value).filter((deck) => deck.cards.length > 0) : [],
)

/** Name for a new deck when the commander already leads one. */
const newDeckName = ref('')

function confirmCommanders() {
  if (pickedCommanderNames.value.length === 0) return
  // These commanders already lead a deck: ask whether to edit it or start another.
  if (existingDecksForPicks.value.length && !commanderDialogOpen.value) {
    openCommanderDialog()
    return
  }
  createDeckFromPicks()
}

/** Opens an existing deck for editing; picked commanders it lacks go in now. */
function editExistingDeck(key: string) {
  const existing = decks.value.find((deck) => deck.commanderNameKey === key)
  if (!existing) return
  const missing = pickedCommanderNames.value.filter((name) => !existing.cards.some((card) => cardNameKey(card.name) === cardNameKey(name)))
  if (missing.length) updateDeck({ ...existing, cards: [...existing.cards, ...missing.map((name) => ({ name, group: '' }))] })
  startEditing(existing.commanderNameKey)
}

/** A new deck for the picked commanders, beside any deck they already lead ("Atraxa (2)"). */
function createDeckFromPicks() {
  const names = pickedCommanderNames.value
  if (names.length === 0) return
  const name = newDeckName.value.replace(/\s+/g, ' ').trim().slice(0, MAX_DECK_NAME_LENGTH) || undefined
  newDeckName.value = ''

  // An empty entry for these commanders (a played commander without a deck yet) becomes the deck.
  const empty = findDecksFor(names).find((deck) => deck.cards.length === 0)
  if (empty) {
    updateDeck({ ...empty, name: name ?? empty.name, cards: names.map((cardName) => ({ name: cardName, group: '' })) })
    startEditing(empty.commanderNameKey)
    return
  }

  const base = names.join(COMMANDER_NAME_JOINER)
  const taken = (candidate: string) => decks.value.some((deck) => deck.commanderNameKey === normalizeDeckIdentityKey(candidate))
  let commanderName = base
  for (let number = 2; taken(commanderName); number++) commanderName = `${base} (${number})`
  const deck: CardpoolDeck = {
    commanderName,
    commanderNameKey: normalizeDeckIdentityKey(commanderName),
    cards: names.map((cardName) => ({ name: cardName, group: '' })),
    groups: [...DEFAULT_DECK_GROUPS],
    sortKey: 'name',
    commander: base,
    name,
  }
  decks.value = [...decks.value, deck].sort(byDeckName)
  scheduleSave(deck.commanderNameKey)
  startEditing(deck.commanderNameKey)
  if (commanderName !== base) showToast(`Started a new deck for ${base}${name ? `: ${name}` : ''}.`)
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

const buildPoolCards = computed(() => visibleCards.value.filter(withinIdentity).map(withSkin))
const buildSearchPool = computed(() => allEntries.value.filter(withinIdentity))

/** Copies the deck on screen plays, commander included, its Maybeboard not: the size it has in "x / y". */
function countDeckCopies(keys?: Set<string>) {
  let copies = 0
  for (const [key, card] of mainDeckCards.value) {
    if (entriesByKey.value.has(key) && (!keys || keys.has(key))) copies += deckCardQuantity(card)
  }
  return copies
}

/** The "y": the open deck's size, else the cardpool's (also in deck building, which searches the cardpool). */
const filterTotalCount = computed(() => (selectedDeck.value && !building.value ? countDeckCopies() : allEntries.value.length))

/** Hits for the filter bar's "x / y": whatever the filters leave of the list on screen. */
const filterMatchCount = computed(() => {
  if (building.value?.step === 'commander') return commanderChoices.value.length
  if (building.value && buildingDeck.value) return buildPoolCards.value.length
  if (selectedDeck.value) return countDeckCopies(visibleKeys.value)
  return filteredEntries.value.length
})

// LAVA AXE and THE IDIOT SANDWICH (composables/unlocks/useCardSearchUnlocks): the text search, not the wantlist's.
useCardSearchUnlocks(query, () => (wantlistOpen.value ? null : isOwner.value ? 'own' : 'other'))

// DIRECTIVE? (server/api/unlocks/walle): the player's own cardpool (not a deck, the builder or the
// wantlist) filtered down to no card at all, with at least one filter set.
let directiveSent = false
const filtersSet = computed(() => Boolean(query.value.trim()) || activeColors.value.size > 0 || activeManaValues.value.size > 0
  || rarity.value !== 'all' || cardType.value !== 'all' || wantedByOthersOn.value)
watch(() => isOwner.value && !wantlistOpen.value && !selectedDeck.value && !building.value
  && allEntries.value.length > 0 && filtersSet.value && filteredEntries.value.length === 0, (empty) => {
  if (!empty || directiveSent || isUnlockFound('walle')) return
  directiveSent = true
  void $fetch('/api/unlocks/walle', { method: 'POST' }).catch(() => { directiveSent = false })
})

function decorateBuildCard(card: CardpoolEntry): CardTileDecor {
  const base = decorateDeckCard(card)
  const inDeck = buildingDeckCards.value.get(card.id)
  // A banned card says so on its own chip.
  if (!inDeck) return { ...base, highlight: null, label: base.blocked && !card.banned ? 'No slot left' : '', accentColor: undefined }
  const maybe = inDeck.group === MAYBEBOARD_GROUP
  const copies = deckCardQuantity(inDeck)
  return {
    ...base,
    highlight: maybe ? 'maybe' : 'in-deck',
    label: maybe ? 'Maybe' : copies > 1 ? `In deck · ${copies}×` : 'In deck',
    title: `${base.title}\n${!maybe ? 'Click to remove it from the deck' : base.blocked ? 'On the Maybeboard' : 'Click to move it into the deck'}`,
    accentColor: maybe ? undefined : deckColors.value.get(buildingDeck.value!.commanderNameKey),
  }
}

/** The cards on screen as the list view shows them (a selected deck has its own groups). */
const listGroups = computed(() => {
  if (building.value?.step === 'commander') return groupEntriesByType(commanderChoices.value, decorateCommanderChoice)
  if (buildingDeck.value) return groupEntriesByType(buildPoolCards.value, decorateBuildCard)
  return groupEntriesByType(poolCards.value, decorateCard)
})

/** A click adds the card; a card already in the deck (not just its Maybeboard) comes out again. */
// ── Deck building by drag and drop ───────────────────────────────────────────
// A cardpool card dragged onto the deck list (CardpoolDeckBuilder) is added there;
// a deck row dragged back over the cardpool is removed here.

function onPoolDragStart(event: DragEvent) {
  const key = (event.target as Element | null)?.closest?.('[data-card-key]')?.getAttribute('data-card-key')
  if (!key || !event.dataTransfer) return
  event.dataTransfer.effectAllowed = 'copy'
  event.dataTransfer.setData(DRAG_POOL_CARD, key)
}

const poolDropActive = ref(false)

function isDeckDrag(event: DragEvent) {
  return Boolean(buildingDeck.value && event.dataTransfer?.types.includes(DRAG_DECK_CARD))
}

function onPoolDragOver(event: DragEvent) {
  if (!isDeckDrag(event)) return
  event.preventDefault()
  event.dataTransfer!.dropEffect = 'move'
  poolDropActive.value = true
}

function onPoolDragLeave(event: DragEvent) {
  const related = event.relatedTarget as Node | null
  if (related && (event.currentTarget as Node).contains(related)) return
  poolDropActive.value = false
}

function onPoolDrop(event: DragEvent) {
  poolDropActive.value = false
  if (!isDeckDrag(event)) return
  event.preventDefault()
  const key = event.dataTransfer!.getData(DRAG_DECK_CARD)
  if (key) removeFromBuildingDeck(key)
}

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
  if (!inDeck && isIrregularCard(entry)) {
    showToast(`${entry.name} is pending: an admin has to confirm it before it can go into a deck.`)
    return
  }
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
  changeDeck({ ...deck, cards })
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

function updateDeck(next: CardpoolDeck) {
  // A card that went to the Maybeboard is no longer part of a combo.
  const changed = { ...next, cards: normalizeDeckCombos(next.cards) }
  decks.value = decks.value.map((deck) => (deck.commanderNameKey === changed.commanderNameKey ? changed : deck))
  scheduleSave(changed.commanderNameKey)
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
      name: deck.name ?? '',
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
    props.deckSaved?.()
  } catch {
    saveState[key] = 'error'
  } finally {
    if (savesInFlight.get(key) === settled) savesInFlight.delete(key)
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
    name: source.name ? `${source.name} (copy)`.slice(0, MAX_DECK_NAME_LENGTH) : undefined,
  }
  decks.value = [...decks.value, copy].sort(byDeckName)
  scheduleSave(copy.commanderNameKey)
  selectedKey.value = copy.commanderNameKey
  showToast(`Copied ${deckDisplayName(source)} to ${deckDisplayName(copy)}.`)
}

const deletingKey = ref<string | null>(null)
const { askConfirm, askConfirmWithCheckbox } = useConfirmDialog()

async function deleteDeck(key: string) {
  const deck = decks.value.find((entry) => entry.commanderNameKey === key)
  if (!deck || deletingKey.value) return
  const confirmed = await askConfirm({
    title: `Delete the deck ${deckDisplayName(deck)}?`,
    message: 'Its cards stay in your cardpool.',
    confirmLabel: 'Delete deck',
  })
  // The deck may have gone, or another delete started, while the question was open.
  if (!confirmed || deletingKey.value || !decks.value.some((entry) => entry.commanderNameKey === key)) return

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
        ? { ...entry, cards: [], groups: [...DEFAULT_DECK_GROUPS], sortKey: 'name', color: undefined, commander: undefined, name: undefined }
        : entry))
    }
    showToast(decks.value.some((entry) => entry.commanderNameKey === key)
      ? `Emptied ${deckDisplayName(deck)}. It stays in your deck list because your games or its Archidekt link refer to it.`
      : `Deleted ${deckDisplayName(deck)}.`)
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
  { key: 'rename', label: 'Rename deck…', icon: '✎' },
  { key: 'copy', label: 'Copy deck', icon: '⧉' },
  { key: 'export', label: 'Export deck (CSV)', icon: '⇩' },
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
  else if (action === 'rename') openDeckRename(key)
  else if (action === 'copy') copyDeck(key)
  else if (action === 'export') {
    const deck = decks.value.find((entry) => entry.commanderNameKey === key)
    if (deck) exportDeckCsv(deck)
  }
  else if (action === 'delete') void deleteDeck(key)
}

// Unsaved changes are sent right away when the panel goes away.
onBeforeUnmount(() => {
  for (const key of [...saveTimers.keys()]) void saveDeck(key)
})

/** Sends every queued deck change and waits for all saves underway. */
async function flushDeckSaves() {
  await Promise.all([...saveTimers.keys()].map((key) => saveDeck(key)))
  await Promise.all([...savesInFlight.values()])
}

// ── Export (comma separated) ─────────────────────────────────────────────────

function downloadCsv(fileName: string, csv: string) {
  // A byte order mark, so spreadsheet apps read the card names as UTF-8.
  const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const printingSet = (entry: CardpoolEntry | undefined) => (entry?.setCode ?? entry?.printing?.set ?? '').toUpperCase()

/** The deck open on screen (being built or selected), else the whole cardpool. */
const exportDeck = computed(() => buildingDeck.value ?? selectedDeck.value)

function exportCurrent() {
  if (exportDeck.value) exportDeckCsv(exportDeck.value)
  else exportCardpoolCsv()
}

function exportCardpoolCsv() {
  const rows = sortCardpool(allEntries.value, 'name')
    // Free basic lands only count when the player owns real copies.
    .filter((entry) => entry.quantity > 0)
    .map((entry) => [entry.quantity, entry.name, printingSet(entry), entry.printing?.collectorNumber ?? ''])
  downloadCsv(`${fileSlug(props.playerName)}-cardpool.csv`, toCsv(['Count', 'Name', 'Edition', 'Collector Number'], rows))
  showToast(`Exported ${rows.length} cards.`)
}

function exportDeckCsv(deck: CardpoolDeck) {
  const rows = deck.cards
    .map((card) => {
      const entry = entriesByKey.value.get(cardNameKey(card.name))
      const group = resolveDeckCardGroup(card, deck, entry?.typeLine)
      return { card, entry, group }
    })
    // The commander first, the Maybeboard last, the rest by group order.
    .sort((left, right) => deck.groups.indexOf(left.group) - deck.groups.indexOf(right.group) || left.card.name.localeCompare(right.card.name))
    .map(({ card, entry, group }) => [deckCardQuantity(card), entry?.name ?? card.name, printingSet(entry), entry?.printing?.collectorNumber ?? '', group])
  downloadCsv(`${fileSlug(deckDisplayName(deck))}.csv`, toCsv(['Count', 'Name', 'Edition', 'Collector Number', 'Group'], rows))
  showToast(`Exported ${deckDisplayName(deck)}.`)
}

// ── Import: choose between the camera scanner and a pasted list ─────────────

const importChooserOpen = ref(false)
const importChoiceCamera = ref<HTMLButtonElement | null>(null)
const {
  access: cameraAccess,
  requesting: cameraRequesting,
  hint: cameraHint,
  refresh: refreshCameraAccess,
} = useCameraAccess()
const { openCardImport, completed: importsCompleted } = useCardImport()
const { askCardSource } = useCardSourcePrompt()

// The scanner runs app-wide (ScannerImportHost): reload once it added cards.
watch(importsCompleted, () => {
  if (isOwner.value) emit('refresh')
})

function openImportChooser() {
  hidePreview()
  importChooserOpen.value = true
  refreshCameraAccess()
  // Focus inside the dialog, so Escape closes it.
  nextTick(() => importChoiceCamera.value?.focus())
}

async function chooseCameraImport() {
  const deck = buildingDeck.value
  // The server adds to the saved deck: everything changed here has to be there first.
  if (deck) await flushDeckSaves()
  const opened = await openCardImport(deck ? { deck: { commanderName: deck.commanderName, label: deckDisplayName(deck) } } : {})
  if (opened) importChooserOpen.value = false
}

/** A list into the cardpool; while building a deck, a deck import into that deck. */
function chooseTextImport() {
  importChooserOpen.value = false
  const deck = buildingDeck.value
  if (deck) openDeckImport(deck)
  else openImport()
}

// ── Import into the cardpool (Archidekt, Moxfield, pasted list) ──────────────

const importDialog = reactive({ open: false, source: '', busy: false, error: '' })
const importInput = ref<HTMLTextAreaElement | null>(null)

function openImport() {
  hidePreview()
  Object.assign(importDialog, { open: true, busy: false, error: '' })
  nextTick(() => importInput.value?.focus())
}

function closeImport() {
  if (!importDialog.busy) importDialog.open = false
}

async function runImport() {
  const source = importDialog.source.trim()
  if (!source || importDialog.busy) return
  importDialog.busy = true
  importDialog.error = ''
  try {
    // Every card added says where it came from.
    const from = await askCardSource({ context: 'Cardpool' })
    if (!from) return
    const result = await $fetch<{
      cards: number
      added: number
      skippedMaybe: number
      name?: string
      initial?: { boostersAdded: number, boosters: number, finalized: boolean, overshoot: number }
      eventSet?: { boostersAdded: number, boosters: number }
      banned?: Array<{ name: string, set: string, quantity: number }>
    }>(
      `/api/players/${encodeURIComponent(props.playerName)}/cardpool/import`,
      { method: 'POST', body: { source, from } },
    )
    importDialog.open = false
    importDialog.source = ''
    const what = from.kind === 'irregular'
      ? `Added ${result.added} irregular card${result.added === 1 ? '' : 's'}. An admin has to confirm them before they can go into a deck`
      : from.kind === 'draft'
        ? `Added ${result.added} Event-Set card${result.added === 1 ? '' : 's'}${result.eventSet ? ` (booster ${result.eventSet.boostersAdded} of ${result.eventSet.boosters})` : ''}. They stay pending until an admin confirms them`
        : `Added ${result.added} card${result.added === 1 ? '' : 's'} to your cardpool`
    const initial = result.initial
    const booster = initial
      ? ` Booster ${initial.boostersAdded} of ${initial.boosters}${initial.finalized ? ': your starting set is complete' : `, ${Math.max(0, initial.boosters - initial.boostersAdded)} left`}.${initial.overshoot ? ` ${initial.overshoot} past your display's card count wait for an admin.` : ''}`
      : ''
    // Cards printed in a banned set were recognised, but are illegal: the server added none of them.
    const banned = result.banned?.length
      ? ` Banned, not added: ${result.banned.map((card) => `${card.quantity > 1 ? `${card.quantity}× ` : ''}${card.name} (${card.set.toUpperCase()})`).join(', ')}.`
      : ''
    showToast(`${what}.${booster}${result.skippedMaybe ? ` ${result.skippedMaybe} Maybeboard or sideboard card${result.skippedMaybe === 1 ? ' was' : 's were'} skipped.` : ''}${banned}`)
    emit('refresh')
  } catch (error: any) {
    importDialog.error = error?.data?.statusMessage ?? error?.statusMessage ?? 'Could not import these cards.'
  } finally {
    importDialog.busy = false
  }
}

// ── New deck: pick a commander, or import a deck ─────────────────────────────

const newDeckChooserOpen = ref(false)
const newDeckChoicePick = ref<HTMLButtonElement | null>(null)

function openNewDeckChooser() {
  hidePreview()
  newDeckChooserOpen.value = true
  nextTick(() => newDeckChoicePick.value?.focus())
}

function chooseCommanderPick() {
  newDeckChooserOpen.value = false
  startNewDeck()
}

function chooseDeckImport() {
  newDeckChooserOpen.value = false
  openDeckImport()
}

// ── Deck import (Archidekt, Moxfield): a new deck, or into the deck being built ─
// The commander has to be in the cardpool. Cards in the cardpool go in as they
// are; missing ones are listed, and go in as irregular cards only if the
// player accepts them (they are left out otherwise).

const deckImport = reactive({
  open: false,
  step: 'source' as 'source' | 'missing',
  source: '',
  busy: false,
  error: '',
  /** The deck imported into; '' for a new deck. */
  commanderName: '',
  label: '',
  check: null as ExternalDeckCheck | null,
  accept: new Set<string>(),
})
const deckImportInput = ref<HTMLTextAreaElement | null>(null)

function openDeckImport(deck?: CardpoolDeck) {
  hidePreview()
  Object.assign(deckImport, {
    open: true,
    step: 'source',
    busy: false,
    error: '',
    commanderName: deck?.commanderName ?? '',
    label: deck ? deckDisplayName(deck) : '',
    check: null,
    accept: new Set<string>(),
  })
  nextTick(() => deckImportInput.value?.focus())
}

function closeDeckImport() {
  if (!deckImport.busy) deckImport.open = false
}

function toggleDeckImportCard(name: string) {
  const accept = new Set(deckImport.accept)
  if (accept.has(name)) accept.delete(name)
  else accept.add(name)
  deckImport.accept = accept
}

function setAllDeckImportCards(on: boolean) {
  deckImport.accept = new Set(on ? deckImport.check?.missing.map((card) => card.name) ?? [] : [])
}

async function requestDeckImport(commit: boolean) {
  const source = deckImport.source.trim()
  if (!source) return null
  // The server adds to the saved deck: everything changed here has to be there first.
  if (deckImport.commanderName) await flushDeckSaves()
  return await $fetch<ExternalDeckResult>(`/api/players/${encodeURIComponent(props.playerName)}/decklists/external`, {
    method: 'POST',
    body: {
      source,
      commit,
      ...(deckImport.commanderName ? { commanderName: deckImport.commanderName } : {}),
      ...(commit ? { accept: [...deckImport.accept] } : {}),
    },
  })
}

/** Step 1: check the list. Every card in the cardpool: import right away; else list the missing ones. */
async function checkDeckImport() {
  if (deckImport.busy || !deckImport.source.trim()) return
  deckImport.busy = true
  deckImport.error = ''
  try {
    const result = await requestDeckImport(false)
    if (!result) return
    deckImport.check = result.check
    if (result.check.missing.length) {
      deckImport.accept = new Set(result.check.missing.map((card) => card.name))
      deckImport.step = 'missing'
      return
    }
    await finishDeckImport(await requestDeckImport(true))
  } catch (error: any) {
    deckImport.error = error?.data?.statusMessage ?? error?.statusMessage ?? 'Could not import this deck.'
  } finally {
    deckImport.busy = false
  }
}

/** Step 2: import, with the missing cards the player accepted as irregular. */
async function commitDeckImport() {
  if (deckImport.busy) return
  deckImport.busy = true
  deckImport.error = ''
  try {
    await finishDeckImport(await requestDeckImport(true))
  } catch (error: any) {
    deckImport.error = error?.data?.statusMessage ?? error?.statusMessage ?? 'Could not import this deck.'
  } finally {
    deckImport.busy = false
  }
}

async function finishDeckImport(result: ExternalDeckResult | null) {
  if (!result?.deck) return
  const deck = result.deck
  deckImport.open = false
  deckImport.source = ''
  saveState[deck.commanderNameKey] = 'saved'
  decks.value = [...decks.value.filter((entry) => entry.commanderNameKey !== deck.commanderNameKey), deck].sort(byDeckName)
  startEditing(deck.commanderNameKey)
  const parts = [`Imported ${deckDisplayName(deck)}.`]
  if (result.added) parts.push(`${result.added} irregular card${result.added === 1 ? '' : 's'} added; ${result.added === 1 ? 'it waits' : 'they wait'} for an admin.`)
  if (result.dropped) parts.push(`${result.dropped} card${result.dropped === 1 ? '' : 's'} left out.`)
  showToast(parts.join(' '))
  emit('refresh')
}

// ── Retiring a deck's commander ─────────────────────────────────────────────

const deckRetiring = ref<string | null>(null)

/** A retired commander is no longer played or matched; the deck itself stays. */
async function setDeckRetired(key: string, retired: boolean) {
  const deck = decks.value.find((entry) => entry.commanderNameKey === key)
  if (!deck || deckRetiring.value) return
  deckRetiring.value = key
  try {
    await $fetch('/api/commander-retirement', {
      method: 'PUT',
      body: { playerName: props.playerName, commanderName: deck.commanderName, retired },
    })
    decks.value = decks.value.map((entry) => (entry.commanderNameKey === key ? { ...entry, retired } : entry))
    showToast(retired ? `${deckDisplayName(deck)} is retired.` : `${deckDisplayName(deck)} is back in play.`)
    props.deckSaved?.()
  } catch (error: any) {
    showToast(error?.data?.statusMessage ?? 'Could not update the retirement.')
  } finally {
    deckRetiring.value = null
  }
}

// ── Renaming a deck (its own name, not its commander) ───────────────────────

const deckRename = reactive({ key: null as string | null, value: '' })
const deckRenameInput = ref<HTMLInputElement | null>(null)
const deckRenameDeck = computed(() => decks.value.find((deck) => deck.commanderNameKey === deckRename.key) ?? null)

function openDeckRename(key: string) {
  const deck = decks.value.find((entry) => entry.commanderNameKey === key)
  if (!deck) return
  hidePreview()
  deckRename.key = key
  deckRename.value = deck.name ?? ''
  nextTick(() => deckRenameInput.value?.select())
}

function runDeckRename() {
  const deck = deckRenameDeck.value
  deckRename.key = null
  if (!deck) return
  const name = deckRename.value.replace(/\s+/g, ' ').trim().slice(0, MAX_DECK_NAME_LENGTH) || undefined
  if (name === deck.name) return
  updateDeck({ ...deck, name })
  decks.value = [...decks.value].sort(byDeckName)
  showToast(name ? `Renamed the deck to ${name}.` : `The deck is called ${deck.commanderName} again.`)
}

// ── Fixing a card name (typos Scryfall cannot find) ──────────────────────────

const removeDialog = reactive({ key: null as string | null, name: '', owned: 0, quantity: 1, busy: false, error: '' })
const renameDialog = reactive({ key: null as string | null, from: '', to: '', busy: false, error: '', suggestions: [] as string[] })
const renameInput = ref<HTMLInputElement | null>(null)
useScrollLock(() => (commanderDialogOpen.value && commanderPicks.value.length > 0) || importChooserOpen.value || newDeckChooserOpen.value || importDialog.open || deckImport.open || Boolean(renameDialog.key) || Boolean(removeDialog.key) || Boolean(deckRename.key))
let suggestTimer: ReturnType<typeof setTimeout> | undefined
let suggestRequest = 0

function openRename(entry: CardpoolEntry) {
  hidePreview()
  Object.assign(renameDialog, { key: entry.id, from: entry.name, to: entry.name, busy: false, error: '', suggestions: [] })
  nextTick(() => renameInput.value?.select())
}

function closeRename() {
  if (!renameDialog.busy) renameDialog.key = null
}

watch(() => renameDialog.to, (value) => {
  clearTimeout(suggestTimer)
  const query = value.trim()
  if (!renameDialog.key || query.length < 2 || query === renameDialog.from) {
    renameDialog.suggestions = []
    return
  }
  suggestTimer = setTimeout(async () => {
    const request = ++suggestRequest
    const result = await $fetch<{ names: string[] }>('/api/card-catalog/autocomplete', { query: { q: query } }).catch(() => ({ names: [] }))
    if (request === suggestRequest && renameDialog.key) {
      renameDialog.suggestions = result.names.filter((name) => cardNameKey(name) !== cardNameKey(query)).slice(0, 8)
    }
  }, 250)
})

async function runRename() {
  const to = renameDialog.to.trim()
  if (!renameDialog.key || !to || renameDialog.busy) return
  if (cardNameKey(to) === cardNameKey(renameDialog.from)) {
    renameDialog.error = 'That is the name it has already.'
    return
  }
  renameDialog.busy = true
  renameDialog.error = ''
  try {
    // Decks holding the card are renamed on the server: send local changes first.
    await flushDeckSaves()
    const result = await $fetch<{ name: string }>(`/api/players/${encodeURIComponent(props.playerName)}/cardpool/rename`, {
      method: 'PUT',
      body: { from: renameDialog.from, to },
    })
    showToast(`Renamed ${renameDialog.from} to ${result.name}.`)
    renameDialog.key = null
    emit('refresh')
  } catch (error: any) {
    renameDialog.error = error?.data?.statusMessage ?? 'Could not rename this card.'
  } finally {
    renameDialog.busy = false
  }
}

onBeforeUnmount(() => clearTimeout(suggestTimer))

// ── Removing cards from the cardpool (admins are informed) ──────────────────

const removeEntry = computed(() => (removeDialog.key ? entriesByKey.value.get(removeDialog.key) ?? null : null))

/** Decks the card leaves when its last copy goes: by the names they show. */
const removeLeavesDecks = computed(() => {
  const key = removeDialog.key
  if (!key || removeDialog.quantity < removeDialog.owned) return []
  const cardUsage = usage.value.get(key)
  const names = new Set([...(cardUsage?.decks ?? []), ...(cardUsage?.maybeboards ?? [])])
  return decks.value
    .filter((deck) => names.has(deck.commanderName) || cardNameKey(deck.commander ?? '') === key)
    .map(deckDisplayName)
})

function openRemove(entry: CardpoolEntry) {
  hidePreview()
  Object.assign(removeDialog, { key: entry.id, name: entry.name, owned: entry.quantity, quantity: 1, busy: false, error: '' })
}

function closeRemove() {
  if (!removeDialog.busy) removeDialog.key = null
}

async function runRemove() {
  const quantity = Math.floor(Number(removeDialog.quantity))
  if (!removeDialog.key || removeDialog.busy) return
  if (!(quantity >= 1 && quantity <= removeDialog.owned)) {
    removeDialog.error = `Choose between 1 and ${removeDialog.owned} cop${removeDialog.owned === 1 ? 'y' : 'ies'}.`
    return
  }
  removeDialog.busy = true
  removeDialog.error = ''
  try {
    // The server takes the card out of decks when its last copy goes: send local deck changes first.
    await flushDeckSaves()
    const result = await $fetch<{ name: string, removed: number, decks: string[] }>(
      `/api/players/${encodeURIComponent(props.playerName)}/cardpool/remove`,
      { method: 'POST', body: { cardName: removeDialog.name, quantity } },
    )
    const copies = result.removed === 1 ? result.name : `${result.removed} copies of ${result.name}`
    const left = result.decks.length ? ` It left ${result.decks.length === 1 ? '1 deck' : `${result.decks.length} decks`}.` : ''
    showToast(`Removed ${copies} from your cardpool.${left}`)
    removeDialog.key = null
    emit('refresh')
  } catch (error: any) {
    removeDialog.error = error?.data?.statusMessage ?? 'Could not remove this card.'
  } finally {
    removeDialog.busy = false
  }
}
</script>

<style lang="scss" scoped>
// The top menu is sticky. --cardpool-sticky-top is measured at runtime (see
// measureStickyTop); the fallback is its usual desktop height.
$menu-bottom: var(--cardpool-sticky-top, 66px);
$cardpool-sticky-top: calc(#{$menu-bottom} + #{$spacing-3});

// The card manager breaks out of the page column: it takes most of the
// viewport on wide screens and all of it on phones.
$cardpool-half-max: 1040px;

.cardpool {
  --cardpool-gutter: #{$spacing-8};
  // On desktop the players rail lies over the window's right edge (PlayersWidget):
  // both sides keep clear of it, so the manager stays centred.
  --cardpool-side: max(var(--cardpool-gutter), calc(var(--players-rail-width, 0px) + #{$spacing-3}));

  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: $spacing-6;
  width: min(calc(100vw - 2 * var(--cardpool-side)), #{2 * $cardpool-half-max});
  margin-left: calc(50% - min(50vw - var(--cardpool-side), #{$cardpool-half-max}));

  &--with-decks {
    grid-template-columns: minmax(0, 1fr) 280px;
  }

  &__main {
    display: flex;
    flex-direction: column;
    gap: $spacing-4;
    min-width: 0;
    border-radius: $border-radius-sm;
    transition: box-shadow 0.12s, background-color 0.12s;

    // A deck card is dragged over the cardpool: dropping it takes it out of the deck.
    &--drop {
      background: rgba($color-danger, 0.05);
      box-shadow: 0 0 0 2px rgba($color-danger, 0.55);
    }
  }

  // Filters, view switch and the mode bars: pinned under the top menu.
  &__toolbar {
    position: sticky;
    top: $cardpool-sticky-top;
    z-index: 6;
    display: flex;
    flex-direction: column;
    gap: $spacing-2;
    // Folded, the filters leave only a button at the right: the cards beside it stay clickable.
    pointer-events: none;

    > :not(.filters) {
      pointer-events: auto;
    }
  }

  &__list--pickable :deep(.card-list__row) {
    cursor: pointer;
  }

  &__list--pickable :deep(.card-list__row--blocked) {
    cursor: not-allowed;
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

      &.is-accent {
        color: $color-accent;
      }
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
    // The card size of the filter bar sets the narrowest a tile may get; tiles stretch to fill each row.
    grid-template-columns: repeat(auto-fill, minmax(min(100%, calc(160px * var(--cardpool-card-scale, 1))), 1fr));
    gap: $spacing-3;
    list-style: none;

    // Deck building: a click picks the card.
    &--pickable :deep(.card-tile) {
      cursor: pointer;
    }

    &--pickable :deep(.card-tile--blocked) {
      cursor: not-allowed;
    }
  }
}

// Deck building instructions, above the cards.
.cardpool-build-bar {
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

// Narrow screens: the deck list is a drawer waiting off the right edge. The tab
// on the edge slides it in over the cards; the tab or a click outside closes it.
$aside-drawer-width: 86vw;
$aside-drawer-speed: 280ms;

.cardpool__aside-backdrop,
.cardpool-aside-toggle {
  display: none;
}

@media (max-width: $breakpoint-lg) {
  .cardpool--with-decks {
    grid-template-columns: minmax(0, 1fr);
  }

  .cardpool__aside {
    position: fixed;
    top: 0;
    right: 0;
    bottom: 0;
    z-index: 1100;
    width: $aside-drawer-width;
    max-height: none;
    padding: $spacing-4 $spacing-3;
    overflow-y: auto;
    overscroll-behavior: contain;
    border-left: 1px solid rgba($color-accent, 0.45);
    background: rgba(10, 9, 8, 0.78);
    backdrop-filter: blur(16px) saturate(1.2);
    -webkit-backdrop-filter: blur(16px) saturate(1.2);
    box-shadow: -24px 0 48px -12px rgba(0, 0, 0, 0.85);
    transform: translateX(100vw);
    visibility: hidden;
    transition:
      transform $aside-drawer-speed ease,
      visibility 0s linear $aside-drawer-speed;

    &--open {
      transform: none;
      visibility: visible;
      transition: transform $aside-drawer-speed ease;
    }
  }

  .cardpool__aside-backdrop {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 1099;
    background: rgba(3, 3, 3, 0.45);
    backdrop-filter: blur(4px);
    -webkit-backdrop-filter: blur(4px);
    opacity: 0;
    pointer-events: none;
    transition: opacity $aside-drawer-speed ease;

    &--open {
      opacity: 1;
      pointer-events: auto;
    }
  }

  // The tab rides on the drawer's left edge: at the screen edge while closed,
  // carried in with the drawer while open.
  .cardpool-aside-toggle {
    position: fixed;
    top: 50%;
    right: 0;
    z-index: 1101;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: $spacing-2;
    padding: $spacing-3 6px;
    border: 1px solid $color-accent;
    border-right: 0;
    background: rgba(10, 9, 8, 0.9);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    color: $color-accent;
    box-shadow: -6px 0 18px -6px rgba(0, 0, 0, 0.9), 0 0 14px -4px rgba($color-accent, 0.5);
    cursor: pointer;
    transform: translateY(-50%);
    transition:
      right $aside-drawer-speed ease,
      background $transition-fast;

    svg {
      width: 16px;
      height: 16px;
      transition: transform $aside-drawer-speed ease;
    }

    &:hover,
    &:focus-visible {
      background: rgba($color-accent, 0.18);
    }

    &--open {
      right: $aside-drawer-width;

      svg {
        transform: rotate(180deg);
      }
    }
  }

  .cardpool-aside-toggle__label {
    @include ui-label(0.62rem);
    letter-spacing: 0.18em;
    writing-mode: vertical-rl;
    transform: rotate(180deg);
  }
}

@media (max-width: $breakpoint-lg) and (prefers-reduced-motion: reduce) {
  .cardpool__aside,
  .cardpool__aside-backdrop,
  .cardpool-aside-toggle,
  .cardpool-aside-toggle svg {
    transition: none;
  }
}

// Trade picking: a gilt banner pinned under the top menu, so the way back to
// the trade is always in view.
.cardpool-trade-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-3 $spacing-4;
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

// Cards picked in someone else's cardpool, waiting to be requested together.
.cardpool-select-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-2 $spacing-4;
  padding: $spacing-2 $spacing-3;
  border: 1px solid rgba($color-accent, 0.55);
  border-left: 4px solid $color-accent;
  background:
    linear-gradient(90deg, rgba($color-accent, 0.2), rgba($color-accent, 0.05) 60%),
    #100d0a;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.7), 0 14px 28px -12px rgba(0, 0, 0, 0.95);
  animation: cardpool-trade-bar-in 200ms ease-out;
}

.cardpool-select-bar__count {
  display: grid;
  flex: none;
  place-items: center;
  min-width: 34px;
  height: 34px;
  padding: 0 6px;
  border-radius: $border-radius-full;
  background: $color-accent;
  color: $color-text-inverse;
  font-family: $font-family-ui;
  font-weight: $font-weight-bold;
}

.cardpool-select-bar__text {
  display: flex;
  flex: 1 1 220px;
  flex-direction: column;
  font-size: $font-size-sm;
  color: $color-text-muted;

  strong {
    color: $color-text;
    font-family: $font-family-ui;
  }
}

.cardpool-select-bar__clear {
  padding: 8px 14px;
  border: 1px solid $border-color-strong;
  background: transparent;
  color: $color-text-muted;
  @include ui-label(0.66rem);
  cursor: pointer;

  &:hover:not(:disabled) {
    border-color: $color-accent;
    color: $color-accent;
  }
}

.cardpool-select-bar__button {
  padding: 9px 18px;
  border: 1px solid $color-accent;
  background: $color-accent;
  color: $color-text-inverse;
  @include ui-label(0.7rem);
  cursor: pointer;

  &:hover:not(:disabled),
  &:focus-visible {
    background: $color-accent-light;
  }

  &:disabled {
    opacity: 0.6;
    cursor: progress;
  }
}

// Card size: a small card, a gilt slider, a big card. Only in the card view.
.cardpool-card-size {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 31px;
  padding: 0 10px;
  border: 1px solid rgba($color-accent, 0.3);
  background: rgba(3, 3, 3, 0.85);
  color: $color-text-muted;
  cursor: pointer;

  &:hover,
  &:focus-within {
    color: $color-accent;
  }

  &__icon {
    flex-shrink: 0;
    width: 16px;
    height: 16px;

    &--small {
      width: 13px;
      height: 13px;
    }
  }

  &__range {
    width: 96px;
    height: 16px;
    margin: 0;
    background: transparent;
    cursor: pointer;
    appearance: none;

    &:focus {
      outline: none;
    }

    &:disabled {
      cursor: not-allowed;
      opacity: 0.5;
    }

    &::-webkit-slider-runnable-track {
      height: 2px;
      background: rgba($color-accent, 0.35);
    }

    &::-moz-range-track {
      height: 2px;
      background: rgba($color-accent, 0.35);
    }

    // A gilt diamond, like the legends of the filter bar.
    &::-webkit-slider-thumb {
      width: 10px;
      height: 10px;
      margin-top: -4px;
      border: 0;
      background: $color-accent;
      transform: rotate(45deg);
      appearance: none;
    }

    &::-moz-range-thumb {
      width: 10px;
      height: 10px;
      border: 0;
      border-radius: 0;
      background: $color-accent;
      transform: rotate(45deg);
    }

    &:focus-visible::-webkit-slider-thumb {
      box-shadow: 0 0 0 3px rgba($color-accent, 0.3);
    }

    &:focus-visible::-moz-range-thumb {
      box-shadow: 0 0 0 3px rgba($color-accent, 0.3);
    }
  }
}

// Cards / List switch and the Import / Export buttons, at the end of the filter row.
.cardpool-view-toggle {
  display: inline-flex;
  border: 1px solid rgba($color-accent, 0.3);

  &__button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 7px 12px;
    border: 0;
    background: rgba(3, 3, 3, 0.85);
    color: $color-text-muted;
    @include ui-label(0.62rem);
    letter-spacing: 0.14em;
    cursor: pointer;

    & + & {
      border-left: 1px solid rgba($color-accent, 0.3);
    }

    svg {
      width: 15px;
      height: 15px;
    }

    &:hover {
      color: $color-text;
    }

    &--active {
      background: rgba($color-accent, 0.16);
      color: $color-accent;
    }
  }
}

.cardpool-action {
  padding: 7px 12px;
  border: 1px solid rgba($color-accent, 0.3);
  background: rgba(3, 3, 3, 0.85);
  color: $color-text-muted;
  @include ui-label(0.62rem);
  letter-spacing: 0.14em;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    border-color: $color-accent;
    color: $color-accent;
  }

  // Import: the main way cards get in, so it is the one gilt button.
  &--primary {
    @include button-minor(0.62rem);
    letter-spacing: 0.14em;
  }
}

// Phones: Import above the filters, full width. Hidden on larger screens, where
// it sits in the filter bar.
.cardpool-import-wide {
  @include button-minor(0.72rem);
  display: none;
  align-items: center;
  justify-content: center;
  gap: $spacing-2;
  width: 100%;
  padding: 12px $spacing-4;
  letter-spacing: 0.16em;

  svg {
    width: 16px;
    height: 16px;
  }
}

@media (max-width: $breakpoint-md) {
  .cardpool-import-wide {
    display: flex;
  }

  .cardpool-action--import {
    display: none;
  }
}

@media (max-width: $breakpoint-sm) {
  .cardpool-import-wide {
    width: auto;
    margin-inline: $spacing-3;
  }
}

// Import and rename dialogs: teleported, centered over the dimmed page.
.cardpool-modal {
  position: fixed;
  inset: 0;
  z-index: 10001;
  display: grid;
  place-items: center;
  padding: $spacing-6;
  overflow-y: auto;
  background: rgba(3, 3, 3, 0.78);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);

  &__panel {
    display: flex;
    flex-direction: column;
    gap: $spacing-3;
    width: min(640px, 100%);
    padding: $spacing-6;
    border: 1px solid rgba($color-accent, 0.35);
    background:
      radial-gradient(120% 60% at 50% 0%, rgba($color-accent, 0.07), transparent 60%),
      linear-gradient(180deg, #14110e, #0a0908 50%);
    box-shadow: 0 2rem 5rem rgba(0, 0, 0, 0.7), inset 0 0 0 4px rgba(10, 9, 8, 0.9), inset 0 0 0 5px rgba($color-accent, 0.12);

    &--narrow {
      width: min(460px, 100%);
    }
  }

  &__eyebrow {
    @include ui-label(0.66rem);
    letter-spacing: 0.26em;
    color: $color-accent;
  }

  &__title {
    margin-top: -$spacing-2;
    font-size: $font-size-2xl;
  }

  &__text {
    font-size: $font-size-sm;
    color: $color-text-muted;

    strong {
      color: $color-text;
    }
  }

  &__input {
    width: 100%;
    padding: 9px 12px;
    border: 1px solid rgba($color-accent, 0.3);
    background: rgba(3, 3, 3, 0.85);
    color: $color-text;
    font: inherit;
    font-size: $font-size-sm;

    &:focus {
      outline: none;
      border-color: $color-accent;
      box-shadow: 0 0 0 3px rgba($color-accent, 0.12);
    }

    &--area {
      min-height: 180px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: $font-size-xs;
      resize: vertical;
    }
  }

  &__suggestions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    list-style: none;
  }

  &__suggestion {
    padding: 3px 10px;
    border: 1px solid rgba($color-accent, 0.35);
    background: rgba($color-accent, 0.06);
    color: $color-text;
    font-size: $font-size-xs;
    cursor: pointer;

    &:hover,
    &:focus-visible {
      border-color: $color-accent;
      color: $color-accent;
    }
  }

  &__error {
    color: $color-danger;
    font-size: $font-size-sm;
  }

  // Removing cards: the player is told admins hear about it before going on.
  &__warning {
    padding: $spacing-3;
    border: 1px solid rgba($color-warning, 0.45);
    background: rgba($color-warning, 0.08);
    color: $color-text-muted;
    font-size: $font-size-sm;

    strong {
      display: block;
      margin-bottom: 2px;
      color: $color-warning;
    }
  }

  &__field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: $font-size-sm;
    color: $color-text-muted;
  }

  &__input--number {
    width: 7rem;
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: $spacing-3;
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

  // Existing decks for the picked commander: smaller cards, room for the choice.
  &__panel--existing &__img,
  &__panel--existing &__plate {
    width: min(220px, 60vw, calc((100vh - 480px) * 63 / 88));
    min-width: 140px;
  }

  &__existing {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: $spacing-3;
    width: min(30rem, 100%);
  }

  &__decks {
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: 100%;
    list-style: none;
  }

  &__deck {
    --deck-color: #{$color-accent};

    display: flex;
    align-items: baseline;
    gap: $spacing-3;
    width: 100%;
    padding: 10px $spacing-3;
    border: 1px solid $border-color-strong;
    border-left: 3px solid var(--deck-color);
    background: rgba(3, 3, 3, 0.75);
    color: $color-text;
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: border-color $transition-fast, background $transition-fast;

    &:hover,
    &:focus-visible {
      border-color: $color-accent;
      border-left-color: var(--deck-color);
      background: rgba($color-accent, 0.08);
    }
  }

  &__deck-name {
    flex: 1;
    min-width: 0;
    font-family: $font-family-ui;
    font-weight: $font-weight-semibold;
  }

  &__deck-meta {
    font-size: $font-size-xs;
    color: $color-text-muted;
  }

  &__deck-action {
    @include ui-label(0.62rem);
    color: $color-accent;
  }

  &__name-field {
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: 100%;
    text-align: left;

    > span {
      @include ui-label(0.62rem);
      color: $color-text-muted;
    }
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

// Deck import: the cards the cardpool lacks, each ticked to be added as irregular.
.deck-import__bulk {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-3;
  color: $color-text-muted;
  font-size: $font-size-xs;

  span {
    margin-left: auto;
  }
}

.deck-import__link {
  padding: 0;
  border: 0;
  background: none;
  color: $color-accent;
  font: inherit;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    text-decoration: underline;
  }
}

.deck-import__list {
  max-height: min(45vh, 22rem);
  overflow-y: auto;
  border: 1px solid $border-color;
  list-style: none;
}

.deck-import__row {
  display: flex;
  align-items: center;
  gap: $spacing-3;
  padding: 6px $spacing-3;
  border-bottom: 1px solid $border-color;
  font-size: $font-size-sm;
  cursor: pointer;

  &:hover {
    background: rgba($color-accent, 0.05);
  }

  input {
    accent-color: $color-warning;
  }

  &--off .deck-import__name {
    color: $color-text-muted;
    text-decoration: line-through;
  }
}

.deck-import__name {
  flex: 1;
  min-width: 0;
}

.deck-import__state {
  color: $color-warning;
  white-space: nowrap;
  @include ui-label(0.6rem);

  .deck-import__row--off & {
    color: $color-text-muted;
  }
}

// Import chooser: two card-shaped choices, sized like the commander cards.
.import-choice__cards {
  @media (max-width: 480px) {
    gap: $spacing-3;
  }
}

.import-choice {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: $spacing-3;
  width: min(250px, 42vw, calc((100vh - 280px) * 63 / 88));
  min-width: 140px;
  aspect-ratio: 63 / 88;
  padding: $spacing-6 $spacing-4;
  // A gilt-edged plate like the "Play a game" button: blood-red glass, an ember glow behind the icon.
  border: 1px solid rgba($color-primary-light, 0.55);
  background:
    radial-gradient(85% 50% at 50% 36%, rgba($color-primary, 0.34), transparent 72%),
    linear-gradient(180deg, rgba($color-primary, 0.16), rgba($color-primary-dark, 0.42)),
    rgba(0, 0, 0, 0.62);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  box-shadow:
    inset 0 1px 0 rgba($color-accent-light, 0.14),
    inset 0 0 28px rgba($color-primary, 0.22),
    0 0 22px -8px rgba($color-primary, 0.55),
    0 30px 60px -20px rgba(0, 0, 0, 0.95);
  color: $color-text;
  font: inherit;
  text-align: center;
  cursor: pointer;
  isolation: isolate;
  transition: transform 0.18s ease, border-color 0.18s ease, background 0.18s ease, box-shadow 0.18s ease;

  // Inner gilt frame, like a card border.
  &::after {
    content: '';
    position: absolute;
    inset: 7px;
    border: 1px solid rgba($color-accent, 0.16);
    pointer-events: none;
    transition: border-color 0.18s ease;
  }

  // A tongue of fire running round the border: faint at rest, blazing on hover.
  &::before {
    content: '';
    position: absolute;
    inset: -1px;
    z-index: 2;
    padding: 1px;
    background: conic-gradient(
      from var(--choice-flame-angle),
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
    opacity: 0.4;
    animation: choice-flame 3.2s linear infinite;
    transition: opacity 0.18s ease;
    pointer-events: none;
  }

  // Keep the two flames out of step.
  &:nth-child(2)::before {
    animation-delay: -1.6s;
  }

  &:hover,
  &:focus-visible {
    border-color: #f48034;
    background:
      radial-gradient(85% 50% at 50% 36%, rgba($color-primary-light, 0.42), transparent 72%),
      linear-gradient(180deg, rgba($color-primary-light, 0.24), rgba($color-primary, 0.42)),
      rgba(0, 0, 0, 0.62);
    outline: none;
    transform: translateY(-4px);
    animation: choice-smoulder 2.4s ease-in-out infinite;

    &::before {
      opacity: 1;
    }

    &::after {
      border-color: rgba($color-accent, 0.32);
    }

    .import-choice__icon {
      color: $color-accent-light;
      filter: drop-shadow(0 0 12px rgba(#f48034, 0.7));
    }

    .import-choice__title::after {
      width: 56px;
      opacity: 1;
    }
  }

  &:disabled {
    cursor: progress;
    opacity: 0.75;
  }

  // Camera denied or missing: still clickable, to ask again, but dimmed.
  &--blocked {
    filter: grayscale(0.7);
    opacity: 0.65;
  }

  @media (max-width: 480px) {
    padding: $spacing-4 $spacing-2;
    gap: $spacing-2;
  }
}

.import-choice__icon {
  width: 42%;
  max-width: 96px;
  color: $color-accent;
  filter: drop-shadow(0 0 8px rgba($color-primary-light, 0.55));
  transition: color 0.18s ease, filter 0.18s ease;
}

.import-choice__title {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-2;
  color: $color-accent-light;
  font-family: $font-family-ui;
  font-size: $font-size-base;
  font-weight: $font-weight-semibold;
  text-shadow: 0 0 6px rgba(0, 0, 0, 0.8);

  // A short gilt rule under the title, widening on hover.
  &::after {
    content: '';
    width: 32px;
    height: 1px;
    background: linear-gradient(90deg, transparent, $color-accent, transparent);
    opacity: 0.7;
    transition: width 0.18s ease, opacity 0.18s ease;
  }
}

@property --choice-flame-angle {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}

@keyframes choice-flame {
  to { --choice-flame-angle: 360deg; }
}

// The plate smoulders on hover: a red glow that throbs unevenly, like a forge.
@keyframes choice-smoulder {
  0%, 100% {
    box-shadow:
      inset 0 0 20px rgba($color-primary-light, 0.3),
      0 0 26px -6px rgba($color-primary, 0.6),
      0 34px 60px -20px rgba(0, 0, 0, 0.95);
  }
  30% {
    box-shadow:
      inset 0 0 32px rgba($color-primary-light, 0.45),
      0 0 46px -8px rgba($color-primary-light, 0.6),
      0 34px 60px -20px rgba(0, 0, 0, 0.95);
  }
  45% {
    box-shadow:
      inset 0 0 24px rgba($color-primary-light, 0.34),
      0 0 32px -8px rgba($color-primary, 0.6),
      0 34px 60px -20px rgba(0, 0, 0, 0.95);
  }
  70% {
    box-shadow:
      inset 0 0 36px rgba(#f48034, 0.35),
      0 0 52px -8px rgba($color-primary-light, 0.65),
      0 34px 60px -20px rgba(0, 0, 0, 0.95);
  }
}

@media (prefers-reduced-motion: reduce) {
  .import-choice,
  .import-choice::before,
  .import-choice:hover,
  .import-choice:focus-visible {
    animation: none;
  }
}

.import-choice__text {
  max-width: 14rem;
  color: $color-text-muted;
  font-size: $font-size-sm;
  line-height: 1.35;

  @media (max-width: 480px) {
    font-size: $font-size-xs;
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

  // Phones: the open filters would cover most of the screen, so they scroll with the page.
  // Folded down to their button they stay pinned.
  .cardpool__toolbar:not(:has(.filters--collapsed)) {
    position: static;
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
