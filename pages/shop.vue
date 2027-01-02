<template>
  <div class="page page--shop">
    <ShopTavernTable />
    <UIOrnateHeading
      tag="h1"
      eyebrow="League storefront"
      title="Looster Shop"
      subtitle="Spend your hard-earned L-Points on Loosters, track every opening, and keep the card pool in sync."
    />

    <div class="shop">
      <!-- ─── The purse ─── -->
      <dl class="shop-purse">
        <div class="shop-purse__item">
          <dt>Your balance</dt>
          <dd :class="{ 'shop-purse__value--low': ownRemainingBalance < selectedShopItemCost }">
            <IconsLPointIcon :size="20" />{{ fmt(ownRemainingBalance) }} <small>L-Pts</small>
          </dd>
        </div>
        <div v-if="ownTradedPoints" class="shop-purse__item">
          <dt>From trades</dt>
          <dd><IconsLPointIcon :size="20" />{{ ownTradedPoints > 0 ? '+' : '−' }}{{ fmt(Math.abs(ownTradedPoints)) }} <small>L-Pts</small></dd>
        </div>
        <div class="shop-purse__item">
          <dt>Your purchases</dt>
          <dd>{{ ownPurchaseCount }}</dd>
        </div>
      </dl>

      <!-- ─── Page-level messages ─── -->
      <p v-if="successMessage" class="shop-msg shop-msg--success" role="status">{{ successMessage }}</p>
      <p v-if="errorMessage && !showModal" class="shop-msg shop-msg--error" role="alert">{{ errorMessage }}</p>
      <p v-if="ownLoosterDebt" class="shop-msg shop-msg--error" role="alert">
        {{ loosterDebtMessage(ownLoosterDebt) }} <NuxtLink to="/statistics">See your prize-pool balance</NuxtLink>
      </p>
      <p v-else-if="ownSettlementWarning" class="shop-msg shop-msg--error" role="status">
        You owe the prize pool {{ formatEuro(-ownSettlementWarning.balanceEuro) }}. {{ ownSettlementWarning.season.label }} begins
        {{ relativeDay(ownSettlementWarning.daysLeft) }}: settle it by then, or you can open no Loosters until you have.
        <NuxtLink to="/statistics">See your prize-pool balance</NuxtLink>
      </p>

      <!-- ─── Loosters waiting to be confirmed: by this player as witness, or (admins) by anyone ─── -->
      <section v-if="pendingLoosters.length" class="shop-witness" aria-labelledby="shop-witness-title">
        <header class="shop-witness__head">
          <h2 id="shop-witness-title" class="shop-witness__title">Loosters to confirm</h2>
          <p class="shop-witness__sub">Their cards join the buyer's cardpool once confirmed.</p>
        </header>
        <ul class="shop-witness__list">
          <li v-for="purchase in pendingLoosters" :key="purchase.id" class="shop-witness__item">
            <div class="shop-witness__what">
              <p class="shop-witness__buyer">{{ displayName(purchase.playerName) }}</p>
              <p class="shop-witness__looster">
                {{ purchase.name }}<template v-if="purchase.set"> · {{ purchase.set.toUpperCase() }}</template> · {{ purchase.date }}
                · {{ purchase.cards.length ? `${purchase.cards.length} card${purchase.cards.length === 1 ? '' : 's'}` : 'no cards yet' }}
              </p>
              <p class="shop-witness__state" :class="`shop-witness__state--${purchase.witness?.status}`">{{ witnessStatusText(purchase) }}</p>
            </div>
            <div class="shop-witness__actions">
              <button
                v-if="canConfirmLooster(purchase)"
                type="button"
                class="shop-button shop-button--small"
                :disabled="Boolean(decidingWitnessId)"
                @click="decideWitness(purchase, 'confirm')"
              >
                {{ decidingWitnessId === purchase.id ? 'Saving…' : awaitsWitness(purchase, currentPlayerName) ? 'Confirm' : 'Confirm as admin' }}
              </button>
              <button
                v-if="awaitsWitness(purchase, currentPlayerName)"
                type="button"
                class="shop-button shop-button--small shop-button--danger"
                :disabled="Boolean(decidingWitnessId)"
                @click="decideWitness(purchase, 'decline')"
              >
                Decline
              </button>
            </div>
          </li>
        </ul>
      </section>

      <!-- ─── View toggle ─── -->
      <div class="shop-tabs" role="tablist" aria-label="Shop view">
        <button
          type="button"
          role="tab"
          class="shop-tab"
          :class="{ 'shop-tab--active': viewMode === 'shop' }"
          :aria-selected="viewMode === 'shop'"
          @click="viewMode = 'shop'"
        >
          Shop
        </button>
        <button
          type="button"
          role="tab"
          class="shop-tab"
          :class="{ 'shop-tab--active': viewMode === 'history' }"
          :aria-selected="viewMode === 'history'"
          @click="viewMode = 'history'"
        >
          History
          <span v-if="purchases.length" class="shop-tab__count">{{ purchases.length }}</span>
        </button>
      </div>

      <!-- ─── Shop floor ─── -->
      <section v-if="viewMode === 'shop'" class="shop-section" aria-labelledby="shop-wares-title">
        <header class="shop-section__head">
          <h2 id="shop-wares-title" class="shop-section__title">Available items</h2>
          <p class="shop-section__hint">
            Booster packs open the purchase dialog. Upgrades unlock instantly for your own account.
            <NuxtLink v-if="standardSetsOnly" to="/rules/sets" class="shop-sets-link">Which sets are allowed?</NuxtLink>
          </p>
        </header>

        <div class="shop-floor">
          <article
            v-for="item in shopItems"
            :key="item.id"
            class="shop-item"
            :class="{
              'shop-item--disabled': isShopItemActionDisabled(item),
              'shop-item--upgrade': item.category === 'upgrade',
            }"
            role="button"
            :tabindex="isShopItemActionDisabled(item) ? -1 : 0"
            :aria-disabled="isShopItemActionDisabled(item)"
            @click="openShopItem(item, $event)"
            @keydown.enter="openShopItem(item, $event)"
            @keydown.space.prevent="openShopItem(item, $event)"
          >
            <span class="shop-item__corner shop-item__corner--tl" aria-hidden="true" />
            <span class="shop-item__corner shop-item__corner--tr" aria-hidden="true" />

            <div class="shop-item__art" aria-hidden="true">
              <div class="booster-fan" :class="{ 'booster-fan--upgrade': item.category === 'upgrade' }">
                <span class="booster-fan__card booster-fan__card--left" />
                <span class="booster-fan__card booster-fan__card--right" />
                <span class="booster-fan__card booster-fan__card--center">
                  <span class="booster-fan__glyph">{{ item.category === 'upgrade' ? '◈' : '✦' }}</span>
                </span>
              </div>
            </div>

            <div class="shop-item__body">
              <div class="shop-item__type-row">
                <span class="shop-item__type">{{ item.category === 'upgrade' ? 'Commander upgrade' : 'Booster pack' }}</span>
                <span
                  class="shop-item__badge"
                  :class="{
                    'shop-item__badge--owned': isShopItemOwned(item),
                    'shop-item__badge--available': !isShopItemOwned(item) && !isShopItemLocked(item),
                    'shop-item__badge--locked': !isShopItemOwned(item) && isShopItemLocked(item),
                  }"
                >
                  {{ getShopItemBadge(item) }}
                </span>
              </div>
              <h3 class="shop-item__name">{{ item.name }}</h3>
              <p class="shop-item__desc">{{ item.description }}</p>
            </div>

            <footer class="shop-item__footer">
              <p class="shop-item__price">
                <span class="shop-item__price-amount"><IconsLPointIcon :size="18" />{{ fmt(item.cost) }}</span>
                <span class="shop-item__price-unit">L-Pts</span>
              </p>
              <button
                type="button"
                class="shop-item__buy"
                :disabled="isShopItemActionDisabled(item) || savingPurchase"
                @click.stop="openShopItem(item, $event)"
              >
                {{ getShopItemButtonLabel(item) }}
              </button>
            </footer>
          </article>
        </div>
      </section>

      <!-- ─── Single cards: as often as one likes, later seasons' cards shown before they go on sale ─── -->
      <section
        v-if="viewMode === 'shop' && purchasesLoaded && cardsBySeason.length"
        class="shop-section"
        aria-labelledby="shop-cards-title"
      >
        <header class="shop-section__head">
          <h2 id="shop-cards-title" class="shop-section__title">Single cards</h2>
          <p class="shop-section__hint">
            Bought cards go straight into your cardpool. Cards you have already are marked.
            <span class="shop-section__hint-mouse">Hold Alt over a card to enlarge it.</span>
          </p>
        </header>

        <section
          v-for="group in cardsBySeason"
          :key="group.season"
          class="shop-season"
          :class="{ 'shop-season--upcoming': group.upcoming }"
          :aria-labelledby="`shop-season-${group.season}`"
        >
          <header class="shop-season__head">
            <h3 :id="`shop-season-${group.season}`" class="shop-season__title">Season {{ group.season }}</h3>
            <span class="shop-season__rule" aria-hidden="true" />
            <span class="shop-season__tag">{{ group.upcoming ? 'Coming soon' : 'On sale' }}</span>
          </header>
          <ul class="shop-cards">
            <li
              v-for="item in group.items"
              :key="item.id"
              class="shop-card"
              :class="{
                'shop-card--upcoming': group.upcoming,
                'shop-card--previewed': isShopCardPreviewed(item.name),
                'shop-card--owned': ownedCardCopies(item.name) > 0,
              }"
            >
              <div
                class="shop-card__art"
                @pointermove="onShopCardMove($event, item.name, shopCardImages[item.name])"
                @pointerleave="onShopCardLeave"
              >
                <div class="shop-card__tilt">
                  <span v-if="ownedCardCopies(item.name) > 0" class="shop-card__owned">
                    In your cardpool<template v-if="ownedCardCopies(item.name) > 1"> ×{{ ownedCardCopies(item.name) }}</template>
                  </span>
                  <img
                    v-if="shopCardImages[item.name]"
                    :src="shopCardImages[item.name]"
                    :alt="item.name"
                    class="shop-card__img"
                    loading="lazy"
                    decoding="async"
                  >
                  <span v-else class="shop-card__img shop-card__img--plate" aria-hidden="true">{{ item.name }}</span>
                  <span class="shop-card__glow" aria-hidden="true" />
                </div>
              </div>
              <h4 class="shop-card__name">{{ item.name }}</h4>
              <p v-if="isOnceOnlyShopCard(item.name)" class="shop-card__rule">Once per player · not tradable</p>
              <p class="shop-item__price shop-card__price">
                <span class="shop-item__price-amount"><IconsLPointIcon :size="18" />{{ fmt(item.cost) }}</span>
                <span class="shop-item__price-unit">L-Pts</span>
              </p>
              <!-- Later seasons: on view, on sale once their season starts. -->
              <p v-if="group.upcoming" class="shop-card__teaser">Coming in Season {{ group.season }}</p>
              <button
                v-else
                type="button"
                class="shop-item__buy shop-card__buy"
                :disabled="isShopItemActionDisabled(item) || savingPurchase"
                :aria-label="`${getShopItemButtonLabel(item)}: ${item.name}`"
                @click="openShopItem(item)"
              >
                {{ getShopItemButtonLabel(item) }}
              </button>
            </li>
          </ul>
        </section>
      </section>

      <!-- ─── Purchase history ─── -->
      <section v-if="viewMode === 'history'" class="shop-section" aria-labelledby="shop-history-title">
        <header class="shop-section__head">
          <div>
            <h2 id="shop-history-title" class="shop-section__title">
              Purchase history
              <span class="shop-section__count">{{ filteredPurchases.length }}</span>
            </h2>
            <p class="shop-section__hint">Every stored purchase, newest first. Only admins can edit saved entries.</p>
          </div>

          <div class="shop-filters">
            <label class="shop-filter">
              <span class="shop-filter__label">Player</span>
              <select v-model="selectedHistoryPlayer" class="shop-filter__select">
                <option value="">All players</option>
                <option v-for="playerName in purchasePlayerOptions" :key="playerName" :value="playerName">{{ displayName(playerName) }}</option>
              </select>
            </label>
            <label class="shop-filter">
              <span class="shop-filter__label">Set</span>
              <select v-model="selectedHistorySet" class="shop-filter__select">
                <option value="">All sets</option>
                <option v-for="set in purchaseSetOptions" :key="set.code" :value="set.code">{{ set.label }}</option>
              </select>
            </label>
            <button
              v-if="isAdmin"
              type="button"
              class="shop-admin-toggle"
              :class="{ 'shop-admin-toggle--open': importToolsOpen }"
              :aria-expanded="importToolsOpen"
              aria-controls="shop-import-tools"
              aria-label="Admin tools"
              title="Admin tools"
              @click="importToolsOpen = !importToolsOpen"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
                <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z" />
              </svg>
            </button>
          </div>
        </header>

        <div v-if="isAdmin" v-show="importToolsOpen" id="shop-import-tools" class="shop-import">
          <div class="shop-import__copy">
            <p class="shop-import__eyebrow">Admin</p>
            <h3 class="shop-import__title">Bulk import purchases</h3>
            <p class="shop-import__text">
              Upload a JSON array with <code>player</code>, <code>date</code>, <code>set</code>, <code>set_name</code>,
              <code>priceEuro</code>, and optional <code>cards</code> entries.
            </p>
          </div>
          <div class="shop-import__actions">
            <label class="shop-button shop-button--file">
              <input
                ref="importFileInput"
                type="file"
                accept="application/json,.json"
                class="visually-hidden"
                @change="onImportFileChange"
              >
              {{ importFileName || 'Choose JSON file' }}
            </label>
            <button
              type="button"
              class="shop-button shop-button--minor"
              :disabled="importingPurchases || !importFile"
              @click="importPurchasesFromFile"
            >
              {{ importingPurchases ? 'Importing…' : 'Import' }}
            </button>
          </div>
        </div>

        <p v-if="loadingPurchases" class="shop-empty">Unrolling the ledger…</p>
        <p v-else-if="purchases.length === 0" class="shop-empty">No purchases saved yet.</p>
        <p v-else-if="filteredPurchases.length === 0" class="shop-empty">No purchases match these filters.</p>
        <template v-else>
          <div v-if="loadingPurchaseCardImages" class="shop-sync" role="status">
            <p class="shop-sync__meta">
              <span>Loading {{ scryfallCardProgress.loaded }}/{{ scryfallCardProgress.total }} cards from Scryfall</span>
              <span>{{ scryfallCardProgressLabel }}</span>
            </p>
            <div class="shop-sync__track" aria-hidden="true">
              <span class="shop-sync__fill" :style="{ width: `${scryfallCardProgressPercent}%` }" />
            </div>
          </div>

          <ul class="ledger-key" aria-label="Diamond colours">
            <li v-for="category in shownPurchaseCategories" :key="category" class="ledger-key__item" :class="`ledger-tone--${category}`">
              <span class="ledger-key__mark" aria-hidden="true" />
              {{ PURCHASE_CATEGORY_LABELS[category] }}
            </li>
          </ul>

          <ol class="ledger">
            <li
              v-for="(purchase, index) in filteredPurchases"
              :key="purchase.id"
              class="ledger__entry"
              :class="`ledger-tone--${purchaseCategory(purchase.type)}`"
            >
              <UITimelineDate
                :date="purchase.date"
                :repeat="index > 0 && filteredPurchases[index - 1]?.date === purchase.date"
                :label="PURCHASE_CATEGORY_LABELS[purchaseCategory(purchase.type)]"
              />

              <article class="purchase">
                <header class="purchase__head">
                  <div class="purchase__identity">
                    <a
                      v-if="purchaseSetImages[purchase.set]?.iconUrl"
                      class="purchase__set-icon-link"
                      :href="purchaseSetImages[purchase.set]?.scryfallUrl || undefined"
                      target="_blank"
                      rel="noopener noreferrer"
                      :aria-label="`Open ${purchase.set_name} on Scryfall`"
                    >
                      <img
                        decoding="async"
                        :src="purchaseSetImages[purchase.set].iconUrl"
                        :alt="`${purchase.set_name} set symbol`"
                        class="purchase__set-icon"
                        loading="lazy"
                      >
                    </a>
                    <div class="purchase__titles">
                      <p class="purchase__player">{{ displayName(purchase.playerName) }}</p>
                      <h3 class="purchase__name">{{ purchase.name }}</h3>
                      <p v-if="purchase.set_name || purchase.set" class="purchase__set">
                        <a
                          v-if="purchaseSetImages[purchase.set]?.scryfallUrl"
                          :href="purchaseSetImages[purchase.set].scryfallUrl"
                          target="_blank"
                          rel="noopener noreferrer"
                          class="purchase__set-link"
                        >{{ purchase.set_name || purchase.set }}</a>
                        <template v-else>{{ purchase.set_name || purchase.set }}</template>
                        <span v-if="purchase.set" class="purchase__set-code">{{ purchase.set.toUpperCase() }}</span>
                      </p>
                    </div>
                  </div>

                  <div class="purchase__price">
                    <span class="purchase__cost"><IconsLPointIcon :size="13" />{{ fmt(purchase.cost) }} <small>L-Pts</small></span>
                    <span v-if="purchase.priceEuro > 0" class="purchase__euro">{{ formatEuro(purchase.priceEuro) }}</span>
                  </div>
                </header>

                <ul v-if="purchase.cards.length" class="purchase__cards">
                  <li
                    v-for="card in getSortedPurchaseCards(purchase)"
                    :key="`${purchase.id}-${card}`"
                    class="purchase__card"
                    @mouseenter="showCardPreview(purchase, card, $event)"
                    @mousemove="moveCardPreview"
                    @mouseleave="hideCardPreview"
                  >
                    <a
                      class="purchase__card-link"
                      :href="getPurchaseCardScryfallUrl(purchase, card) || undefined"
                      :target="getPurchaseCardScryfallUrl(purchase, card) ? '_blank' : undefined"
                      :rel="getPurchaseCardScryfallUrl(purchase, card) ? 'noopener noreferrer' : undefined"
                      :title="card"
                    >
                      <img
                        v-if="purchaseCardImages[getPurchaseCardLookupKey(purchase, card)]?.smallUrl"
                        decoding="async"
                        :src="purchaseCardImages[getPurchaseCardLookupKey(purchase, card)].smallUrl"
                        :alt="card"
                        class="purchase__card-img"
                        loading="lazy"
                      >
                      <span v-else class="purchase__card-img purchase__card-img--plate">{{ card }}</span>
                    </a>
                  </li>
                </ul>

                <p
                  v-if="purchase.returnRequest"
                  class="purchase__return"
                  :class="`purchase__return--${purchase.returnRequest.status}`"
                >
                  <template v-if="purchase.returnRequest.status === 'pending'">↩ Return requested · waiting for an admin</template>
                  <template v-else>
                    × Return denied<template v-if="purchase.returnRequest.decidedBy"> by {{ displayName(purchase.returnRequest.decidedBy) }}</template><template v-if="purchase.returnRequest.note">: “{{ purchase.returnRequest.note }}”</template>
                  </template>
                </p>

                <p
                  v-if="purchase.witness"
                  class="purchase__witness"
                  :class="`purchase__witness--${purchase.witness.status}`"
                >
                  {{ witnessStatusText(purchase) }}
                </p>

                <footer v-if="isAdmin || isOwnPurchase(purchase) || canConfirmLooster(purchase)" class="purchase__actions">
                  <template v-if="canConfirmLooster(purchase)">
                    <button
                      type="button"
                      class="shop-button shop-button--small"
                      :disabled="Boolean(decidingWitnessId)"
                      @click="decideWitness(purchase, 'confirm')"
                    >
                      {{ decidingWitnessId === purchase.id ? 'Saving…' : awaitsWitness(purchase, currentPlayerName) ? 'Confirm Looster' : 'Confirm as admin' }}
                    </button>
                    <button
                      v-if="awaitsWitness(purchase, currentPlayerName)"
                      type="button"
                      class="shop-button shop-button--small shop-button--danger"
                      :disabled="Boolean(decidingWitnessId)"
                      @click="decideWitness(purchase, 'decline')"
                    >
                      Decline
                    </button>
                  </template>
                  <template v-if="isOwnPurchase(purchase)">
                    <button
                      v-if="purchase.returnRequest?.status === 'pending'"
                      type="button"
                      class="shop-button shop-button--small"
                      :disabled="returningPurchaseId === purchase.id"
                      @click="withdrawReturn(purchase)"
                    >
                      {{ returningPurchaseId === purchase.id ? 'Withdrawing…' : 'Withdraw return' }}
                    </button>
                    <button
                      v-else-if="!purchase.returnRequest"
                      type="button"
                      class="shop-button shop-button--small"
                      :disabled="Boolean(purchaseReturnBlock(purchase)) || returningPurchaseId === purchase.id"
                      :title="purchaseReturnBlock(purchase) || 'Ask an admin to take this purchase back and refund its L-Points'"
                      @click="requestReturn(purchase)"
                    >
                      {{ returningPurchaseId === purchase.id ? 'Requesting…' : 'Request return' }}
                    </button>
                  </template>
                  <template v-if="isAdmin">
                  <!-- The dialog only edits Loosters: saving an upgrade or single card there would turn it into one. -->
                  <button
                    v-if="!isOneTimePurchase(purchase)"
                    type="button"
                    class="shop-button shop-button--small"
                    @click="startEditPurchase(purchase)"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    class="shop-button shop-button--small shop-button--danger"
                    :disabled="deletingPurchaseId === purchase.id"
                    @click="deletePurchase(purchase)"
                  >
                    {{ deletingPurchaseId === purchase.id ? 'Deleting…' : 'Delete' }}
                  </button>
                  </template>
                </footer>
              </article>
            </li>
          </ol>
        </template>
      </section>
    </div>

    <Teleport to="body">
      <!-- ─── Buying a Looster: the pack is torn open before the dialog ─── -->
      <Transition name="pack-opening">
        <ShopPackOpening
          v-if="packOpening"
          :origin="packOrigin"
          @done="onPackOpened"
          @cancel="packOpening = false"
        />
      </Transition>

      <!-- ─── Purchase dialog: registering or editing a Looster ─── -->
      <Transition :name="dialogFromPack ? 'shop-dialog-flip' : 'shop-dialog'" @after-enter="dialogFromPack = false">
        <div v-if="showModal" class="shop-dialog" @mousedown.self="closePurchaseModal">
          <section
            ref="purchasePanel"
            class="shop-dialog__panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="purchase-dialog-title"
            tabindex="-1"
          >
            <span class="shop-dialog__corner shop-dialog__corner--tl" aria-hidden="true" />
            <span class="shop-dialog__corner shop-dialog__corner--tr" aria-hidden="true" />
            <span class="shop-dialog__corner shop-dialog__corner--bl" aria-hidden="true" />
            <span class="shop-dialog__corner shop-dialog__corner--br" aria-hidden="true" />

            <button type="button" class="shop-dialog__close" aria-label="Close" @click="closePurchaseModal">×</button>

            <!-- The frame stays put (its corner brackets with it); only the content scrolls. -->
            <div class="shop-dialog__scroll">
              <header class="shop-dialog__head">
                <div class="shop-dialog__sigil" aria-hidden="true">
                  <div class="booster-fan booster-fan--small">
                    <span class="booster-fan__card booster-fan__card--left" />
                    <span class="booster-fan__card booster-fan__card--right" />
                    <span class="booster-fan__card booster-fan__card--center">
                      <span class="booster-fan__glyph">✦</span>
                    </span>
                  </div>
                </div>
                <h2 id="purchase-dialog-title" class="shop-dialog__title">{{ editingPurchaseId ? 'Edit Looster' : 'Looster Pack' }}</h2>
                <p class="shop-dialog__status">
                  {{ isAdmin ? 'Admins can assign purchases to any player.' : 'Purchases are saved to your own player record.' }}
                </p>
              </header>

              <form id="purchase-form" class="shop-dialog__form" @submit.prevent="submitPurchaseAndClose">
                <div class="shop-dialog__sides">
                  <!-- The pack -->
                  <section class="shop-side">
                    <header class="shop-side__head">
                      <p class="shop-side__label">The pack</p>
                      <p class="shop-side__sub">Who bought it, when, and which set</p>
                    </header>

                    <div class="shop-side__fields">
                      <label class="shop-field shop-field--wide">
                        <span class="shop-field__label">Player</span>
                        <select v-if="isAdmin && !editingPurchaseId" v-model="form.playerName" class="shop-field__input">
                          <option v-for="name in selectablePlayers" :key="name" :value="name">{{ displayName(name) }}</option>
                        </select>
                        <input v-else :value="displayName(form.playerName)" class="shop-field__input" readonly />
                      </label>

                      <label v-if="!editingPurchaseId" class="shop-field shop-field--wide">
                        <span class="shop-field__label">
                          Witness <em>{{ witnessRequired ? 'confirms the Looster before its cards join the cardpool' : 'optional for admins' }}</em>
                        </span>
                        <select v-model="form.witness" class="shop-field__input" :required="witnessRequired">
                          <option value="" :disabled="witnessRequired">{{ witnessRequired ? 'Choose who saw it opened' : 'No witness: I confirm it as admin' }}</option>
                          <option v-for="name in witnessOptions" :key="name" :value="name">{{ displayName(name) }}</option>
                        </select>
                      </label>

                      <label class="shop-field">
                        <span class="shop-field__label">Purchase date</span>
                        <input v-model="form.date" type="date" class="shop-field__input" required />
                      </label>

                      <label class="shop-field">
                        <span class="shop-field__label">Price in euro</span>
                        <input v-model.number="form.priceEuro" type="number" min="0" step="0.01" class="shop-field__input" placeholder="0.00" required />
                      </label>

                      <label class="shop-field">
                        <span class="shop-field__label">Set code <em>{{ standardSetsOnly ? 'Standard sets only' : 'optional' }}</em></span>
                        <input
                          v-model="form.set"
                          type="text"
                          class="shop-field__input"
                          placeholder="e.g. OTJ"
                          spellcheck="false"
                          :list="standardSetsOnly ? 'shop-standard-sets' : undefined"
                          :required="standardSetsOnly && !editingPurchaseId"
                        />
                        <datalist v-if="standardSetsOnly" id="shop-standard-sets">
                          <option v-for="set in openStandardSets" :key="set.code" :value="set.code.toUpperCase()">{{ set.name }}</option>
                        </datalist>
                        <!-- In a new tab: what is typed here stays. -->
                        <NuxtLink v-if="standardSetsOnly" to="/rules/sets" target="_blank" class="shop-sets-link">See all allowed sets</NuxtLink>
                        <span v-if="formSetLock && !editingPurchaseId" class="shop-field__error" role="alert">{{ draftLockMessage(formSetLock) }}</span>
                      </label>

                      <label class="shop-field">
                        <span class="shop-field__label">Set name <em>optional</em></span>
                        <input v-model="form.setName" type="text" class="shop-field__input" placeholder="e.g. Outlaws of Thunder Junction" />
                      </label>
                    </div>
                  </section>

                  <!-- What was in it -->
                  <section class="shop-side shop-side--cards">
                    <header class="shop-side__head">
                      <div>
                        <p class="shop-side__label">Cards</p>
                        <p class="shop-side__sub">Optional: what was in the pack</p>
                      </div>
                      <div class="card-entry__tools">
                        <div class="card-entry__mode" role="group" aria-label="Card entry mode">
                          <button
                            type="button"
                            class="card-entry__mode-button"
                            :class="{ 'card-entry__mode-button--active': cardEntryMode === 'list' }"
                            :aria-pressed="cardEntryMode === 'list'"
                            @click="setCardEntryMode('list')"
                          >
                            List
                          </button>
                          <button
                            type="button"
                            class="card-entry__mode-button"
                            :class="{ 'card-entry__mode-button--active': cardEntryMode === 'manual' }"
                            :aria-pressed="cardEntryMode === 'manual'"
                            @click="setCardEntryMode('manual')"
                          >
                            One by one
                          </button>
                        </div>
                        <button
                          type="button"
                          class="card-entry__mode-button card-entry__scan"
                          title="Scan the pack's cards with the camera"
                          @click="scannerOpen = true"
                        >
                          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 7.5h2.2l1.2-2h5.2l1.2 2H16v8H4z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" /><circle cx="10" cy="11.4" r="2.4" fill="none" stroke="currentColor" stroke-width="1.4" /></svg>
                          Scan
                        </button>
                      </div>
                    </header>

                    <template v-if="cardEntryMode === 'list'">
                      <label class="visually-hidden" for="purchase-cards-text">Cards, separated by commas</label>
                      <textarea
                        id="purchase-cards-text"
                        v-model="form.cardsText"
                        class="shop-field__input shop-field__input--area"
                        placeholder="Card names, separated by commas"
                      />
                    </template>

                    <div v-else class="card-entry">
                      <p class="card-entry__hint">Cards are checked 1.5 seconds after you stop typing. Click a preview to choose another printing.</p>
                      <div v-for="(entry, index) in manualCardEntries" :key="entry.id" class="card-entry__row">
                        <div class="card-entry__input-wrap">
                          <input
                            :value="entry.name"
                            type="text"
                            class="shop-field__input"
                            placeholder="Card name"
                            :aria-label="`Card ${index + 1}`"
                            @input="updateManualCardName(index, ($event.target as HTMLInputElement).value)"
                          />
                          <span v-if="entry.loading" class="card-entry__spinner" aria-label="Checking Scryfall" />
                        </div>
                        <button
                          v-if="entry.name.trim()"
                          type="button"
                          class="card-entry__preview"
                          :class="{ 'card-entry__preview--missing': !entry.card, 'card-entry__preview--loading': entry.loading }"
                          :disabled="entry.loading || entry.printingsLoading"
                          :title="entry.card ? `${entry.card.name}: choose another printing` : 'Choose a printing'"
                          @click="openPrintingPicker(index)"
                        >
                          <img v-if="entry.card" loading="lazy" decoding="async" :src="getCardImageUrl(entry.card, 'small') || undefined" :alt="entry.card.name" />
                          <span v-else>{{ entry.loading ? 'Checking…' : 'Not found: choose printing' }}</span>
                        </button>
                      </div>
                    </div>
                  </section>
                </div>

                <!-- What it costs -->
                <dl v-if="!editingPurchaseId" class="shop-dialog__ledger">
                  <div class="shop-dialog__ledger-item">
                    <dt>Current L-Points</dt>
                    <dd><IconsLPointIcon :size="16" />{{ fmt(selectedRemainingBalance) }}</dd>
                  </div>
                  <div class="shop-dialog__ledger-item">
                    <dt>Cost</dt>
                    <dd class="shop-dialog__ledger-cost"><IconsLPointIcon :size="16" />−{{ fmt(selectedShopItemCost) }}</dd>
                  </div>
                  <div class="shop-dialog__ledger-item">
                    <dt>After purchase</dt>
                    <dd :class="{ 'shop-dialog__ledger-low': projectedRemainingBalance < 0 }"><IconsLPointIcon :size="16" />{{ fmt(projectedRemainingBalance) }}</dd>
                  </div>
                </dl>

                <p v-if="!editingPurchaseId && projectedRemainingBalance < 0" class="shop-dialog__warning" role="alert">
                  This player does not currently have enough L-Points for a Looster at the configured cost.
                </p>

                <p v-if="formLoosterDebt" class="shop-dialog__warning" role="alert">
                  {{ loosterDebtMessage(formLoosterDebt, form.playerName === currentPlayerName) }}
                  <template v-if="!formLoosterDebtHolds">As an admin you can still record it for them.</template>
                </p>

                <footer class="shop-dialog__actions">
                  <p class="shop-dialog__hint">
                    {{ editingPurchaseId
                      ? 'Changes are saved to the purchase history right away.'
                      : form.witness
                        ? `The Looster is pending until ${displayName(form.witness)} confirms it: its cards join the cardpool then.`
                        : formSetPullValue
                          ? `Ø pull value of ${formSetPullValue.set} Loosters: ${formatValueCents(formSetPullValue.averageCents)} (${formSetPullValue.opened} opened, Cardmarket trend prices)`
                          : 'The Looster appears in the history and can be picked as a card source in the cardpool.' }}
                  </p>
                  <div class="shop-dialog__buttons">
                    <button type="button" class="shop-button shop-button--quiet" @click="closePurchaseModal">Cancel</button>
                    <button
                      type="submit"
                      class="shop-button shop-button--primary"
                      :disabled="savingPurchase || (!editingPurchaseId && projectedRemainingBalance < 0) || formLoosterDebtHolds"
                    >
                      {{ savingPurchase ? 'Processing…' : editingPurchaseId ? 'Save changes' : 'Confirm purchase' }}
                    </button>
                  </div>
                </footer>
                <p v-if="errorMessage" class="shop-dialog__error" role="alert">{{ errorMessage }}</p>
              </form>
            </div>

            <!-- Choosing a printing: a layer over the dialog, like the trade's deck warning. -->
            <div
              v-if="printingPicker.open"
              class="shop-layer"
              role="dialog"
              aria-modal="true"
              aria-labelledby="printing-picker-title"
              @mousedown.self="closePrintingPicker"
            >
              <section class="shop-layer__panel shop-layer__panel--wide">
                <button type="button" class="shop-dialog__close" aria-label="Close printing chooser" @click="closePrintingPicker">×</button>
                <p class="shop-layer__eyebrow">{{ manualCardEntries[printingPicker.entryIndex]?.name || 'Card' }}</p>
                <h3 id="printing-picker-title" class="shop-layer__title">Choose a printing</h3>
                <p v-if="printingPicker.loading" class="shop-layer__text">Loading available printings…</p>
                <p v-else-if="printingPicker.printings.length === 0" class="shop-layer__text">No printings were found for this card.</p>
                <div v-else class="printing-grid">
                  <button
                    v-for="card in printingPicker.printings"
                    :key="card.id"
                    type="button"
                    class="printing-grid__card"
                    @click="selectPrinting(card)"
                  >
                    <img loading="lazy" decoding="async" :src="getCardImageUrl(card, 'normal') || undefined" :alt="`${card.name}, ${card.set_name}`" class="printing-grid__img" />
                    <span class="printing-grid__set">{{ card.set.toUpperCase() }}</span>
                    <span class="printing-grid__name">{{ card.set_name }}</span>
                  </button>
                </div>
              </section>
            </div>
          </section>
        </div>
      </Transition>

      <!-- ─── The card scanner, over the purchase dialog: its cards go into the form, not a cardpool ─── -->
      <ScannerCardScanner
        v-if="showModal && scannerOpen"
        :context="`Looster · ${displayName(form.playerName)}`"
        :preferred-set="scannerPreferredSet"
        destination="the Looster"
        :save="addScannedCards"
        @close="scannerOpen = false"
      />

      <img
        v-if="cardPreview.url"
        :src="cardPreview.url"
        alt=""
        class="shop-card-preview"
        :style="{ left: `${cardPreview.x}px`, top: `${cardPreview.y}px` }"
      />
    </Teleport>
    <UIMimicTrap v-if="mimicTrap" />
  </div>
</template>

<script setup lang="ts">
import { leagueToday } from '~/utils/timeZone'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { cardIdentifierKey, fetchCardPrintingsByName, fetchCardsByIdentifiers, fetchCardsByName, fetchSetByCode, getCardImageUrl } from '~/services/scryfallService'
import type { ScannedCard, ScanSaveResult } from '~/utils/scanner/types'
import { formatPlayerName } from '~/utils/playerNames'
import type { LoosterCardPrinting, LoosterPurchaseRecord } from '~/utils/loosterPurchases'
import type { ScryfallCard } from '~/services/scryfallService'
import { getShopItemByType, getShopItems, isOnceOnlyShopCard, isShopReleased, PURCHASE_CATEGORY_LABELS, purchaseCategory, shopReleaseLabel, type ShopCards, type ShopItem, type ShopItemCategory } from '~/utils/shopOptions'
import { isStandardSet, STANDARD_SETS } from '~/utils/standardSets'
import { draftLockedSets, draftLockMessage, findDraftLockedSet } from '~/utils/leagueEvents'
import { describeReturnEffect, purchaseReturnBlock } from '~/utils/shopReturns'
import { formatEuro, loosterDebtBlock, loosterDebtMessage, prizePoolBalance, upcomingSeasonChange } from '~/utils/prizePoolDebt'
import { contributedEuroByPlayer, type PrizePoolItemRecord } from '~/utils/prizePoolItems'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { relativeDay } from '~/utils/leagueTimeline'
import { awaitsWitness } from '~/utils/loosterWitness'
import { cardNameKey, type CardpoolResponse } from '~/utils/cardpool'
import { formatValueCents } from '~/utils/cardValue'
import { MIMIC_IMAGE, MIMIC_QUESTION, MIMIC_TYPE, TRAP_MS } from '~/utils/mimic'
import { isUnlockFound } from '~/composables/unlocks/useUnlocks'

const { displayName } = usePlayerNames()

// The blurred back room of an inn instead of the grunge photo; ShopTavernTable adds the table.
useHead({ bodyAttrs: { class: 'backdrop-tavern' } })

type PurchaseFormState = {
  playerName: string
  date: string
  set: string
  setName: string
  priceEuro: number | null
  cardsText: string
  /** Who saw the Looster opened: confirms it before its cards join the cardpool. */
  witness: string
}

type PurchaseCardImage = {
  smallUrl: string
  hoverUrl: string
  scryfallUrl: string
}

type PurchaseCardSortMeta = {
  rarity: string
  colors: string[]
}

type PurchaseSetImage = {
  iconUrl: string
  scryfallUrl: string
}

type PurchaseFormAutofillState = {
  setName: string
  priceEuro: number | null
}

type ManualCardEntry = {
  id: number
  name: string
  card: ScryfallCard | null
  /** The printing was scanned or picked: the name lookup leaves it alone. */
  exact: boolean
  loading: boolean
  printingsLoading: boolean
}

const today = leagueToday()

const { user, isAdmin, ensureSession } = useAuth()
await ensureSession()

if (!user.value) {
  await navigateTo('/login')
}

const { init: initLeagueState, standings } = useLeagueState()
const { settings, init: initSettings } = useLeagueSettings()

await Promise.all([initLeagueState(), initSettings()])

const { data: allPlayers } = await useFetch<string[]>('/api/players')

const showModal = ref(false)
/** The pack-opening animation that plays before the purchase dialog, and where its pack starts. */
const packOpening = ref(false)
const packOrigin = ref<DOMRect | null>(null)
/** The dialog turns in from the pack's last card instead of fading in. */
const dialogFromPack = ref(false)

// Yes/no questions (unlocking an upgrade, deleting a purchase) use the app's standard modal.
const { askConfirm, question: confirmQuestion } = useConfirmDialog()
const purchasePanel = ref<HTMLElement | null>(null)

useScrollLock(() => showModal.value || packOpening.value)
// ?view=history opens the purchase history (a return's notification links there).
const viewMode = ref<'shop' | 'history'>(useRoute().query.view === 'history' ? 'history' : 'shop')
const purchases = ref<LoosterPurchaseRecord[]>([])
const selectedHistoryPlayer = ref('')
const selectedHistorySet = ref('')
const purchaseCardImages = ref<Record<string, PurchaseCardImage>>({})
const purchaseCardSortMeta = ref<Record<string, PurchaseCardSortMeta>>({})
const purchaseSetImages = ref<Record<string, PurchaseSetImage>>({})
/** L-Points each player (by key) got in completed trades, minus those they gave. */
const tradedPoints = ref<Record<string, number>>({})
const loadingPurchases = ref(false)
/** Until then it is unknown which single cards the player owns, so none are offered. */
const purchasesLoaded = ref(false)
/** Single cards on sale, and those later seasons bring. */
const shopCards = ref<ShopCards>({ released: [], upcoming: [] })
/** Single cards' art by card name. */
const shopCardImages = ref<Record<string, string>>({})
const loadingPurchaseCardImages = ref(false)
const savingPurchase = ref(false)
const importingPurchases = ref(false)
const deletingPurchaseId = ref('')
const successMessage = ref('')
const errorMessage = ref('')
const editingPurchaseId = ref('')
/** The bulk import panel stays behind the gear button, as the admin tools on /gameList do. */
const importToolsOpen = ref(false)
const importFile = ref<File | null>(null)
const importFileName = ref('')
const importFileInput = ref<HTMLInputElement | null>(null)
const formAutofill = reactive<PurchaseFormAutofillState>({
  setName: '',
  priceEuro: null,
})

const form = reactive<PurchaseFormState>({
  playerName: '',
  date: today,
  set: '',
  setName: '',
  priceEuro: null,
  cardsText: '',
  witness: '',
})
const cardEntryMode = ref<'list' | 'manual'>('list')
const manualCardEntries = ref<ManualCardEntry[]>([])
const printingPicker = reactive({
  open: false,
  entryIndex: -1,
  loading: false,
  printings: [] as ScryfallCard[],
})
const formCardPrintings = ref<LoosterCardPrinting[]>([])
/** The card scanner is open over the purchase dialog. */
const scannerOpen = ref(false)
/** The Looster's set, when named: the scanner recognises its cards faster and takes its printing. */
const scannerPreferredSet = computed(() => {
  const code = form.set.trim()
  return code ? { code: code.toLowerCase(), name: form.setName.trim() || code.toUpperCase() } : null
})
let nextManualCardEntryId = 1
let manualCardLookupTimer: ReturnType<typeof setTimeout> | null = null
let manualCardLookupRequestId = 0

const selectedShopItemId = ref<string>('looster')

const currentPlayerName = computed(() => (user.value ? formatPlayerName(user.value) : ''))
const selectablePlayers = computed(() => {
  const merged = new Set<string>([
    ...(allPlayers.value ?? []),
    ...standings.value.map((row) => row.name),
  ])

  return Array.from(merged).sort((a, b) => a.localeCompare(b))
})
const purchasePlayerOptions = computed(() =>
  [...new Set(
    purchases.value
      .filter((purchase) => !selectedHistorySet.value || purchase.set.trim().toUpperCase() === selectedHistorySet.value)
      .map((purchase) => purchase.playerName)
      .filter(Boolean),
  )]
    .sort((left, right) => left.localeCompare(right)),
)
const purchaseSetOptions = computed(() => {
  const sets = new Map<string, string>()
  for (const purchase of purchases.value.filter((purchase) =>
    !selectedHistoryPlayer.value || purchase.playerName === selectedHistoryPlayer.value,
  )) {
    const code = purchase.set.trim().toUpperCase()
    if (!code) continue
    sets.set(code, purchase.set_name.trim() || code)
  }
  return [...sets.entries()]
    .map(([code, name]) => ({ code, label: name === code ? code : `${code} — ${name}` }))
    .sort((left, right) => left.label.localeCompare(right.label))
})
const filteredPurchases = computed(() =>
  purchases.value.filter((purchase) =>
    (!selectedHistoryPlayer.value || purchase.playerName === selectedHistoryPlayer.value)
    && (!selectedHistorySet.value || purchase.set.trim().toUpperCase() === selectedHistorySet.value),
  ),
)

watch(purchasePlayerOptions, (options) => {
  if (selectedHistoryPlayer.value && !options.includes(selectedHistoryPlayer.value)) {
    selectedHistoryPlayer.value = ''
  }
})

watch(purchaseSetOptions, (options) => {
  if (selectedHistorySet.value && !options.some((set) => set.code === selectedHistorySet.value)) {
    selectedHistorySet.value = ''
  }
})

const loosterCost = computed(() => settings.value.shop.loosterCost)
/** Admin setting: Loosters only from sets that were once Standard legal. */
const standardSetsOnly = computed(() => settings.value.shop.standardSetsOnly)
/** Sets whose league draft is still to come: no Loosters of them yet (the server checks too). */
const leagueClock = useLeagueClock()
const lockedSets = computed(() => draftLockedSets(settings.value.dates, leagueClock.value))
const formSetLock = computed(() => findDraftLockedSet(lockedSets.value, form.set))
const openStandardSets = computed(() => STANDARD_SETS.filter((set) => !findDraftLockedSet(lockedSets.value, set.code)))
const shopItems = computed(() => getShopItems(settings.value, loosterCost.value))
/** Single cards on sale by season, then those of later seasons. */
const cardsBySeason = computed(() => [
  ...shopCards.value.released.map((group) => ({ ...group, upcoming: false })),
  ...shopCards.value.upcoming.map((group) => ({ ...group, upcoming: true })),
]
  // Mimic (utils/mimic) is gone the moment anybody fell for it.
  .map((group) => ({ ...group, items: group.items.filter((item) => item.purchaseType !== MIMIC_TYPE || !isUnlockFound('mimic')) }))
  .filter((group) => group.items.length))

/** Copies in the signed-in player's cardpool, by card name (front face for double-faced cards). */
const ownCardCopies = ref(new Map<string, number>())
let ownCardpoolRequestId = 0

function shopCardKey(name: string) {
  return cardNameKey(name.split(' // ')[0] ?? name)
}

function ownedCardCopies(name: string) {
  return ownCardCopies.value.get(shopCardKey(name)) ?? 0
}

async function loadOwnCardpool() {
  const playerName = currentPlayerName.value
  const requestId = ++ownCardpoolRequestId
  if (!playerName) {
    ownCardCopies.value = new Map()
    return
  }
  try {
    const response = await $fetch<CardpoolResponse>(`/api/players/${encodeURIComponent(playerName)}/cardpool`)
    if (requestId !== ownCardpoolRequestId) return
    const copies = new Map<string, number>()
    for (const card of response.cards) {
      const key = shopCardKey(card.name)
      copies.set(key, (copies.get(key) ?? 0) + Math.max(1, card.quantity ?? 1))
    }
    ownCardCopies.value = copies
  } catch {
    // The shop still sells without it; it only cannot mark the cards one has.
  }
}
const selectedShopItem = computed<ShopItem | null>(() =>
  [...shopItems.value, ...shopCards.value.released.flatMap((group) => group.items)]
    .find((item) => item.id === selectedShopItemId.value) ?? shopItems.value[0] ?? null,
)
const selectedShopItemCost = computed(() => selectedShopItem.value?.cost ?? loosterCost.value)
const scryfallCardProgress = reactive({
  loaded: 0,
  total: 0,
})
const scryfallCardProgressPercent = computed(() => {
  if (scryfallCardProgress.total === 0) return 0
  return Math.round((scryfallCardProgress.loaded / scryfallCardProgress.total) * 100)
})
const scryfallCardProgressLabel = computed(() => {
  if (scryfallCardProgress.total === 0) return 'Preparing Scryfall sync...'
  return `${scryfallCardProgressPercent.value}% complete`
})
let purchaseAssetsPromise: Promise<void> | null = null
let setAutofillRequestId = 0

watch(
  [currentPlayerName, selectablePlayers, isAdmin],
  () => {
    if (!isAdmin.value) {
      form.playerName = currentPlayerName.value
      return
    }

    if (!form.playerName) {
      form.playerName = currentPlayerName.value || selectablePlayers.value[0] || ''
    }
  },
  { immediate: true },
)

// ── Witness: another active player confirms a Looster before its cards join the cardpool ──

/** Players name a witness; admins recording a Looster for someone else may leave it out. */
const witnessRequired = computed(() => !isAdmin.value || form.playerName === currentPlayerName.value)
/** Active players (dormant ones are not offered) other than the buyer. */
const witnessOptions = computed(() =>
  (allPlayers.value ?? []).filter((name) => name.toLowerCase() !== form.playerName.toLowerCase()))
watch(witnessOptions, (options) => {
  if (form.witness && !options.includes(form.witness)) form.witness = ''
})

const { pendingLoosters, refreshPendingLoosters } = usePendingLoosters()
const decidingWitnessId = ref('')

// Decided in the admin popup, over this page.
const { decisions } = useAdminPopup()
watch(decisions, () => void Promise.all([refreshPendingLoosters(), loadPurchases()]))

/** The witness confirms while it waits for them; admins confirm any pending Looster but their own. */
function canConfirmLooster(purchase: LoosterPurchaseRecord) {
  const witness = purchase.witness
  if (!witness || witness.status === 'confirmed') return false
  if (awaitsWitness(purchase, currentPlayerName.value)) return true
  return isAdmin.value && !isOwnPurchase(purchase)
}

function witnessStatusText(purchase: LoosterPurchaseRecord) {
  const witness = purchase.witness
  if (!witness) return ''
  const name = displayName(witness.player)
  if (witness.status === 'pending') return `⧗ Waiting for ${name} to confirm as witness · cards not in the cardpool yet`
  if (witness.status === 'declined') return `× ${name} declined as witness · waiting for an admin`
  return witness.decidedBy && witness.decidedBy.toLowerCase() !== witness.player.toLowerCase()
    ? `✓ Confirmed by ${displayName(witness.decidedBy)} (admin) · witness ${name}`
    : `✓ Witnessed by ${name}`
}

async function decideWitness(purchase: LoosterPurchaseRecord, action: 'confirm' | 'decline') {
  if (decidingWitnessId.value) return
  if (action === 'decline') {
    const confirmed = await askConfirm({
      eyebrow: 'Witness',
      title: `Decline ${displayName(purchase.playerName)}'s Looster?`,
      message: 'You say you did not see it opened. It stays pending, and an admin decides whether to confirm it.',
      confirmLabel: 'Decline',
      danger: true,
    })
    if (!confirmed) return
  }

  successMessage.value = ''
  errorMessage.value = ''
  decidingWitnessId.value = purchase.id
  try {
    await $fetch(`/api/players/${encodeURIComponent(purchase.playerName)}/purchases/${encodeURIComponent(purchase.id)}/witness`, {
      method: 'POST',
      body: { action },
    })
    successMessage.value = action === 'confirm'
      ? `${displayName(purchase.playerName)}'s Looster is confirmed.${purchase.cards.length ? ' Its cards joined their cardpool.' : ''}`
      : `You declined ${displayName(purchase.playerName)}'s Looster. An admin decides on it now.`
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage ?? 'Failed to save your decision.'
  } finally {
    decidingWitnessId.value = ''
    await Promise.all([refreshPendingLoosters(), loadPurchases()])
  }
}

const spentByPlayer = computed(() => {
  const totals = new Map<string, number>()

  for (const purchase of purchases.value) {
    totals.set(purchase.playerName, round3((totals.get(purchase.playerName) ?? 0) + purchase.cost))
  }

  return totals
})

const earnedByPlayer = computed(() => {
  const totals = new Map<string, number>()

  for (const standing of standings.value) {
    totals.set(standing.name, standing.totalLPoints)
  }

  return totals
})

/** What a player has left: earned in games, minus spent here, plus or minus L-Points that changed hands in trades. */
function remainingBalance(playerName: string) {
  return round3(
    (earnedByPlayer.value.get(playerName) ?? 0)
    - (spentByPlayer.value.get(playerName) ?? 0)
    + (tradedPoints.value[normalizeDeckIdentityKey(playerName)] ?? 0),
  )
}

const ownTradedPoints = computed(() => tradedPoints.value[normalizeDeckIdentityKey(currentPlayerName.value)] ?? 0)
/** What the signed-in player has left: upgrades and single cards are always bought for oneself. */
const ownRemainingBalance = computed(() => remainingBalance(currentPlayerName.value))
const selectedRemainingBalance = computed(() => remainingBalance(form.playerName))
const projectedRemainingBalance = computed(() => round3(selectedRemainingBalance.value - selectedShopItemCost.value))
const ownPurchaseCount = computed(() =>
  purchases.value.filter((purchase) => purchase.playerName === currentPlayerName.value).length,
)
const ownedItemTypes = computed(() => new Set(
  purchases.value
    .filter((purchase) => purchase.playerName === currentPlayerName.value)
    .map((purchase) => purchase.type),
))

// ── Prize-pool debt: no Loosters while a player owes the prize pool from before a season change ──

const prizePoolItems = ref<PrizePoolItemRecord[]>([])
const prizePoolLoaded = ref(false)

function prizePoolLedger(playerName: string) {
  const key = normalizeDeckIdentityKey(playerName)
  return {
    contributedEuro: contributedEuroByPlayer(prizePoolItems.value).get(key) ?? 0,
    purchases: purchases.value.filter((purchase) => normalizeDeckIdentityKey(purchase.playerName) === key),
  }
}

function loosterDebtFor(playerName: string) {
  if (!playerName || !prizePoolLoaded.value || !purchasesLoaded.value) return null
  const { contributedEuro, purchases: playerPurchases } = prizePoolLedger(playerName)
  return loosterDebtBlock(settings.value, leagueClock.value, contributedEuro, playerPurchases)
}

const ownLoosterDebt = computed(() => loosterDebtFor(currentPlayerName.value))
const formLoosterDebt = computed(() => (editingPurchaseId.value ? null : loosterDebtFor(form.playerName)))
/** The debt holds the Looster back, unless an admin records it for another player (the server agrees). */
const formLoosterDebtHolds = computed(() =>
  Boolean(formLoosterDebt.value) && (!isAdmin.value || form.playerName === currentPlayerName.value))
/** The week before a season change: what the signed-in player has to settle by then. */
const ownSettlementWarning = computed(() => {
  if (!prizePoolLoaded.value || !purchasesLoaded.value || ownLoosterDebt.value) return null
  const change = upcomingSeasonChange(settings.value, leagueClock.value)
  if (!change) return null
  const { contributedEuro, purchases: playerPurchases } = prizePoolLedger(currentPlayerName.value)
  const balanceEuro = prizePoolBalance(contributedEuro, playerPurchases, settings.value.shop.loosterPrizePoolShare, change.season.startDate)
  return balanceEuro < 0 ? { ...change, balanceEuro } : null
})

async function loadPrizePoolItems() {
  try {
    const response = await $fetch<{ items: PrizePoolItemRecord[] }>('/api/prize-pool-items')
    prizePoolItems.value = response.items ?? []
    prizePoolLoaded.value = true
  } catch {
    // Without the items the shop cannot tell; the server still checks every Looster.
    prizePoolLoaded.value = false
  }
}

watch(
  viewMode,
  (mode) => {
    if (mode === 'history') {
      void ensurePurchaseAssetsLoaded()
    }
  },
  { immediate: true },
)

watch(purchases, () => {
  if (viewMode.value === 'history') {
    void ensurePurchaseAssetsLoaded()
  }
})

watch(
  () => form.set,
  (nextSet) => {
    const normalizedSetCode = normalizeSetCode(nextSet)
    form.set = nextSet.trim().toUpperCase()
    void syncFormSetDetails(normalizedSetCode)
    if (cardEntryMode.value === 'manual' && manualCardEntries.value.some((entry) => entry.name.trim())) {
      scheduleManualCardLookup()
    }
  },
)

onMounted(() => {
  // Opened with 1–10 L-Points left: INSUFFICIENT FUNDS (the server checks the balance, server/api/unlocks/cat).
  if (user.value) void $fetch('/api/unlocks/cat', { method: 'POST' }).catch(() => {})
  resetManualCardEntries()
  void loadPurchases()
  void loadPrizePoolItems()
  void loadShopCards()
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('keydown', onAltKey)
  window.addEventListener('keyup', onAltKey)
  window.addEventListener('blur', onWindowBlur)
})

onBeforeUnmount(() => {
  if (manualCardLookupTimer) clearTimeout(manualCardLookupTimer)
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('keydown', onAltKey)
  window.removeEventListener('keyup', onAltKey)
  window.removeEventListener('blur', onWindowBlur)
})

// ── Dialogs ──────────────────────────────────────────────────────────────────

// Escape closes the topmost layer: the printing chooser, then the dialog.
// An open confirm question handles its own Escape (components/UI/ConfirmDialog.vue).
function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  // The scanner handles its own Escape (finish scanning, then review).
  if (scannerOpen.value) return
  if (confirmQuestion.value) return
  if (printingPicker.open) closePrintingPicker()
  else if (showModal.value) closePurchaseModal()
}

watch(showModal, (open) => {
  if (open) void nextTick(() => purchasePanel.value?.focus())
})

// ── History: the diamonds' key and the card preview ──────────────────────────

const PURCHASE_CATEGORY_ORDER: ShopItemCategory[] = ['booster', 'card', 'upgrade']

/** The kinds of purchase in the list, for the key above it. */
const shownPurchaseCategories = computed(() => {
  const shown = new Set(filteredPurchases.value.map((purchase) => purchaseCategory(purchase.type)))
  return PURCHASE_CATEGORY_ORDER.filter((category) => shown.has(category))
})

const cardPreview = reactive({ url: '', x: 0, y: 0 })
const PREVIEW_WIDTH = 260
const PREVIEW_HEIGHT = Math.round(PREVIEW_WIDTH * 88 / 63)

function placeCardPreview(x: number, y: number) {
  const right = x + 20
  cardPreview.x = right + PREVIEW_WIDTH > window.innerWidth ? Math.max(8, x - 20 - PREVIEW_WIDTH) : right
  cardPreview.y = Math.min(Math.max(y - PREVIEW_HEIGHT / 2, 8), Math.max(window.innerHeight - PREVIEW_HEIGHT - 8, 8))
}

function showCardPreview(purchase: LoosterPurchaseRecord, card: string, event: MouseEvent) {
  cardPreview.url = purchaseCardImages.value[getPurchaseCardLookupKey(purchase, card)]?.hoverUrl ?? ''
  if (cardPreview.url) placeCardPreview(event.clientX, event.clientY)
}

function moveCardPreview(event: MouseEvent) {
  if (cardPreview.url) placeCardPreview(event.clientX, event.clientY)
}

function hideCardPreview() {
  cardPreview.url = ''
}

watch(viewMode, hideCardPreview)

// Single cards show enlarged while Alt is held, as in the cardpool.
const altHeld = ref(false)
const hoveredShopCard = reactive({ name: '', url: '', x: 0, y: 0 })

/** The card under the mouse while Alt is held: one of a later season shows in colour then. */
function isShopCardPreviewed(name: string) {
  return altHeld.value && !!hoveredShopCard.url && hoveredShopCard.name === name
}
watch([altHeld, hoveredShopCard], () => {
  if (!altHeld.value || !hoveredShopCard.url) return hideCardPreview()
  cardPreview.url = hoveredShopCard.url
  placeCardPreview(hoveredShopCard.x, hoveredShopCard.y)
})

function onShopCardMove(event: PointerEvent, name: string, url: string | undefined) {
  tiltShopCard(event)
  if (event.pointerType !== 'mouse') return
  altHeld.value = event.altKey
  Object.assign(hoveredShopCard, { name, url: url ?? '', x: event.clientX, y: event.clientY })
}

function onShopCardLeave(event: PointerEvent) {
  resetShopCardTilt(event)
  hoveredShopCard.url = ''
}

function onAltKey(event: KeyboardEvent) {
  if (event.key !== 'Alt') return
  altHeld.value = event.type === 'keydown'
  // Alt on its own would focus the browser's menu (bar) while previewing.
  if (hoveredShopCard.url) event.preventDefault()
}

function onWindowBlur() {
  altHeld.value = false
}

// ── Single cards: 3D tilt towards the mouse, with a glow that follows it ──────
// After https://codepen.io/markmiro/pen/wbqMPa. Styles are set on the element
// itself, so moving the mouse does not re-render the page.

function tiltShopCard(event: PointerEvent) {
  if (event.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  // The frame stays flat, only the card in it turns: its bounds are steady to measure against.
  const frame = event.currentTarget as HTMLElement
  const card = frame.querySelector<HTMLElement>('.shop-card__tilt')
  const glow = frame.querySelector<HTMLElement>('.shop-card__glow')
  if (!card || !glow) return

  const bounds = frame.getBoundingClientRect()
  const x = event.clientX - bounds.left - bounds.width / 2
  const y = event.clientY - bounds.top - bounds.height / 2
  const angle = Math.log(Math.max(1, Math.hypot(x, y))) * 3
  card.style.transform = `scale3d(1.07, 1.07, 1.07) rotate3d(${y / 100}, ${-x / 100}, 0, ${angle}deg)`
  glow.style.backgroundImage = `radial-gradient(circle at ${x * 2 + bounds.width / 2}px ${y * 2 + bounds.height / 2}px, #ffffff55, #0000000f)`
}

function resetShopCardTilt(event: PointerEvent) {
  const frame = event.currentTarget as HTMLElement
  frame.querySelector<HTMLElement>('.shop-card__tilt')?.style.removeProperty('transform')
  frame.querySelector<HTMLElement>('.shop-card__glow')?.style.removeProperty('background-image')
}

// Average pull value per set (upper-case code), for sets opened often enough (api/shop/looster-values).
const loosterSetValues = ref<Record<string, { averageCents: number, opened: number }>>({})

async function loadLoosterSetValues() {
  const response = await $fetch<{ sets: Record<string, { averageCents: number, opened: number }> }>('/api/shop/looster-values').catch(() => null)
  if (response) loosterSetValues.value = response.sets
}

const formSetPullValue = computed(() => {
  const set = form.set.trim().toUpperCase()
  const value = set ? loosterSetValues.value[set] : undefined
  return value ? { set, ...value } : null
})

function openPurchaseModal() {
  void loadLoosterSetValues()
  successMessage.value = ''
  errorMessage.value = ''
  if (isAdmin.value && form.playerName === currentPlayerName.value) {
    form.playerName = selectablePlayers.value.find((name) => name !== currentPlayerName.value)
      ?? currentPlayerName.value
  }
  showModal.value = true
}

/** Upgrades the player has unlocked, and once-only cards (The Prismatic Piper) they bought. Loosters and other single cards can be bought again and again. */
function isShopItemOwned(item: ShopItem) {
  if (item.purchaseType === 'looster') return false
  if (item.category === 'card' && !isOnceOnlyShopCard(item.name)) return false
  return ownedItemTypes.value.has(item.purchaseType)
}

/** Not on sale yet. */
function isShopItemLocked(item: ShopItem) {
  return !isShopReleased(item.release, settings.value)
}

function canAffordShopItem(item: ShopItem) {
  return ownRemainingBalance.value >= item.cost
}

/** Upgrades and single cards, as opposed to Loosters. */
function isOneTimePurchase(purchase: LoosterPurchaseRecord) {
  return purchase.type.startsWith('card:')
    || (purchase.type !== 'looster' && getShopItemByType(purchase.type) !== null)
}

function getShopItemBadge(item: ShopItem) {
  if (isShopItemOwned(item)) return 'Owned'
  if (isShopItemLocked(item)) return shopReleaseLabel(item.release)
  return 'Available'
}

function getShopItemButtonLabel(item: ShopItem) {
  if (isShopItemOwned(item)) return 'Owned'
  if (isAdmin.value && item.purchaseType === 'looster') return 'Purchase for player'
  if (isHeldByLoosterDebt(item)) return 'Settle the prize pool first'
  if (!canAffordShopItem(item)) return 'Not enough L-Points'
  if (item.purchaseType === 'looster') return 'Purchase'
  if (item.category === 'card') return ownedCardCopies(item.name) > 0 ? 'Buy another' : 'Buy'
  return 'Unlock'
}

/** A player who owes the prize pool from before the season change buys no Loosters (admins record them for others). */
function isHeldByLoosterDebt(item: ShopItem) {
  return item.purchaseType === 'looster' && !isAdmin.value && Boolean(ownLoosterDebt.value)
}

function isShopItemActionDisabled(item: ShopItem) {
  const cannotAfford = !canAffordShopItem(item)
  const adminCanAssignLooster = isAdmin.value && item.purchaseType === 'looster'
  return isShopItemOwned(item)
    || isShopItemLocked(item)
    || isHeldByLoosterDebt(item)
    || (cannotAfford && !adminCanAssignLooster)
}

function openShopItem(item: ShopItem, event?: Event) {
  if (isShopItemActionDisabled(item) || packOpening.value) return
  selectedShopItemId.value = item.id

  if (item.purchaseType === 'looster') {
    playPackOpening(event)
    return
  }

  void buyShopItem(item)
}

/** The pack flies from the item's artwork; PackOpening opens the dialog when it is done (or skipped). */
function playPackOpening(event?: Event) {
  const item = (event?.currentTarget as HTMLElement | null)?.closest('.shop-item')
  const art = item?.querySelector('.booster-fan__card--center') ?? item?.querySelector('.shop-item__art')
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    openPurchaseModal()
    return
  }
  packOrigin.value = art?.getBoundingClientRect() ?? null
  packOpening.value = true
}

function onPackOpened() {
  packOpening.value = false
  dialogFromPack.value = true
  openPurchaseModal()
}

function closePurchaseModal() {
  showModal.value = false
  scannerOpen.value = false
  closePrintingPicker()
  if (editingPurchaseId.value) cancelEditPurchase()
}

async function submitPurchaseAndClose() {
  await submitPurchase()
  if (successMessage.value) {
    showModal.value = false
  }
}

/**
 * Buys an upgrade or a single card for the signed-in player. A card already in
 * their cardpool is bought as another copy, once they confirm they mean it.
 */
async function buyShopItem(item: ShopItem) {
  if (isShopItemActionDisabled(item) || !currentPlayerName.value) return
  if (item.purchaseType === MIMIC_TYPE) return await openMimicChest()

  const isCard = item.category === 'card'
  // The dialog covers the card, so it gets no pointerleave.
  hoveredShopCard.url = ''
  const verb = isCard ? 'Buy' : 'Unlock'
  const copies = isCard ? ownedCardCopies(item.name) : 0
  const confirmed = await askConfirm({
    eyebrow: isCard ? 'Single card' : 'Commander upgrade',
    title: item.name,
    message: `${verb} it for ${fmt(item.cost)} L-Points. You keep ${fmt(round3(ownRemainingBalance.value - item.cost))} L-Points afterwards.`,
    notice: isCard && isOnceOnlyShopCard(item.name)
      ? `You can buy ${item.name} only once, and it cannot be traded.`
      : copies > 0
        ? `You have ${copies === 1 ? 'this card' : `${copies} copies of this card`} in your cardpool already. Buy another copy anyway?`
        : undefined,
    confirmLabel: copies > 0 ? `Buy another for ${fmt(item.cost)} L-Pts` : `${verb} for ${fmt(item.cost)} L-Pts`,
  })
  if (!confirmed) return

  successMessage.value = ''
  errorMessage.value = ''
  savingPurchase.value = true

  try {
    await $fetch(`/api/players/${encodeURIComponent(currentPlayerName.value)}/purchases`, {
      method: 'POST',
      body: {
        name: item.name,
        type: item.purchaseType,
        date: today,
        set: '',
        set_name: '',
        priceEuro: 0,
        cards: [],
      },
    })

    successMessage.value = isCard ? `${item.name} is now in your cardpool.` : `${item.name} unlocked.`
    await loadPurchases()
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage ?? (isCard ? 'Failed to buy this card.' : 'Failed to unlock this upgrade.')
  } finally {
    savingPurchase.value = false
  }
}

/**
 * YOU SHOULD'VE CHECKED FOR TRAPS (utils/mimic): Mimic is no card. The app freezes, black, for
 * TRAP_MS; then the server is asked for the unlock. Nothing is bought, nothing joins the cardpool.
 */
const mimicTrap = ref(false)
async function openMimicChest() {
  hoveredShopCard.url = ''
  const confirmed = await askConfirm({ eyebrow: 'Single card', title: MIMIC_QUESTION, confirmLabel: 'Open it', cancelLabel: 'Leave it' })
  if (!confirmed || mimicTrap.value) return
  mimicTrap.value = true
  await new Promise((resolve) => setTimeout(resolve, TRAP_MS))
  try {
    await $fetch('/api/unlocks/mimic', { method: 'POST' })
  } catch {
    // Nothing to tell: the chest was empty.
  }
  mimicTrap.value = false
  void loadShopCards()
}

type PurchasesResponse = { purchases: LoosterPurchaseRecord[], tradedPoints: Record<string, number> }

const { refreshLPointBalance } = useLPointBalance()

// A trade completed while the shop is open can move L-Points.
const { tradeRevision } = useRealtimeNotifications()
const { lastChanged: lastChangedTrade } = useTradeDialog()
watch([tradeRevision, lastChangedTrade], async () => {
  const response = await $fetch<PurchasesResponse>('/api/purchases').catch(() => null)
  if (response) tradedPoints.value = response.tradedPoints ?? {}
})

async function loadPurchases() {
  loadingPurchases.value = true
  // Purchases (bought cards, returns, confirmed Loosters) change the cardpool too.
  void loadOwnCardpool()

  try {
    const response = await $fetch<PurchasesResponse>('/api/purchases')
    purchases.value = response.purchases ?? []
    tradedPoints.value = response.tradedPoints ?? {}
    purchasesLoaded.value = true
    // Bought, returned or confirmed: the balance in the top menu moves with it.
    void refreshLPointBalance()

    if (viewMode.value === 'history') {
      void ensurePurchaseAssetsLoaded()
    }
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage ?? 'Failed to load purchases.'
  } finally {
    loadingPurchases.value = false
  }
}

async function loadShopCards() {
  try {
    shopCards.value = await $fetch<ShopCards>('/api/shop/cards')
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage ?? 'Failed to load the single cards.'
    return
  }
  await loadShopCardImages()
}

async function loadShopCardImages() {
  const items = [...shopCards.value.released, ...shopCards.value.upcoming].flatMap((group) => group.items)
  // Mimic shows its own printing (utils/mimic).
  const mimic = items.find((item) => item.purchaseType === MIMIC_TYPE)
  if (mimic) shopCardImages.value = { ...shopCardImages.value, [mimic.name]: MIMIC_IMAGE }
  let missing = items.filter((item) => item.purchaseType !== MIMIC_TYPE).map((item) => item.name)
  // Cards the catalog has not seen yet are queued by the first lookup and there a little later.
  for (let attempt = 0; attempt < 4 && missing.length; attempt++) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 2000 * attempt))
    const cards = await fetchCardsByIdentifiers(missing.map((name) => ({ name })))
    const found: Record<string, string> = {}
    for (const name of missing) {
      const card = cards.get(cardIdentifierKey({ name }))
      const url = card ? getCardImageUrl(card, 'normal') : null
      if (url) found[name] = url
    }
    shopCardImages.value = { ...shopCardImages.value, ...found }
    missing = missing.filter((name) => !found[name])
  }
}

async function ensurePurchaseAssetsLoaded() {
  if (purchaseAssetsPromise) return purchaseAssetsPromise

  purchaseAssetsPromise = Promise.all([
    loadPurchaseCardImages(),
    loadPurchaseSetImages(),
  ]).then(() => undefined).finally(() => {
    purchaseAssetsPromise = null
  })

  return purchaseAssetsPromise
}

async function loadPurchaseCardImages() {
  const uniqueCards = [...new Map(
    purchases.value
      .flatMap((purchase) => purchase.cards.map((card) => ({
        card,
        setCode: getPurchaseCardSetCode(purchase, card),
      })))
      .filter((entry) => entry.card)
      .map((entry) => [getPurchaseCardLookupKeyByValues(entry.setCode, entry.card), entry] as const),
  ).values()]

  if (uniqueCards.length === 0) {
    loadingPurchaseCardImages.value = false
    scryfallCardProgress.loaded = 0
    scryfallCardProgress.total = 0
    return
  }

  loadingPurchaseCardImages.value = true
  scryfallCardProgress.loaded = 0
  scryfallCardProgress.total = uniqueCards.length

  try {
    const cardsByKey = await fetchCardsByIdentifiers(uniqueCards.map((entry) => ({
      name: entry.card,
      setCode: entry.setCode,
    })), {
      onProgress(loaded, total) {
        scryfallCardProgress.loaded = loaded
        scryfallCardProgress.total = total
      },
    })
    const nextImages: Record<string, PurchaseCardImage> = {
      ...purchaseCardImages.value,
    }
    const nextSortMeta: Record<string, PurchaseCardSortMeta> = {
      ...purchaseCardSortMeta.value,
    }

    for (const entry of uniqueCards) {
      const lookupKey = getPurchaseCardLookupKeyByValues(entry.setCode, entry.card)
      const card = cardsByKey.get(cardIdentifierKey({ name: entry.card, setCode: entry.setCode }))
      if (!card) continue

      const smallUrl = getCardImageUrl(card, 'small')
      const hoverUrl = getCardImageUrl(card, 'normal') ?? getCardImageUrl(card, 'large')
      if (!smallUrl && !hoverUrl) continue

      nextImages[lookupKey] = {
        smallUrl: smallUrl ?? hoverUrl ?? '',
        hoverUrl: hoverUrl ?? smallUrl ?? '',
        scryfallUrl: card.scryfall_uri ?? '',
      }

      nextSortMeta[lookupKey] = {
        rarity: card.rarity ?? '',
        colors: getCardSortColors(card),
      }
    }

    purchaseCardImages.value = nextImages
    purchaseCardSortMeta.value = nextSortMeta
  } finally {
    loadingPurchaseCardImages.value = false
  }
}

async function loadPurchaseSetImages() {
  const uniqueSetCodes = [...new Set(
    purchases.value.map((purchase) => purchase.set?.trim()).filter(Boolean),
  )] as string[]

  if (uniqueSetCodes.length === 0) {
    return
  }

  const resolvedSets = await Promise.all(uniqueSetCodes.map(async (setCode) => {
    const set = await fetchSetByCode(setCode)
    return [setCode, set] as const
  }))

  const nextImages: Record<string, PurchaseSetImage> = {
    ...purchaseSetImages.value,
  }

  for (const [setCode, set] of resolvedSets) {
    if (!set?.icon_svg_uri || !set?.scryfall_uri) continue

    nextImages[setCode] = {
      iconUrl: set.icon_svg_uri,
      scryfallUrl: set.scryfall_uri,
    }
  }

  purchaseSetImages.value = nextImages
}

function getSortedPurchaseCards(purchase: LoosterPurchaseRecord) {
  return [...purchase.cards].sort((left, right) => comparePurchaseCards(left, right, purchase))
}

function comparePurchaseCards(left: string, right: string, purchase?: LoosterPurchaseRecord) {
  const leftMeta = purchaseCardSortMeta.value[getPurchaseCardLookupKey(purchase, left)]
  const rightMeta = purchaseCardSortMeta.value[getPurchaseCardLookupKey(purchase, right)]

  const rarityDiff = getRarityRank(leftMeta?.rarity) - getRarityRank(rightMeta?.rarity)
  if (rarityDiff !== 0) return rarityDiff

  const colorDiff = compareColorOrder(leftMeta?.colors ?? [], rightMeta?.colors ?? [])
  if (colorDiff !== 0) return colorDiff

  return left.localeCompare(right)
}

function getRarityRank(rarity?: string) {
  switch (rarity) {
    case 'mythic':
      return 0
    case 'rare':
      return 1
    case 'uncommon':
      return 2
    case 'common':
      return 3
    case 'special':
      return 4
    case 'bonus':
      return 5
    default:
      return 6
  }
}

function getCardSortColors(card: ScryfallCard) {
  return [...(card.colors?.length ? card.colors : card.color_identity ?? [])]
}

function compareColorOrder(left: string[], right: string[]) {
  const leftClass = getColorClassRank(left)
  const rightClass = getColorClassRank(right)

  if (leftClass !== rightClass) return leftClass - rightClass

  const colorCountDiff = left.length - right.length
  if (colorCountDiff !== 0) return colorCountDiff

  const maxLength = Math.max(left.length, right.length)
  for (let index = 0; index < maxLength; index += 1) {
    const leftRank = getSingleColorRank(left[index])
    const rightRank = getSingleColorRank(right[index])

    if (leftRank !== rightRank) return leftRank - rightRank
  }

  return 0
}

function getColorClassRank(colors: string[]) {
  if (colors.length === 1) return 0
  if (colors.length > 1) return 1
  return 2
}

function getSingleColorRank(color?: string) {
  switch (color) {
    case 'W':
      return 0
    case 'U':
      return 1
    case 'B':
      return 2
    case 'R':
      return 3
    case 'G':
      return 4
    default:
      return 5
  }
}

function createManualCardEntry(name = ''): ManualCardEntry {
  return {
    id: nextManualCardEntryId++,
    name,
    card: null,
    exact: false,
    loading: false,
    printingsLoading: false,
  }
}

function resetManualCardEntries() {
  if (manualCardLookupTimer) clearTimeout(manualCardLookupTimer)
  manualCardLookupTimer = null
  manualCardEntries.value = [createManualCardEntry()]
}

function setCardEntryMode(mode: 'list' | 'manual') {
  if (cardEntryMode.value === mode) return

  if (mode === 'manual') {
    const names = form.cardsText
      .split(/[,\n\r]+/)
      .map((name) => name.trim())
      .filter(Boolean)
    manualCardEntries.value = [...names.map((name) => createManualCardEntry(name)), createManualCardEntry()]
    if (names.length > 0) scheduleManualCardLookup()
  } else {
    form.cardsText = manualCardEntries.value
      .map((entry) => entry.name.trim())
      .filter(Boolean)
      .join(', ')
  }

  cardEntryMode.value = mode
}

function updateManualCardName(index: number, name: string) {
  const entry = manualCardEntries.value[index]
  if (!entry) return
  entry.name = name
  entry.card = null
  entry.exact = false

  const last = manualCardEntries.value.at(-1)
  if (last?.name.trim()) manualCardEntries.value.push(createManualCardEntry())
  scheduleManualCardLookup()
}

function scheduleManualCardLookup() {
  if (manualCardLookupTimer) clearTimeout(manualCardLookupTimer)
  const namedEntries = manualCardEntries.value.filter((entry) => entry.name.trim() && !entry.exact)
  for (const entry of namedEntries) entry.loading = true

  manualCardLookupTimer = setTimeout(() => {
    void resolveManualCards()
  }, 1500)
}

async function resolveManualCards() {
  const requestId = ++manualCardLookupRequestId
  const namedEntries = manualCardEntries.value.filter((entry) => entry.name.trim() && !entry.exact)
  if (namedEntries.length === 0) return

  const names = [...new Set(namedEntries.map((entry) => entry.name.trim()))]
  const results = await fetchCardsByName(names, { setCode: form.set.trim() || undefined }).catch(() => new Map<string, ScryfallCard | null>())
  if (requestId !== manualCardLookupRequestId) return

  for (const entry of namedEntries) {
    entry.card = results.get(entry.name.trim()) ?? null
    entry.loading = false
  }
}

async function openPrintingPicker(index: number) {
  const entry = manualCardEntries.value[index]
  if (!entry?.name.trim()) return

  printingPicker.open = true
  printingPicker.entryIndex = index
  printingPicker.loading = true
  printingPicker.printings = []
  entry.printingsLoading = true

  const printings = await fetchCardPrintingsByName(entry.name.trim())
  if (printingPicker.entryIndex === index) {
    printingPicker.printings = printings
    printingPicker.loading = false
  }
  entry.printingsLoading = false
}

function closePrintingPicker() {
  printingPicker.open = false
  printingPicker.entryIndex = -1
  printingPicker.loading = false
  printingPicker.printings = []
}

function selectPrinting(card: ScryfallCard) {
  const entry = manualCardEntries.value[printingPicker.entryIndex]
  if (entry) {
    entry.name = card.name
    entry.card = card
    entry.exact = true
  }
  closePrintingPicker()
}

/**
 * The scanner's Done: the cards go into the one-by-one list after those already
 * entered, each with the printing the scanner found, so they can still be checked
 * and changed before the purchase is confirmed. Nothing is saved yet.
 */
async function addScannedCards(cards: ScannedCard[]): Promise<ScanSaveResult> {
  const identify = (card: ScannedCard) => ({ name: card.name, id: card.printing?.id, setCode: card.printing?.set })
  const withPrinting = cards.filter((card) => card.printing)
  const found = withPrinting.length
    ? await fetchCardsByIdentifiers(withPrinting.map(identify)).catch(() => new Map<string, ScryfallCard | null>())
    : new Map<string, ScryfallCard | null>()

  if (cardEntryMode.value === 'list') setCardEntryMode('manual')
  const scanned = cards.map((card) => {
    const entry = createManualCardEntry(card.name)
    const printing = card.printing ? found.get(cardIdentifierKey(identify(card))) ?? null : null
    if (printing) {
      entry.card = printing
      entry.exact = true
    }
    return entry
  })
  manualCardEntries.value = [
    ...manualCardEntries.value.filter((entry) => entry.name.trim()),
    ...scanned,
    createManualCardEntry(),
  ]
  // Cards without a known printing are looked up by name, like typed ones.
  if (scanned.some((entry) => !entry.exact)) scheduleManualCardLookup()

  scannerOpen.value = false
  return { added: cards.length, cards: cards.length }
}

function getSubmittedCards() {
  if (cardEntryMode.value === 'list') return form.cardsText
  return manualCardEntries.value
    .map((entry) => entry.name.trim())
    .filter(Boolean)
}

function getSubmittedCardPrintings(): LoosterCardPrinting[] {
  if (cardEntryMode.value === 'list') return formCardPrintings.value

  return manualCardEntries.value
    .filter((entry) => entry.name.trim() && entry.card?.scryfall_uri)
    .map((entry) => ({
      name: entry.name.trim(),
      scryfallUrl: entry.card!.scryfall_uri,
      setCode: entry.card!.set,
    }))
}

async function submitPurchase() {
  successMessage.value = ''
  errorMessage.value = ''

  if (!form.playerName) {
    errorMessage.value = 'A player is required.'
    return
  }

  // Editing keeps an older Looster's set; the server checks a changed one.
  if (standardSetsOnly.value && !editingPurchaseId.value && !isStandardSet(form.set)) {
    errorMessage.value = form.set.trim()
      ? `${form.set.trim().toUpperCase()} was never Standard legal: a Looster has to come from a core set or Standard expansion.`
      : 'Name the set of the Looster: only sets that were once Standard legal are allowed.'
    return
  }

  // A new set opens with the league's draft of it. Admins editing a saved Looster are not held.
  if (formSetLock.value && !editingPurchaseId.value) {
    errorMessage.value = draftLockMessage(formSetLock.value)
    return
  }

  if (formLoosterDebt.value && formLoosterDebtHolds.value) {
    errorMessage.value = loosterDebtMessage(formLoosterDebt.value, form.playerName === currentPlayerName.value)
    return
  }

  if (!editingPurchaseId.value && witnessRequired.value && !form.witness) {
    errorMessage.value = 'Name the witness who saw the Looster opened.'
    return
  }

  savingPurchase.value = true

  try {
    const isEditing = Boolean(editingPurchaseId.value)
    await $fetch(isEditing
      ? `/api/players/${encodeURIComponent(form.playerName)}/purchases/${encodeURIComponent(editingPurchaseId.value)}`
      : `/api/players/${encodeURIComponent(form.playerName)}/purchases`, {
      method: isEditing ? 'PUT' : 'POST',
      body: {
        name: 'Looster',
        type: 'looster',
        date: form.date,
        set: form.set,
        set_name: form.setName,
        priceEuro: form.priceEuro,
        cards: getSubmittedCards(),
        cardPrintings: getSubmittedCardPrintings(),
        ...(!isEditing && form.witness ? { witness: form.witness } : {}),
      },
    })

    successMessage.value = isEditing
      ? 'Purchase updated.'
      : form.witness
        ? `Looster saved. ${displayName(form.witness)} is asked to confirm it: its cards join the cardpool once they do.`
        : 'Purchase saved.'
    if (isEditing) cancelEditPurchase()
    resetPurchaseFormSetFields()
    form.cardsText = ''
    formCardPrintings.value = []
    resetManualCardEntries()
    form.date = today
    await Promise.all([loadPurchases(), refreshPendingLoosters()])
    // Best-effort only: display card art from the selected set when Scryfall can find it.
    void ensurePurchaseAssetsLoaded()
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage ?? 'Failed to save purchase.'
  } finally {
    savingPurchase.value = false
  }
}

function startEditPurchase(purchase: LoosterPurchaseRecord) {
  editingPurchaseId.value = purchase.id
  form.playerName = purchase.playerName
  form.date = purchase.date
  form.set = purchase.set
  form.setName = purchase.set_name
  form.priceEuro = purchase.priceEuro
  form.cardsText = purchase.cards.join(', ')
  formCardPrintings.value = purchase.cardPrintings ?? []
  cardEntryMode.value = 'manual'
  manualCardEntries.value = [...purchase.cards.map((card) => createManualCardEntry(card)), createManualCardEntry()]
  if (purchase.cards.length > 0) scheduleManualCardLookup()
  errorMessage.value = ''
  showModal.value = true
}

function cancelEditPurchase() {
  editingPurchaseId.value = ''
  form.date = today
  form.set = ''
  form.setName = ''
  form.priceEuro = null
  form.cardsText = ''
  formCardPrintings.value = []
  cardEntryMode.value = 'list'
  resetManualCardEntries()
}

// ── Returns: a player asks an admin to take a purchase back ──────────────────

const returningPurchaseId = ref('')

function isOwnPurchase(purchase: LoosterPurchaseRecord) {
  return Boolean(currentPlayerName.value) && purchase.playerName.toLowerCase() === currentPlayerName.value.toLowerCase()
}

async function requestReturn(purchase: LoosterPurchaseRecord) {
  if (purchaseReturnBlock(purchase) || returningPurchaseId.value) return
  const confirmed = await askConfirm({
    eyebrow: 'Return a purchase',
    title: `Return ${purchase.name}?`,
    message: `An admin confirms or denies the return. If they confirm, ${describeReturnEffect(purchase)}`,
    confirmLabel: 'Request return',
  })
  if (!confirmed) return

  successMessage.value = ''
  errorMessage.value = ''
  returningPurchaseId.value = purchase.id
  try {
    await $fetch(`/api/players/${encodeURIComponent(purchase.playerName)}/purchases/${encodeURIComponent(purchase.id)}/return`, { method: 'POST' })
    successMessage.value = `Return of ${purchase.name} requested. You are notified once an admin decides.`
    await loadPurchases()
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage ?? 'Failed to request the return.'
  } finally {
    returningPurchaseId.value = ''
  }
}

async function withdrawReturn(purchase: LoosterPurchaseRecord) {
  if (returningPurchaseId.value) return
  successMessage.value = ''
  errorMessage.value = ''
  returningPurchaseId.value = purchase.id
  try {
    await $fetch(`/api/players/${encodeURIComponent(purchase.playerName)}/purchases/${encodeURIComponent(purchase.id)}/return`, { method: 'DELETE' })
    successMessage.value = `Return of ${purchase.name} withdrawn.`
    await loadPurchases()
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage ?? 'Failed to withdraw the return.'
    await loadPurchases()
  } finally {
    returningPurchaseId.value = ''
  }
}

async function deletePurchase(purchase: LoosterPurchaseRecord) {
  const confirmed = await askConfirm({
    eyebrow: 'Purchase history',
    title: 'Delete this purchase?',
    message: `${displayName(purchase.playerName)}'s ${purchase.name} from ${purchase.date} is removed from the history.`,
    confirmLabel: 'Delete purchase',
    danger: true,
  })
  if (!confirmed) return

  successMessage.value = ''
  errorMessage.value = ''
  deletingPurchaseId.value = purchase.id

  try {
    await $fetch(`/api/players/${encodeURIComponent(purchase.playerName)}/purchases/${encodeURIComponent(purchase.id)}`, {
      method: 'DELETE',
    })

    if (editingPurchaseId.value === purchase.id) {
      cancelEditPurchase()
    }

    successMessage.value = 'Purchase deleted.'
    await loadPurchases()
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage ?? 'Failed to delete purchase.'
  } finally {
    deletingPurchaseId.value = ''
  }
}

function onImportFileChange(event: Event) {
  const input = event.target as HTMLInputElement | null
  const file = input?.files?.[0] ?? null
  importFile.value = file
  importFileName.value = file?.name ?? ''
}

async function importPurchasesFromFile() {
  if (!importFile.value) return

  successMessage.value = ''
  errorMessage.value = ''
  importingPurchases.value = true

  try {
    const raw = await importFile.value.text()
    const parsed = JSON.parse(raw)
    const entries = Array.isArray(parsed) ? parsed : parsed?.entries

    if (!Array.isArray(entries)) {
      throw new Error('The JSON file must contain an array of purchase entries.')
    }

    const normalizedEntries = entries.map((entry: any) => ({
      player: entry?.player,
      date: entry?.date,
      set: entry?.set,
      set_name: entry?.set_name,
      priceEuro: entry?.priceEuro,
      cards: Array.isArray(entry?.cards) ? entry.cards : [],
      name: entry?.name,
      type: entry?.type,
    }))

    const response = await $fetch<{ importedCount: number }>('/api/purchases/import', {
      method: 'POST',
      body: {
        entries: normalizedEntries,
      },
    })

    successMessage.value = `Imported ${response.importedCount} purchase${response.importedCount === 1 ? '' : 's'}.`
    importFile.value = null
    importFileName.value = ''
    if (importFileInput.value) importFileInput.value.value = ''
    await loadPurchases()
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage
      ?? error?.message
      ?? 'Failed to import purchases.'
  } finally {
    importingPurchases.value = false
  }
}

function fmt(value: number) {
  if (value === 0) return '0'
  return value % 1 === 0 ? String(value) : value.toFixed(3).replace(/\.?0+$/, '')
}

function round3(value: number) {
  return Math.round(value * 1000) / 1000
}

function normalizeSetCode(value: string) {
  return value.trim().toLowerCase()
}

function getPurchaseCardLookupKeyByValues(setCode: string, cardName: string) {
  return `${normalizeSetCode(setCode)}::${cardName.trim().toLowerCase()}`
}

function getPurchaseCardLookupKey(purchase: LoosterPurchaseRecord | undefined, cardName: string) {
  return getPurchaseCardLookupKeyByValues(
    purchase ? getPurchaseCardSetCode(purchase, cardName) : '',
    cardName,
  )
}

function getPurchaseCardSetCode(purchase: LoosterPurchaseRecord, cardName: string) {
  const storedPrinting = purchase.cardPrintings?.find((printing) =>
    printing.name.trim().toLowerCase() === cardName.trim().toLowerCase(),
  )
  return storedPrinting?.setCode || purchase.set
}

function getPurchaseCardScryfallUrl(purchase: LoosterPurchaseRecord, cardName: string) {
  const storedPrinting = purchase.cardPrintings?.find((printing) =>
    printing.name.trim().toLowerCase() === cardName.trim().toLowerCase(),
  )
  return storedPrinting?.scryfallUrl
    ?? purchaseCardImages.value[getPurchaseCardLookupKey(purchase, cardName)]?.scryfallUrl
    ?? ''
}

function getMostRecentPriceForSet(setCode: string) {
  const normalizedSetCode = normalizeSetCode(setCode)
  const match = purchases.value.find((purchase) => normalizeSetCode(purchase.set) === normalizedSetCode)
  return match?.priceEuro ?? null
}

function resetPurchaseFormSetFields() {
  form.set = ''
  form.setName = ''
  form.priceEuro = null
  formAutofill.setName = ''
  formAutofill.priceEuro = null
}

async function syncFormSetDetails(setCode: string) {
  const requestId = ++setAutofillRequestId

  if (!setCode) {
    if (form.setName === formAutofill.setName) form.setName = ''
    if (form.priceEuro === formAutofill.priceEuro) form.priceEuro = null
    formAutofill.setName = ''
    formAutofill.priceEuro = null
    return
  }

  const recentPrice = getMostRecentPriceForSet(setCode)
  if (form.priceEuro == null || form.priceEuro === formAutofill.priceEuro) {
    form.priceEuro = recentPrice
    formAutofill.priceEuro = recentPrice
  }

  const set = await fetchSetByCode(setCode)
  if (requestId !== setAutofillRequestId) return

  const nextSetName = set?.name ?? ''
  if (!form.setName || form.setName === formAutofill.setName) {
    form.setName = nextSetName
    formAutofill.setName = nextSetName
  }
}
</script>

<style lang="scss" scoped>
// Same tones as the trade dialog.
$done-color: #8fbf73;
$faulty-color: #e0605a;

// ── Layout shell ──────────────────────────────────────────────────────────────

.shop {
  width: min(1100px, 100%);
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: $spacing-6;
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

// ── The purse: ledger-style summary strip ────────────────────────────────────

.shop-purse {
  align-self: center;
  display: flex;
  gap: 1px;
  background: rgba($color-accent, 0.14);
  box-shadow: $shadow-md;

  &__item {
    min-width: 9rem;
    padding: $spacing-3 $spacing-6;
    background: linear-gradient(180deg, #14110e, #0a0908);
    text-align: center;

    dt {
      @include ui-label(0.62rem);
      letter-spacing: 0.2em;
      color: $color-text-muted;
    }

    dd {
      margin-top: 2px;
      font-family: $font-family-ui;
      font-size: $font-size-2xl;
      font-weight: $font-weight-semibold;
      color: $color-accent;
      font-variant-numeric: tabular-nums;
      line-height: 1.2;

      small {
        @include ui-label(0.6rem);
        color: $color-text-muted;
      }
    }
  }

  &__value--low {
    color: $faulty-color !important;
  }
}

// ── Messages ──────────────────────────────────────────────────────────────────

.shop-msg {
  padding: $spacing-2 $spacing-4;
  border-left: 3px solid currentColor;
  font-size: $font-size-sm;

  &--success {
    background: rgba($done-color, 0.08);
    color: $done-color;
  }

  &--error {
    background: rgba($faulty-color, 0.08);
    color: $faulty-color;
  }
}

// ── Loosters to confirm (witness, admins) ────────────────────────────────────

.shop-witness {
  display: flex;
  flex-direction: column;
  gap: $spacing-3;
  padding: $spacing-4;
  border: 1px solid rgba($color-danger, 0.45);
  border-left: 3px solid $color-danger;
  background: rgba($color-danger, 0.06);

  &__head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: $spacing-2;
  }

  &__title {
    margin: 0;
    @include ui-label(0.78rem);
    color: $color-text;
  }

  &__sub {
    margin: 0;
    font-size: $font-size-xs;
    color: $color-text-muted;
  }

  &__list {
    display: flex;
    flex-direction: column;
    gap: $spacing-2;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  &__item {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: $spacing-3;
    padding: $spacing-2 $spacing-3;
    border: 1px solid $border-color;
    background: rgba(0, 0, 0, 0.25);
  }

  &__what {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  &__buyer {
    margin: 0;
    font-weight: $font-weight-semibold;
    color: $color-text;
  }

  &__looster {
    margin: 0;
    font-size: $font-size-sm;
    color: $color-text-muted;
  }

  &__state {
    margin: 0;
    @include ui-label(0.6rem);
    color: $color-warning;

    &--declined {
      color: $faulty-color;
    }
  }

  &__actions {
    display: flex;
    gap: $spacing-2;
  }
}

// ── View toggle ───────────────────────────────────────────────────────────────

.shop-tabs {
  align-self: center;
  @include sort-toggle-group;
}

.shop-tab {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2;
  padding: 8px 20px;
  @include sort-toggle;
  font-size: 0.72rem;

  &--active {
    @include sort-toggle-active;
  }

  &__count {
    min-width: 18px;
    padding: 0 5px;
    background: rgba(255, 255, 255, 0.08);
    font-size: 0.62rem;
    line-height: 16px;
    text-align: center;
  }

  &--active &__count {
    background: rgba($color-text-inverse, 0.18);
  }
}

// ── Sections ──────────────────────────────────────────────────────────────────

// Room between the shop's sections (on top of .shop's gap).
.shop-section + .shop-section {
  margin-top: $spacing-8;
}

.shop-section__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: $spacing-3 $spacing-6;
  margin-bottom: $spacing-6;
  padding-bottom: $spacing-2;
  border-bottom: 1px solid rgba($color-accent, 0.18);
}

.shop-section__title {
  display: inline-flex;
  align-items: center;
  gap: $spacing-3;
  font-size: $font-size-xl;
}

.shop-section__count {
  min-width: 26px;
  padding: 1px 8px;
  background: rgba(255, 255, 255, 0.06);
  font-family: $font-family-ui;
  font-size: $font-size-sm;
  color: $color-text-muted;
  text-align: center;
}

.shop-section__hint {
  font-size: $font-size-xs;
  color: $color-text-muted;
}

.shop-sets-link {
  font-size: $font-size-xs;
  text-decoration: underline;
  text-underline-offset: 3px;
}

// Only where there is a mouse to hover with.
@media (hover: none) {
  .shop-section__hint-mouse {
    display: none;
  }
}

// ── Shop floor ────────────────────────────────────────────────────────────────

.shop-floor {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: $spacing-6;
}

.shop-item {
  position: relative;
  display: flex;
  flex-direction: column;
  border: 1px solid rgba(0, 0, 0, 0.6);
  border-top: 2px solid rgba($color-accent, 0.6);
  background:
    radial-gradient(120% 50% at 50% 0%, rgba($color-accent, 0.06), transparent 60%),
    linear-gradient(180deg, #14110e, #0a0908 55%);
  box-shadow:
    0 1.2rem 3rem -1rem rgba(0, 0, 0, 0.8),
    inset 0 0 0 3px rgba(10, 9, 8, 0.9),
    inset 0 0 0 4px rgba($color-accent, 0.08);
  cursor: pointer;
  user-select: none;
  transition: transform $transition-base, box-shadow $transition-base, border-color $transition-base;

  &--upgrade {
    border-top-color: rgba($color-primary-light, 0.6);
  }

  &:hover:not(.shop-item--disabled),
  &:focus-visible {
    transform: translateY(-4px);
    box-shadow:
      0 1.6rem 3.4rem -1rem rgba(0, 0, 0, 0.9),
      0 0 26px rgba($color-accent, 0.08),
      inset 0 0 0 3px rgba(10, 9, 8, 0.9),
      inset 0 0 0 4px rgba($color-accent, 0.18);

    .booster-fan__card--center {
      box-shadow:
        0 0 26px rgba($color-accent, 0.3),
        0 8px 22px rgba(0, 0, 0, 0.7);
    }

    .booster-fan__card--left { transform: rotate(-26deg); }
    .booster-fan__card--right { transform: rotate(26deg); }
  }

  &:focus-visible {
    outline: 1px solid rgba($color-accent, 0.65);
    outline-offset: 3px;
  }

  &--disabled {
    cursor: not-allowed;

    .shop-item__art,
    .shop-item__name {
      filter: saturate(0.35) brightness(0.7);
    }
  }
}

.shop-item__corner {
  position: absolute;
  z-index: 1;
  width: 14px;
  height: 14px;
  border: 0 solid rgba($color-accent, 0.6);
  pointer-events: none;

  &--tl { top: 8px; left: 8px; border-top-width: 1px; border-left-width: 1px; }
  &--tr { top: 8px; right: 8px; border-top-width: 1px; border-right-width: 1px; }
}

.shop-item__art {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 180px;
  background: radial-gradient(60% 70% at 50% 85%, rgba($color-primary, 0.3), transparent 70%);
  border-bottom: 1px solid $border-color;

  .shop-item--upgrade & {
    background: radial-gradient(60% 70% at 50% 85%, rgba($color-accent, 0.14), transparent 70%);
  }
}

// ── Booster fan: three cards, the front one blood with a gilt sigil ──────────

.booster-fan {
  position: relative;
  width: 200px;
  height: 130px;

  &__card {
    position: absolute;
    bottom: 0;
    width: 74px;
    height: 104px;
    transform-origin: bottom center;
    transition: transform $transition-base, box-shadow $transition-base;

    &--left,
    &--right {
      border: 1px solid rgba($color-accent, 0.35);
      background:
        repeating-linear-gradient(45deg, rgba($color-accent, 0.05) 0 1px, transparent 1px 7px),
        linear-gradient(160deg, #1b1713, #0a0908);
      box-shadow: 0 6px 16px rgba(0, 0, 0, 0.6);
    }

    &--left {
      left: 6px;
      z-index: 1;
      transform: rotate(-22deg);
    }

    &--right {
      right: 6px;
      z-index: 2;
      transform: rotate(22deg);
    }

    &--center {
      left: 63px;
      z-index: 3;
      display: grid;
      place-items: center;
      border: 1px solid rgba($color-accent, 0.7);
      background: linear-gradient(180deg, #7a0b0b, #3e0505);
      box-shadow:
        inset 0 0 0 3px rgba(0, 0, 0, 0.35),
        inset 0 0 0 4px rgba($color-accent, 0.3),
        0 0 20px rgba($color-accent, 0.15),
        0 8px 22px rgba(0, 0, 0, 0.65);
      transform: translateY(-8px);
    }
  }

  &--upgrade &__card--center {
    background: linear-gradient(180deg, #2a2219, #100d0a);
  }

  &__glyph {
    font-size: 1.6rem;
    color: $color-accent;
    text-shadow: 0 0 14px rgba($color-accent, 0.55);
  }

  // A smaller fan for the dialog's head.
  &--small {
    width: 120px;
    height: 78px;

    .booster-fan__card {
      width: 44px;
      height: 62px;
    }

    .booster-fan__card--left { left: 4px; }
    .booster-fan__card--right { right: 4px; }
    .booster-fan__card--center { left: 38px; transform: translateY(-5px); }
    .booster-fan__glyph { font-size: 1rem; }
  }
}

// ── Item body & footer ────────────────────────────────────────────────────────

.shop-item__body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: $spacing-2;
  padding: $spacing-4 $spacing-4 $spacing-3;
}

.shop-item__type-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-2;
}

.shop-item__type {
  @include ui-label(0.62rem);
  letter-spacing: 0.2em;
  color: $color-accent;

  .shop-item--upgrade & {
    color: $color-primary-light;
  }
}

.shop-item__badge {
  padding: 1px 8px;
  @include ui-label(0.58rem);
  letter-spacing: 0.14em;
  background: rgba(255, 255, 255, 0.06);
  color: $color-text-muted;

  &--available {
    background: rgba($done-color, 0.14);
    color: $done-color;
  }

  &--owned {
    background: rgba($color-accent, 0.14);
    color: $color-accent;
  }

  &--locked {
    border: 1px dashed $border-color-strong;
    background: transparent;
  }
}

.shop-item__name {
  font-family: $font-family-ornament;
  font-size: $font-size-2xl;
  font-weight: $font-weight-normal;
  line-height: 1.15;
  letter-spacing: 0.02em;
  color: $color-text;
}

.shop-item__desc {
  font-size: $font-size-xs;
  line-height: 1.6;
  color: $color-text-muted;
}

.shop-item__footer {
  display: flex;
  min-height: 4.6rem; // room for a two-line button, so the footers in a row line up
  align-items: center;
  justify-content: space-between;
  gap: $spacing-3;
  padding: $spacing-3 $spacing-4;
  border-top: 1px solid $border-color;
  background: rgba(0, 0, 0, 0.35);
}

.shop-item__price {
  display: flex;
  align-items: baseline;
  gap: 5px;
  white-space: nowrap; // "L-Pts" would break at its hyphen

  // Next to a button: the unit goes under the amount, so four digits still leave the button its room.
  .shop-item__footer & {
    flex: none;
    flex-direction: column;
    gap: 4px;
  }

  &-amount {
    font-family: $font-family-ui;
    font-size: $font-size-2xl;
    font-weight: $font-weight-semibold;
    line-height: 1;
    color: $color-accent;
    font-variant-numeric: tabular-nums;
  }

  &-unit {
    @include ui-label(0.6rem);
    color: $color-text-muted;
  }
}

.shop-item__buy {
  padding: 8px 14px;
  text-wrap: balance; // long labels break into two even lines on narrow cards
  @include button-major(0.66rem, 0.16em);
}

// ── Single cards ──────────────────────────────────────────────────────────────

.shop-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
  gap: $spacing-6 $spacing-4;
  margin: 0;
  padding: 0;
  list-style: none;
}

// Each season in a panel of its own, headed by its number and whether it is on sale.
.shop-season {
  padding: $spacing-4 $spacing-6 $spacing-6;
  background: rgba(0, 0, 0, 0.22);

  & + & {
    margin-top: $spacing-8;
  }

  &__head {
    display: flex;
    align-items: center;
    gap: $spacing-3;
    margin-bottom: $spacing-4;
  }

  &__title {
    font-size: $font-size-lg;
    color: $color-accent;
    white-space: nowrap;
  }

  &__rule {
    flex: 1;
    @include rule;
  }

  &__tag {
    padding: 2px 10px;
    border: 1px solid rgba($color-accent, 0.4);
    @include ui-label(0.62rem);
    letter-spacing: 0.12em;
    color: $color-accent;
    white-space: nowrap;
  }

  // Later seasons: quieter, so the cards on sale stand out.
  &--upcoming {
    background: rgba(0, 0, 0, 0.12);
  }

  &--upcoming &__title,
  &--upcoming &__tag {
    color: $color-text-muted;
  }

  &--upcoming &__tag {
    border-style: dashed;
    border-color: $border-color-strong;
  }

  &--upcoming &__rule {
    @include rule($color-text-muted, 0.3);
  }
}

.shop-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-2;
  text-align: center;

  &__art {
    position: relative;
    width: 100%;
    perspective: 900px;

    &:hover {
      z-index: 1; // the raised card lies over its neighbours
    }
  }

  // Above the raised card's shadow, which would dim the text.
  &__name,
  &__rule,
  &__teaser {
    position: relative;
    z-index: 2;
  }

  &__tilt {
    position: relative;
    border-radius: 4.75% / 3.5%;
    box-shadow: 0 8px 22px rgba(0, 0, 0, 0.6);
    transition: transform 300ms ease-out, box-shadow 300ms ease-out;
  }

  &__art:hover &__tilt {
    box-shadow: 0 10px 28px 6px rgba(0, 0, 0, 0.7);
    transition-duration: 150ms;
  }

  &__glow {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
  }

  &__img {
    display: block;
    width: 100%;
    aspect-ratio: 63 / 88;
    border-radius: 4.75% / 3.5%;

    &--plate {
      display: grid;
      place-items: center;
      padding: $spacing-3;
      border: 1px solid rgba($color-accent, 0.35);
      background: linear-gradient(160deg, #1b1713, #0a0908);
      font-size: $font-size-sm;
      color: $color-text-muted;
    }
  }

  &__name {
    flex: 1;
    font-size: $font-size-sm;
    line-height: 1.3;
    color: $color-text;
  }

  &__buy {
    width: 100%;
  }

  &__rule {
    @include ui-label(0.58rem);
    letter-spacing: 0.1em;
    color: $color-warning;
  }

  &__teaser {
    width: 100%;
    padding: 6px 8px;
    border: 1px dashed $border-color-strong;
    @include ui-label(0.62rem);
    letter-spacing: 0.12em;
    color: $color-text-muted;
  }

  // Later seasons' cards: greyed out until they go on sale, in colour while Alt previews them.
  &__img {
    transition: filter 200ms ease-out;
  }

  &--upcoming &__img {
    filter: grayscale(1) brightness(0.75);
  }

  &--upcoming.shop-card--previewed &__img {
    filter: none;
  }

  // Cards already in the player's cardpool: framed, with a ribbon over the art.
  &--owned &__tilt {
    box-shadow: 0 0 0 2px $color-warning, 0 8px 22px rgba(0, 0, 0, 0.6);
  }

  &--owned &__art:hover &__tilt {
    box-shadow: 0 0 0 2px $color-warning, 0 10px 28px 6px rgba(0, 0, 0, 0.7);
  }

  &__owned {
    position: absolute;
    top: 8%;
    left: 50%;
    z-index: 1;
    transform: translateX(-50%);
    max-width: 92%;
    padding: 3px 8px;
    border: 1px solid rgba($color-warning, 0.7);
    border-radius: 2px;
    background: rgba(0, 0, 0, 0.82);
    @include ui-label(0.56rem);
    letter-spacing: 0.1em;
    white-space: nowrap;
    color: $color-warning;
    pointer-events: none;
  }
}

// ── Buttons (same look as the trade dialog's) ────────────────────────────────

.shop-button {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: $spacing-2;
  padding: 9px 18px;
  border: 1px solid rgba($border-color, 0.8);
  border-radius: $border-radius-md;
  background: rgba($color-bg-elevated, 0.7);
  color: $color-text-muted;
  font: inherit;
  font-size: $font-size-sm;
  font-weight: $font-weight-semibold;
  cursor: pointer;
  transition: background $transition-fast, color $transition-fast, border-color $transition-fast;

  &:hover:not(:disabled),
  &:focus-visible,
  &:focus-within {
    color: $color-text;
    border-color: rgba($color-accent, 0.4);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  &--primary {
    padding: 11px 22px;
    @include button-major;
  }

  &--minor {
    padding: 7px 16px;
    @include button-minor;
  }

  &--quiet {
    background: transparent;
    border-color: rgba($border-color, 0.6);
  }

  &--small {
    padding: 4px 12px;
    font-size: $font-size-xs;
  }

  &--danger {
    background: transparent;
    border-color: rgba($color-danger, 0.4);
    color: $faulty-color;

    &:hover:not(:disabled),
    &:focus-visible {
      background: rgba($color-danger, 0.1);
      border-color: rgba($color-danger, 0.6);
      color: $faulty-color;
    }
  }

  &--file {
    max-width: 18rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

// ── History: filters, import, sync ───────────────────────────────────────────

.shop-filters {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-3;
}

.shop-filter {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2;

  &__label {
    @include ui-label(0.62rem);
    color: $color-text-muted;
  }

  &__select {
    min-width: 11rem;
    padding: 6px 10px;
    border: 1px solid $border-color-strong;
    border-radius: 0;
    background: rgba(3, 3, 3, 0.85);
    color: $color-text;
    font: inherit;
    font-size: $font-size-sm;
    cursor: pointer;

    &:focus {
      outline: none;
      border-color: $color-accent;
    }
  }
}

// Gear button that opens the admin bulk import (same as on /gameList).
.shop-admin-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  align-self: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 0;
  background: none;
  color: $color-text-muted;
  cursor: pointer;
  transition: color $transition-fast, border-color $transition-fast;

  &:hover,
  &:focus-visible {
    outline: none;
    color: $color-accent-light;
    border-color: rgba($color-accent, 0.6);
  }

  &--open {
    color: $color-accent;
    border-color: rgba($color-accent, 0.4);
  }
}

.shop-import {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-3 $spacing-6;
  margin-bottom: $spacing-6;
  padding: $spacing-4;
  border: 1px solid rgba(0, 0, 0, 0.6);
  border-left: 2px solid rgba($color-accent, 0.6);
  background: rgba($color-bg-sunken, 0.75);
  box-shadow:
    inset 0 6px 14px -6px rgba(0, 0, 0, 0.9),
    inset 0 0 24px rgba(0, 0, 0, 0.55);

  &__copy {
    flex: 1 1 300px;
  }

  &__eyebrow {
    @include ui-label(0.6rem);
    letter-spacing: 0.24em;
    color: $color-accent;
  }

  &__title {
    font-size: $font-size-base;
  }

  &__text {
    margin-top: 2px;
    font-size: $font-size-xs;
    color: $color-text-muted;

    code {
      padding: 0 4px;
      background: rgba(255, 255, 255, 0.06);
      color: $color-accent-light;
    }
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    gap: $spacing-2;
  }
}

.shop-empty {
  padding: $spacing-6;
  border: 1px dashed $border-color;
  color: $color-text-muted;
  font-size: $font-size-sm;
  text-align: center;
}

.shop-sync {
  margin-bottom: $spacing-4;

  &__meta {
    display: flex;
    justify-content: space-between;
    gap: $spacing-3;
    margin-bottom: $spacing-2;
    @include ui-label(0.62rem);
    color: $color-text-muted;
  }

  &__track {
    height: 2px;
    overflow: hidden;
    background: rgba($color-accent, 0.12);
  }

  &__fill {
    display: block;
    height: 100%;
    background: linear-gradient(90deg, $color-primary-dark, $color-primary-light, $color-accent);
    transition: width 0.25s ease;
  }
}

// ── History: the ledger (as on a player's shop history) ──────────────────────

.ledger {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: $spacing-3;
  list-style: none;

  // Entries hang off a thin gilt spine; UITimelineDate sets a diamond on it for each.
  &::before {
    content: '';
    position: absolute;
    top: $timeline-node-y;
    bottom: 0;
    left: $timeline-spine-x;
    width: 1px;
    background: linear-gradient(180deg, rgba($color-accent, 0.45), rgba($color-accent, 0.04));
  }

  &__entry {
    position: relative;
    display: grid;
    grid-template-columns: $timeline-date-width minmax(0, 1fr);
    gap: $spacing-4;
  }
}

// The diamond's colour (and the card's edge) by what was bought.
.ledger-tone {
  &--booster { --timeline-tone: #{$color-accent}; }
  &--upgrade { --timeline-tone: #{$color-primary-light}; }
  &--card    { --timeline-tone: #{$color-arcane-light}; }
}

.ledger-key {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: $spacing-1 $spacing-4;
  list-style: none;
  margin: 0 0 $spacing-3;
  padding: 0;

  &__item {
    display: inline-flex;
    align-items: center;
    gap: $spacing-2;
    @include ui-label(0.6rem);
    letter-spacing: 0.14em;
    color: $color-text-muted;
  }

  &__mark {
    width: 7px;
    height: 7px;
    background: var(--timeline-tone);
    box-shadow: 0 0 8px 1px color-mix(in srgb, var(--timeline-tone) 40%, transparent);
    transform: rotate(45deg);
  }
}

.purchase {
  display: flex;
  flex-direction: column;
  gap: $spacing-3;
  min-width: 0;
  padding: $spacing-3 $spacing-4;
  border: 1px solid $border-color;
  border-left: 3px solid color-mix(in srgb, var(--timeline-tone, #{$color-accent}) 70%, transparent);
  background: #0b0908;

  &__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: $spacing-3 $spacing-4;
  }

  &__identity {
    display: flex;
    align-items: center;
    gap: $spacing-3;
    min-width: 0;
  }

  &__set-icon-link {
    flex-shrink: 0;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 1px solid rgba($color-accent, 0.25);
    background: $color-bg-sunken;
    transition: border-color $transition-fast;

    &:hover,
    &:focus-visible {
      border-color: rgba($color-accent, 0.6);
    }
  }

  &__set-icon {
    width: 26px;
    height: 26px;
    object-fit: contain;
    // Scryfall set symbols are black SVGs: tint them gold.
    filter: invert(78%) sepia(38%) saturate(620%) hue-rotate(345deg) brightness(95%);
  }

  &__titles {
    min-width: 0;
  }

  &__player {
    @include ui-label(0.62rem);
    letter-spacing: 0.16em;
    color: $color-accent;
  }

  &__name {
    font-size: $font-size-base;
    color: $color-text;
  }

  &__set {
    font-size: $font-size-sm;
    color: $color-text-muted;
  }

  &__set-link {
    color: inherit;
    text-decoration: none;

    &:hover,
    &:focus-visible {
      color: $color-accent-light;
      text-decoration: underline;
      text-decoration-color: rgba($color-accent, 0.5);
    }
  }

  &__set-code {
    margin-left: $spacing-1;
    @include ui-label(0.62rem);
    color: rgba($color-accent, 0.75);
  }

  &__price {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    line-height: 1.15;
  }

  &__cost {
    font-family: $font-family-ui;
    font-size: $font-size-lg;
    font-weight: $font-weight-semibold;
    color: $color-primary-light;
    font-variant-numeric: tabular-nums;

    small {
      font-size: 0.65rem;
      letter-spacing: 0.1em;
      color: $color-text-muted;
    }
  }

  &__euro {
    font-size: $font-size-xs;
    color: $color-text-muted;
  }

  &__cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(78px, 1fr));
    gap: $spacing-2;
    list-style: none;
  }

  &__card {
    min-width: 0;
    cursor: zoom-in;
  }

  &__card-link {
    display: block;
    transition: transform $transition-fast, filter $transition-fast;
    filter: brightness(0.9);

    &:hover,
    &:focus-visible {
      transform: translateY(-3px);
      filter: brightness(1.05);
    }
  }

  &__card-img {
    display: block;
    width: 100%;
    aspect-ratio: 63 / 88;
    border-radius: 4.5% / 3.2%;
    object-fit: cover;
    background: $color-bg-elevated;
    box-shadow: 0 6px 16px -6px rgba(0, 0, 0, 0.9);

    &--plate {
      display: flex;
      align-items: flex-end;
      padding: 6px;
      font-size: 0.62rem;
      line-height: 1.2;
      color: $color-text-muted;
      word-break: break-word;
    }
  }

  &__actions {
    display: flex;
    justify-content: flex-end;
    gap: $spacing-2;
    padding-top: $spacing-3;
    border-top: 1px solid $border-color;
  }

  &__return {
    margin: 0;
    @include ui-label(0.62rem);

    &--pending {
      color: $color-warning;
    }

    &--denied {
      color: $color-text-muted;
    }
  }

  // A Looster's witness: pending and declined ones keep their cards out of the cardpool.
  &__witness {
    margin: 0;
    @include ui-label(0.62rem);
    color: $color-text-muted;

    &--pending {
      color: $color-warning;
    }

    &--declined {
      color: $faulty-color;
    }

    &--confirmed {
      color: $done-color;
    }
  }
}

.shop-card-preview {
  position: fixed;
  z-index: 1400;
  width: 260px;
  aspect-ratio: 63 / 88;
  border-radius: 13px;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.6);
  pointer-events: none;
}

// ── Dialog frame (as the trade dialog) ───────────────────────────────────────

.shop-dialog {
  position: fixed;
  inset: 0;
  z-index: 1300;
  display: grid;
  place-items: center;
  padding: $spacing-6;
  overflow-y: auto;
  background:
    radial-gradient(80% 60% at 50% 0%, rgba($color-primary-dark, 0.35), transparent 70%),
    rgba(3, 3, 3, 0.82);
}

.shop-dialog__panel {
  position: relative;
  display: flex;
  flex-direction: column;
  width: min(100%, 920px);
  max-height: calc(100vh - #{$spacing-6 * 2});
  border: 1px solid rgba($color-accent, 0.28);
  background:
    radial-gradient(120% 50% at 50% 0%, rgba($color-accent, 0.07), transparent 60%),
    linear-gradient(180deg, #14110e, #0a0908 40%);
  box-shadow:
    0 2rem 5rem rgba(0, 0, 0, 0.7),
    inset 0 0 0 4px rgba(10, 9, 8, 0.9),
    inset 0 0 0 5px rgba($color-accent, 0.12);
  outline: none;
}

// The scrollbar runs between the corner brackets, inside the frame, never over them.
.shop-dialog__scroll {
  min-height: 0;
  margin: 36px 14px 36px 0;
  overflow-y: auto;
  padding: 0 calc(#{$spacing-8} - 14px) 0 $spacing-8;
  scrollbar-width: thin;
  scrollbar-color: rgba($color-accent, 0.3) transparent;
}

.shop-dialog__corner {
  position: absolute;
  z-index: 2;
  width: 22px;
  height: 22px;
  border: 0 solid rgba($color-accent, 0.65);
  pointer-events: none;

  &--tl { top: 8px; left: 8px; border-top-width: 1px; border-left-width: 1px; }
  &--tr { top: 8px; right: 8px; border-top-width: 1px; border-right-width: 1px; }
  &--bl { bottom: 8px; left: 8px; border-bottom-width: 1px; border-left-width: 1px; }
  &--br { bottom: 8px; right: 8px; border-bottom-width: 1px; border-right-width: 1px; }
}

.shop-dialog__close {
  position: absolute;
  top: $spacing-3;
  right: $spacing-4;
  z-index: 3;
  width: 34px;
  height: 34px;
  border: 1px solid transparent;
  background: transparent;
  color: $color-text-muted;
  font-size: 1.5rem;
  line-height: 1;
  cursor: pointer;
  transition: color $transition-fast, border-color $transition-fast;

  &:hover,
  &:focus-visible {
    color: $color-accent;
    border-color: rgba($color-accent, 0.4);
  }
}

.shop-dialog__head {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-2;
  margin-bottom: $spacing-6;
  text-align: center;
}

.shop-dialog__sigil {
  margin: $spacing-2 0 (-$spacing-1);
}

.shop-dialog__title {
  margin-top: $spacing-2;
  font-family: $font-family-ornament;
  font-size: $font-size-3xl;
  font-weight: $font-weight-normal;
  letter-spacing: 0.03em;
  color: $color-text;
}

.shop-dialog__status {
  max-width: 36rem;
  font-size: $font-size-sm;
  color: $color-text-muted;
}

.shop-dialog__form {
  display: flex;
  flex-direction: column;
}

.shop-dialog__sides {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: $spacing-4;
}

// Sunk into the panel, as the trade's two sides.
.shop-side {
  display: flex;
  flex-direction: column;
  gap: $spacing-3;
  min-width: 0;
  padding: $spacing-4;
  border: 1px solid rgba(0, 0, 0, 0.6);
  border-top: 2px solid rgba($color-accent, 0.6);
  background: rgba($color-bg-sunken, 0.75);
  box-shadow:
    inset 0 6px 14px -6px rgba(0, 0, 0, 0.9),
    inset 0 0 24px rgba(0, 0, 0, 0.55),
    0 1px 0 rgba(255, 255, 255, 0.04);

  &--cards {
    border-top-color: rgba($color-primary-light, 0.6);
  }

  &__head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: $spacing-2 $spacing-3;
  }

  &__label {
    @include ui-label($font-size-sm);
    letter-spacing: 0.14em;
    color: $color-text;
  }

  &__sub {
    font-size: $font-size-xs;
    color: $color-text-muted;
  }

  &__fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: $spacing-3;
  }
}

.shop-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;

  &--wide {
    grid-column: 1 / -1;
  }

  &__label {
    @include ui-label(0.62rem);
    color: $color-text-muted;

    em {
      margin-left: 4px;
      font-style: normal;
      letter-spacing: 0.06em;
      text-transform: none;
      color: rgba($color-text-muted, 0.7);
    }
  }

  &__input {
    width: 100%;
    min-width: 0;
    padding: 8px 10px;
    border: 1px solid $border-color-strong;
    border-radius: 0;
    background: rgba(3, 3, 3, 0.85);
    color: $color-text;
    font: inherit;
    font-size: $font-size-sm;
    color-scheme: dark;
    transition: border-color $transition-fast, background $transition-fast;

    &::placeholder {
      color: rgba($color-text-muted, 0.7);
    }

    &:focus {
      outline: none;
      border-color: $color-accent;
      background: rgba($color-accent, 0.04);
    }

    &[readonly] {
      border-style: dashed;
      color: $color-text-muted;
      cursor: default;
    }

    &--area {
      flex: 1;
      min-height: 9rem;
      resize: vertical;
    }
  }
}

select.shop-field__input {
  cursor: pointer;
}

// ── Card entry ────────────────────────────────────────────────────────────────

.card-entry__tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-2;
}

.card-entry__mode {
  @include sort-toggle-group($spacing-1);
}

.card-entry__mode-button {
  @include sort-toggle;
  padding: 5px 10px;
  font-size: 0.62rem;

  &--active {
    @include sort-toggle-active;
  }
}

.card-entry__scan {
  display: inline-flex;
  align-items: center;
  gap: 5px;

  svg {
    width: 14px;
    height: 14px;
  }
}

.card-entry {
  display: flex;
  flex-direction: column;
  gap: $spacing-2;

  &__hint {
    font-size: $font-size-xs;
    color: $color-text-muted;
  }

  &__row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 46px;
    gap: $spacing-2;
    align-items: center;
  }

  &__input-wrap {
    position: relative;

    .shop-field__input {
      padding-right: 34px;
    }
  }

  &__spinner {
    position: absolute;
    top: 50%;
    right: 11px;
    width: 14px;
    height: 14px;
    margin-top: -7px;
    border: 2px solid rgba($color-accent, 0.2);
    border-top-color: $color-accent;
    border-radius: 50%;
    animation: card-entry-spin 0.75s linear infinite;
  }

  &__preview {
    display: grid;
    place-items: center;
    width: 46px;
    aspect-ratio: 63 / 88;
    padding: 0;
    overflow: hidden;
    border: 1px solid rgba($color-accent, 0.3);
    border-radius: 3px;
    background: $color-bg-elevated;
    color: $color-text-muted;
    font: inherit;
    font-size: 0.5rem;
    line-height: 1.15;
    cursor: pointer;
    transition: border-color $transition-fast, transform $transition-fast;

    &:hover:not(:disabled),
    &:focus-visible {
      border-color: $color-accent;
      transform: translateY(-2px);
    }

    img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    span {
      padding: 3px;
      text-align: center;
    }

    &--missing {
      border-style: dashed;
      border-color: rgba($faulty-color, 0.6);
      color: $faulty-color;
    }

    &--loading {
      opacity: 0.6;
    }
  }
}

@keyframes card-entry-spin {
  to { transform: rotate(360deg); }
}

// ── Cost, warning, actions ────────────────────────────────────────────────────

.shop-dialog__ledger {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1px;
  margin-top: $spacing-6;
  border: 1px solid rgba($color-accent, 0.16);
  background: rgba($color-accent, 0.12);
}

.shop-dialog__ledger-item {
  padding: $spacing-2 $spacing-3;
  background: #0b0908;
  text-align: center;

  dt {
    @include ui-label(0.6rem);
    letter-spacing: 0.16em;
    color: $color-text-muted;
  }

  dd {
    font-family: $font-family-ui;
    font-size: $font-size-xl;
    font-weight: $font-weight-semibold;
    color: $color-accent;
    font-variant-numeric: tabular-nums;
  }
}

.shop-dialog__ledger-cost {
  color: $color-primary-light !important;
}

.shop-dialog__ledger-low {
  color: $faulty-color !important;
}

.shop-dialog__warning {
  margin-top: $spacing-3;
  padding: $spacing-2 $spacing-3;
  border-left: 3px solid $faulty-color;
  background: rgba($faulty-color, 0.08);
  font-size: $font-size-sm;
  color: $color-text;
}

.shop-dialog__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-3 $spacing-6;
  margin-top: $spacing-6;
  padding-top: $spacing-4;
  border-top: 1px solid $border-color;
}

.shop-dialog__hint {
  flex: 1 1 260px;
  font-size: $font-size-xs;
  color: $color-text-muted;
}

.shop-dialog__buttons {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-2;
}

.shop-dialog__error {
  margin-top: $spacing-3;
  font-size: $font-size-sm;
  color: $faulty-color;
}

// A set the league has not drafted yet, under the set code.
.shop-field__error {
  font-size: $font-size-sm;
  color: $faulty-color;
}

// ── A layer over the dialog: the printing chooser ────────────────────────────

.shop-layer {
  position: absolute;
  inset: 0;
  z-index: 4;
  display: grid;
  place-items: center;
  padding: $spacing-6;
  background: rgba(3, 3, 3, 0.82);
  backdrop-filter: blur(3px);
  -webkit-backdrop-filter: blur(3px);

  &__panel {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: $spacing-3;
    width: min(560px, 100%);
    max-height: 100%;
    overflow-y: auto;
    padding: $spacing-6;
    border: 1px solid rgba($color-accent, 0.4);
    border-top: 3px solid $color-accent;
    background: linear-gradient(180deg, #17130f, #0b0908);
    box-shadow: 0 1.5rem 3rem rgba(0, 0, 0, 0.8);
    scrollbar-width: thin;
    scrollbar-color: rgba($color-accent, 0.3) transparent;

    &--wide {
      width: min(720px, 100%);
    }
  }

  &__eyebrow {
    padding-right: 40px;
    @include ui-label(0.66rem);
    letter-spacing: 0.24em;
    color: $color-accent;
  }

  &__title {
    margin-top: -$spacing-2;
    font-size: $font-size-xl;
    color: $color-text;
  }

  &__text {
    font-size: $font-size-sm;
    color: $color-text-muted;
  }
}

.printing-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  gap: $spacing-3;

  &__card {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    padding: 0;
    border: 0;
    background: none;
    color: $color-text;
    font: inherit;
    text-align: left;
    cursor: pointer;

    &:hover .printing-grid__img,
    &:focus-visible .printing-grid__img {
      box-shadow: 0 0 0 2px $color-accent, 0 10px 20px -8px rgba(0, 0, 0, 0.9);
      transform: translateY(-3px);
    }

    &:focus-visible {
      outline: none;
    }
  }

  &__img {
    display: block;
    width: 100%;
    aspect-ratio: 63 / 88;
    margin-bottom: 4px;
    border-radius: 4.5% / 3.2%;
    object-fit: cover;
    background: $color-bg-elevated;
    box-shadow: 0 8px 16px -10px rgba(0, 0, 0, 0.9);
    transition: box-shadow $transition-fast, transform $transition-fast;
  }

  &__set {
    @include ui-label(0.6rem);
    color: $color-accent;
  }

  &__name {
    overflow: hidden;
    font-size: $font-size-xs;
    line-height: 1.25;
    color: $color-text-muted;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

// ── Motion ────────────────────────────────────────────────────────────────────

.shop-dialog-enter-active,
.shop-dialog-leave-active {
  transition: opacity 180ms ease;

  .shop-dialog__panel {
    transition: transform 220ms ease;
  }
}

.shop-dialog-enter-from,
.shop-dialog-leave-to {
  opacity: 0;

  .shop-dialog__panel {
    transform: translateY(12px) scale(0.985);
  }
}

// After the pack: the panel turns in from edge-on, where the pack's last card left off.
.shop-dialog-flip-enter-active {
  transition: opacity 160ms ease;
  perspective: 1400px;

  .shop-dialog__panel {
    transition: transform 420ms cubic-bezier(0.2, 0.8, 0.3, 1), opacity 260ms ease;
  }
}

.shop-dialog-flip-enter-from {
  opacity: 0;

  .shop-dialog__panel {
    opacity: 0.4;
    transform: rotateY(-90deg) scale(0.6);
  }
}

// The opened pack fades while the dialog comes in over it (PackOpening fades itself in).
.pack-opening-leave-active {
  transition: opacity 260ms ease;
}

.pack-opening-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .shop-dialog-enter-active .shop-dialog__panel,
  .shop-dialog-leave-active .shop-dialog__panel {
    transition: none;
  }

  .shop-item,
  .shop-card__tilt,
  .booster-fan__card {
    transition: none;
  }
}

// ── Small screens ─────────────────────────────────────────────────────────────

@media (max-width: $breakpoint-md) {
  .shop-purse {
    align-self: stretch;
  }

  .shop-purse__item {
    flex: 1;
    min-width: 0;
    padding: $spacing-2;

    dd {
      font-size: $font-size-lg;
    }
  }

  .ledger::before {
    display: none;
  }

  .ledger__entry {
    grid-template-columns: 1fr;
    gap: $spacing-1;
  }

  .ledger-key {
    justify-content: flex-start;
  }

  .shop-dialog {
    padding: 0;
    place-items: stretch;
  }

  .shop-dialog__panel {
    width: 100%;
    max-height: 100vh;
    min-height: 100vh;
  }

  .shop-dialog__scroll {
    padding: 0 $spacing-2 0 $spacing-4;
  }

  .shop-dialog__sides,
  .shop-dialog__ledger {
    grid-template-columns: minmax(0, 1fr);
  }

  .shop-layer {
    padding: $spacing-3;
  }
}

@media (max-width: $breakpoint-sm) {
  .shop-season {
    padding: $spacing-3 $spacing-3 $spacing-4;
  }

  .shop-cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .shop-side__fields {
    grid-template-columns: minmax(0, 1fr);
  }

  .shop-filters,
  .shop-filter {
    width: 100%;
  }

  .shop-filter__select {
    flex: 1;
    min-width: 0;
  }
}
</style>
