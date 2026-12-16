<template>
  <div class="page page--player">
    <template v-if="player">
      <!-- ── Hero (full viewport width) ──────────────────────── -->
      <header class="player-hero">
        <div class="player-hero__backdrop" aria-hidden="true">
          <img v-if="heroArtUrl" :src="heroArtUrl" alt="" class="player-hero__backdrop-art" />
        </div>

        <div class="player-hero__inner">
          <NuxtLink class="player-hero__back" to="/players">← All players</NuxtLink>

          <div class="player-hero__main">
            <div class="player-hero__portrait">
              <img
                v-if="playerPortraitUrl"
                :src="playerPortraitUrl"
                :alt="shownPlayerName"
                class="player-hero__portrait-img"
              />
              <span v-else class="player-hero__portrait-fallback">{{ shownPlayerName.slice(0, 2).toUpperCase() }}</span>
              <span class="player-hero__rank-seal" :class="currentLeagueRank <= 3 ? `player-hero__rank-seal--${currentLeagueRank}` : ''">
                {{ currentLeagueRank }}
              </span>
            </div>

            <div class="player-hero__identity">
              <p class="player-hero__eyebrow">
                Rank {{ currentLeagueRank }} of {{ standings.length }} · Season 2027
              </p>
              <h1 class="player-hero__name">{{ shownPlayerName }}</h1>
              <div class="player-hero__tags">
                <span v-if="playerStanding?.provisional" class="player-hero__tag player-hero__tag--warn">Provisional rating</span>
                <NuxtLink
                  v-if="signatureCommander"
                  class="player-hero__tag"
                  :to="`/commanders/${encodeURIComponent(signatureCommander.name)}`"
                >
                  <span class="player-hero__tag-label">Signature</span>
                  {{ signatureCommander.name }}
                  <span class="player-hero__tag-meta">{{ signatureCommander.plays }} games</span>
                </NuxtLink>
              </div>
            </div>

            <div class="player-hero__rating" :class="{ 'player-hero__rating--static': heroDetailsCollapsed }">
              <span class="player-hero__rating-label">Player Rating</span>
              <span v-if="heroDetailsCollapsed" class="player-hero__rating-value">
                <IconsPlayerRatingIcon :size="34" />
                {{ Math.round(totalScore) }}
              </span>
              <button
                v-else
                type="button"
                class="player-hero__rating-value"
                title="Open the full rating breakdown"
                @click="openRatingSidebar"
              >
                <IconsPlayerRatingIcon :size="34" />
                {{ Math.round(totalScore) }}
              </button>
              <span v-if="!heroDetailsCollapsed" class="player-hero__rating-hint">Hover for factors · click for breakdown</span>

              <div v-if="profileRatingPieRows.length && !heroDetailsCollapsed" class="player-hero__rating-popover">
                <div class="player-hero__rating-pie" :style="{ background: profileRatingPieBackground }">
                  <span>+{{ Math.round(profileRatingPieTotal) }}</span>
                </div>
                <div class="player-hero__rating-legend">
                  <span v-for="entry in profileRatingPieRows" :key="entry.key">
                    <i :style="{ background: entry.color }" />
                    <span class="player-hero__rating-legend-label">{{ entry.label }}</span>
                    <span class="player-hero__rating-legend-value">
                      {{ Math.round(entry.value) }} / {{ Math.round(entry.maxValue) }}
                    </span>
                  </span>
                </div>
              </div>
            </div>
          </div>

          <!-- Stats + Form fold away on panels that need the room (cardpool, shop history). -->
          <div
            class="player-hero__details"
            :class="{ 'player-hero__details--collapsed': heroDetailsCollapsed }"
            :aria-hidden="heroDetailsCollapsed || undefined"
            :inert="heroDetailsCollapsed || undefined"
          >
          <div class="player-hero__details-inner">
          <dl class="player-hero__stats">
            <div class="player-hero__stat player-hero__stat--mmr">
              <dt>Player MMR</dt>
              <dd><IconsPlayerRatingIcon :size="22" />{{ Math.round(totalScore) }}</dd>
            </div>
            <div class="player-hero__stat player-hero__stat--mmr" :title="averageCommanderMmrTitle">
              <dt>Avg Cmdr MMR</dt>
              <dd><IconsMmrIcon :size="22" />{{ averageCommanderMmrInsight ? Math.round(averageCommanderMmrInsight.averageCommanderMmr) : '—' }}</dd>
            </div>
            <div class="player-hero__stat">
              <dt>Games</dt>
              <dd>{{ player.gamesPlayed }}</dd>
            </div>
            <div class="player-hero__stat">
              <dt>Participation</dt>
              <dd>{{ participationRate }}%</dd>
            </div>
            <div class="player-hero__stat">
              <dt>Win rate</dt>
              <dd>{{ winRate }}%</dd>
            </div>
            <div class="player-hero__stat" :title="avgSeasonPoints.title">
              <dt>Avg season pts</dt>
              <dd>{{ formatAveragePoints(avgSeasonPoints.value) }}</dd>
            </div>
            <div class="player-hero__stat">
              <dt>Loosters</dt>
              <dd class="player-hero__stat-loosters">
                {{ playerLoosters.length }}
                <img
                  v-if="topLoosterSet && topLoosterSetIcon"
                  :src="topLoosterSetIcon"
                  :alt="`Most bought set: ${topLoosterSet.name}`"
                  :title="`Most bought set: ${topLoosterSet.name} (${topLoosterSet.count}×)`"
                  class="player-hero__stat-set-icon"
                  decoding="async"
                />
              </dd>
            </div>
          </dl>

          <!-- ── Form: chart + prognosis, drawn straight onto the artwork ── -->
          <section
            v-if="leagueTimeline.length > 0 || (playerRatingDetail?.history.length ?? 0) > 0"
            class="player-hero__form"
            aria-label="Form"
          >
            <div class="player-hero__form-chart">
              <div class="player-hero__form-head">
                <h2 class="player-hero__form-title">Form</h2>
                <div class="player-segmented" role="tablist" aria-label="Chart">
                  <button
                    v-for="chart in playerChartOptions"
                    :key="chart.key"
                    type="button"
                    role="tab"
                    class="player-segmented__option"
                    :class="{ 'player-segmented__option--active': activePlayerChart === chart.key }"
                    :aria-selected="activePlayerChart === chart.key"
                    @click="activePlayerChart = chart.key"
                  >
                    {{ chart.label }}
                  </button>
                </div>
              </div>

              <div class="player-hero__form-canvas">
                <ChartsLeagueRankTimeline
                  v-if="activePlayerChart === 'league'"
                  :points="leagueTimeline"
                  @point-click="openGameModal"
                />
                <ChartsPlayerRatingTimeline
                  v-else-if="activePlayerChart === 'rating'"
                  key="rating"
                  :points="playerRatingDetail?.history ?? []"
                  :average-ratings="playerAverageRatingComparison"
                  @point-click="openGameModal"
                />
                <ChartsPlayerRatingTimeline
                  v-else
                  key="commander-mmr"
                  :points="averageCommanderMmrTimeline"
                  :average-ratings="averageCommanderMmrComparison"
                  average-label="League Avg Cmdr MMR"
                  title="Avg Commander MMR Over Time"
                  value-label="Avg Cmdr MMR"
                  :color="RATING_FACTOR_COLORS.averageCommanderMMR"
                  @point-click="openGameModal"
                />
              </div>
            </div>

            <aside class="player-hero__prognosis">
              <h2 class="player-hero__form-title">Prognosis</h2>
              <template v-if="prognosis">
                <span
                  class="player-hero__prognosis-rank"
                  @mouseenter="onPrognosisEnter($event)"
                  @mousemove="onPrognosisMove($event)"
                  @mouseleave="onPrognosisLeave"
                >#{{ prognosis.projectedRank }}</span>
                <span class="player-hero__prognosis-caption">{{ prognosis.finished ? 'final rank' : 'projected final rank' }}</span>
                <dl class="player-hero__prognosis-list">
                  <template v-if="!prognosis.finished">
                    <div><dt>Likely range</dt><dd>{{ prognosis.likelyRange }}</dd></div>
                    <div v-if="prognosis.season"><dt>After {{ prognosis.season.label }}</dt><dd>#{{ prognosis.season.rank }}</dd></div>
                    <div><dt>Games to come</dt><dd>~{{ prognosis.remainingGames }}</dd></div>
                  </template>
                  <div>
                    <dt>MMR</dt>
                    <dd>{{ Math.round(prognosis.currentRating) }}<template v-if="!prognosis.finished"> → {{ Math.round(prognosis.projectedRating) }}</template></dd>
                  </div>
                  <div>
                    <dt>Points / game</dt>
                    <dd>{{ formatAveragePoints(prognosis.currentPoints) }}<template v-if="prognosis.expectedPoints !== null"> → {{ formatAveragePoints(prognosis.expectedPoints) }}</template></dd>
                  </div>
                </dl>
              </template>
              <p v-else-if="projectionPending" class="player-hero__prognosis-empty">Playing out the rest of the league…</p>
              <p v-else-if="player.gamesPlayed < placementPrognosis.minimumGames" class="player-hero__prognosis-empty">
                A prognosis needs at least {{ placementPrognosis.minimumGames }} games.
              </p>
              <p v-else class="player-hero__prognosis-empty">No prognosis available.</p>
            </aside>
          </section>
          </div>
          </div>
        </div>
      </header>

      <!-- ── Panel switcher ──────────────────────────────────── -->
      <nav class="player-tabs" aria-label="Player sections">
        <div class="player-tabs__inner" role="tablist">
          <button
            v-for="tab in playerTabs"
            :key="tab.key"
            type="button"
            role="tab"
            class="player-tabs__tab"
            :class="{ 'player-tabs__tab--active': activeTab === tab.key }"
            :aria-selected="activeTab === tab.key"
            @click="setActiveTab(tab.key)"
          >
            <svg class="player-tabs__icon" viewBox="0 0 32 32" aria-hidden="true">
              <path :d="tab.icon" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" />
            </svg>
            <span class="player-tabs__label">{{ tab.label }}</span>
            <span v-if="tab.count !== null" class="player-tabs__count">{{ tab.count }}</span>
          </button>
        </div>
      </nav>

      <div v-if="activeTab === 'commanders'" role="tabpanel">
      <!-- ── Commanders ──────────────────────────────────────── -->
      <div class="player__section">
        <div class="player__section-header">
          <div class="player__section-heading">
            <h2 class="player__section-title">Commanders</h2>
            <div v-if="showAverageCommanderMmrHighlight && averageCommanderMmrInsight" class="player__section-summary">
              <span :class="{ 'player__estimated-mmr': averageCommanderMmrInsight.fallbackSlots > 0 }">Avg Cmdr MMR: <strong>{{ formatCommanderMmr(averageCommanderMmrInsight.averageCommanderMmr) }}</strong></span>
              <span>{{ averageCommanderMmrInsight.usePeakCommanderMmr ? 'Peak MMR' : 'Current MMR' }} source</span>
              <span>{{ averageCommanderMmrInsight.countedCommanders }}/{{ averageCommanderMmrInsight.topCount }} commander slots filled</span>
              <span v-if="averageCommanderMmrInsight.fallbackSlots > 0">
                {{ averageCommanderMmrInsight.fallbackSlots }} fallback slot{{ averageCommanderMmrInsight.fallbackSlots === 1 ? '' : 's' }} @ {{ formatCommanderMmr(averageCommanderMmrInsight.fallbackMmr) }}
              </span>
            </div>
          </div>
          <div class="player__sort" role="group" aria-label="Sort commanders">
            <span class="player__sort-label">Sort</span>
            <div class="player__sort-options">
              <button
                v-for="s in sortOptions"
                :key="s.key"
                type="button"
                class="player__sort-btn"
                :class="{ 'player__sort-btn--active': sortKey === s.key }"
                :aria-pressed="sortKey === s.key"
                @click="sortKey = s.key"
              >{{ s.label }}</button>
            </div>
          </div>
        </div>

        <div class="cmd-list">
          <article
            v-for="cmd in sortedCommanders"
            :key="cmd.name"
            :id="commanderAnchorId(cmd.name)"
            class="cmd-row"
            :class="[
              `cmd-row--tier-${cmd.mmrTier}`,
              {
                'cmd-row--retired': isCommanderRetired(cmd.name),
                'cmd-row--counting': isCommanderCounting(cmd.name),
              },
            ]"
          >
            <!-- Faint art backdrop behind the chart, like the hero -->
            <div class="cmd-row__backdrop" aria-hidden="true">
              <img
                v-if="artUrls.get(cmd.name)"
                loading="lazy"
                decoding="async"
                :src="artUrls.get(cmd.name)"
                alt=""
                class="cmd-row__backdrop-art"
              />
            </div>

            <!-- Commander art (full card on hover) with the tier banner along its bottom -->
            <div
              class="cmd-row__art"
              @mouseenter="onCardPreviewEnter(cmd.name, $event)"
              @mousemove="onCardPreviewMove($event)"
              @mouseleave="onCardPreviewLeave"
            >
              <img
                v-if="artUrls.get(cmd.name)"
                loading="lazy"
                decoding="async"
                :src="artUrls.get(cmd.name)"
                :alt="cmd.name"
                class="cmd-row__art-img"
              />
              <div v-else class="cmd-row__art-placeholder" />
              <div v-if="isCommanderRetired(cmd.name)" class="cmd-row__retired-tag">
                <span class="cmd-row__retired-gem" aria-hidden="true" />
                <span class="cmd-row__retired-word">Retired</span>
                <span class="cmd-row__retired-gem" aria-hidden="true" />
              </div>

              <div class="cmd-row__art-foot">
                <span
                  v-if="isCommanderCounting(cmd.name)"
                  class="cmd-row__counting-label"
                  :title="getCommanderCountingTooltip(cmd.name)"
                >
                  <span class="cmd-row__counting-gem" aria-hidden="true" />
                  Tribute
                </span>

                <div class="cmd-row__tier-banner">
                  <span class="cmd-row__tier-emblem">
                    <IconsTierIcon :tier="cmd.mmrTier" :size="58" />
                  </span>
                  <span class="cmd-row__tier-text">
                    <span class="cmd-row__tier-eyebrow">Tier</span>
                    <span class="cmd-row__tier-name">{{ cmd.mmrTierLabel }}</span>
                  </span>
                </div>
              </div>
            </div>

            <!-- Body -->
            <div class="cmd-row__body">
              <div class="cmd-row__head">
                <NuxtLink class="cmd-row__name" :to="`/commanders/${encodeURIComponent(cmd.name)}`">{{ cmd.name }}</NuxtLink>
              </div>

              <!-- Current MMR, plus the MMR counted toward the player rating -->
              <div class="cmd-row__ratings">
                <span class="cmd-row__rating" title="Current commander MMR">
                  <IconsMmrIcon :size="20" />
                  {{ formatCommanderMmr(cmd.mmr) }}
                </span>
                <span
                  v-if="isCommanderCounting(cmd.name)"
                  class="cmd-row__rating cmd-row__rating--counting"
                  :title="getCommanderCountingTooltip(cmd.name)"
                >
                  <IconsPlayerRatingIcon :size="20" />
                  {{ formatCommanderMmr(getAverageCommanderMmrInsight(cmd.name)?.usedMmr ?? 0) }}
                </span>
              </div>

              <!-- Titles are hidden for now; flip showCommanderTitles to bring them back. -->
              <div v-if="showCommanderTitles" class="cmd-row__title-row">
                <button
                  type="button"
                  class="cmd-row__title-badge"
                  @mouseenter="onTitleEnter(cmd.title, $event)"
                  @mousemove="onTitleMove($event)"
                  @mouseleave="onTitleLeave"
                >
                  {{ cmd.title.name }}
                </button>
                <label
                  v-if="isOwnProfile && cmd.availableTitles.length > 1"
                  class="cmd-row__title-select-wrap"
                >
                  <span class="cmd-row__title-select-label">Display Title</span>
                  <select
                    :value="getCommanderSelectedTitleValue(cmd)"
                    class="cmd-row__title-select"
                    :disabled="titleSaving[cmd.name]"
                    @change="onCommanderTitleChange(cmd, $event)"
                  >
                    <option
                      v-for="titleOption in cmd.availableTitles"
                      :key="`${cmd.name}-${titleOption.id}`"
                      :value="titleOption.id"
                    >
                      {{ titleOption.name }}
                    </option>
                  </select>
                </label>
              </div>

              <!-- Game changer / combo slots: display only (editing moves to the cardpool) -->
              <div class="cmd-row__slots">
                <div class="cmd-row__slots-head">
                  <span class="cmd-row__section-label">Game Changer / Combo</span>
                  <div class="cmd-row__actions">
                    <button
                      v-if="isOwnProfile || getCommanderDeckLink(cmd.name)"
                      type="button"
                      class="cmd-row__deck-trigger"
                      :class="{
                        'cmd-row__deck-trigger--linked': getCommanderDeckLink(cmd.name),
                        'cmd-row__deck-trigger--open': deckPopoverOpen === cmd.name,
                      }"
                      @click.prevent="toggleDeckPopover(cmd.name)"
                    >
                      {{ getCommanderDeckLink(cmd.name) ? 'deck ↗' : '+ deck' }}
                    </button>
                    <button
                      v-if="getCommanderDeckLink(cmd.name)"
                      type="button"
                      class="cmd-row__deck-trigger cmd-row__deck-trigger--view"
                      @click.prevent="openCommanderDeck(cmd)"
                    >
                      View Deck
                    </button>
                    <button
                      v-if="canEditCommanderSlots"
                      type="button"
                      class="cmd-row__deck-trigger"
                      :class="{ 'cmd-row__deck-trigger--retired': isCommanderRetired(cmd.name) }"
                      @click.prevent="setCommanderRetired(cmd.name, !isCommanderRetired(cmd.name))"
                    >
                      {{ isCommanderRetired(cmd.name) ? 'Unretire' : 'Retire' }}
                    </button>
                  </div>
                </div>

                <div v-if="deckPopoverOpen === cmd.name" class="cmd-row__deck-popover">
                  <span v-if="titleErrors[cmd.name]" class="cmd-row__deck-error">
                    {{ titleErrors[cmd.name] }}
                  </span>
                  <div v-if="isOwnProfile" class="cmd-row__deck-popover-row">
                    <input
                      v-model="commanderDeckInputs[cmd.name]"
                      type="url"
                      class="cmd-row__deck-input"
                      placeholder="Paste Archidekt deck URL"
                      @keydown.enter.prevent="saveCommanderDeckLink(cmd.name)"
                    />
                    <button
                      type="button"
                      class="cmd-row__deck-btn cmd-row__deck-btn--primary"
                      :disabled="deckLinkSaving[cmd.name]"
                      @click="saveCommanderDeckLink(cmd.name)"
                    >
                      {{ deckLinkSaving[cmd.name] ? 'Saving…' : getCommanderDeckLink(cmd.name) ? 'Update' : 'Save' }}
                    </button>
                    <button
                      v-if="getCommanderDeckLink(cmd.name)"
                      type="button"
                      class="cmd-row__deck-btn"
                      :disabled="deckLinkSaving[cmd.name]"
                      @click="clearCommanderDeckLink(cmd.name)"
                    >
                      Remove
                    </button>
                  </div>

                  <div v-if="getCommanderDeckLink(cmd.name)" class="cmd-row__deck-popover-actions">
                    <button
                      type="button"
                      class="cmd-row__deck-btn cmd-row__deck-btn--primary"
                      @click="openCommanderDeck(cmd)"
                    >
                      View Decklist
                    </button>
                    <a
                      :href="getCommanderDeckLink(cmd.name)?.archidektUrl"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="cmd-row__deck-btn"
                    >
                      Open on Archidekt ↗
                    </a>
                  </div>

                  <span v-if="deckLinkErrors[cmd.name]" class="cmd-row__deck-error">
                    {{ deckLinkErrors[cmd.name] }}
                  </span>
                </div>

                <div class="cmd-row__slot-list">
                  <div
                    v-for="slotNumber in getCommanderSlotCount(cmd.name)"
                    :key="`${cmd.name}-slot-${slotNumber}`"
                    class="cmd-row__slot"
                    :class="{
                      'cmd-row__slot--filled': getCommanderSlotCards(cmd.name, slotNumber - 1).length > 0,
                      'cmd-row__slot--combo': getCommanderSlotCards(cmd.name, slotNumber - 1).length > 1,
                    }"
                    :title="getCommanderSlotValue(cmd.name, slotNumber - 1) || `Slot ${slotNumber}: empty`"
                  >
                    <template v-if="getCommanderSlotCards(cmd.name, slotNumber - 1).length > 0">
                      <a
                        v-for="card in getCommanderSlotCards(cmd.name, slotNumber - 1)"
                        :key="`${cmd.name}-${slotNumber}-${card.name}`"
                        class="cmd-row__slot-card"
                        :href="card.scryfallUrl || undefined"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <img v-if="card.imageUrl" :src="card.imageUrl" :alt="card.name" class="cmd-row__slot-card-image" loading="lazy" />
                        <span v-else class="cmd-row__slot-card-name">{{ card.name }}</span>
                      </a>
                    </template>
                    <span v-else class="cmd-row__slot-empty">Slot {{ slotNumber }}</span>
                  </div>
                </div>
              </div>

              <div v-if="cmd.timeframe" class="cmd-row__timeframe-badge">
                <span>Stats filtered: {{ cmd.timeframe.startLabel }} – {{ cmd.timeframe.endLabel }}</span>
                <button
                  type="button"
                  class="cmd-row__timeframe-clear"
                  @click="onCommanderRangeChange(cmd.name, null)"
                >Clear</button>
              </div>

              <!-- Stat strip, styled like the hero's -->
              <dl class="cmd-row__stats">
                <div class="cmd-row__stat" :class="{ 'cmd-row__stat--sorted': sortKey === 'plays' }">
                  <dt>Plays</dt>
                  <dd>{{ cmd.plays }}</dd>
                </div>
                <div class="cmd-row__stat" :class="{ 'cmd-row__stat--sorted': sortKey === 'winRate' }">
                  <dt>Win %</dt>
                  <dd>{{ cmd.winRate }}%</dd>
                </div>
                <div class="cmd-row__stat" :class="{ 'cmd-row__stat--sorted': sortKey === 'avgPoints' }">
                  <dt>Avg Pts</dt>
                  <dd>{{ formatAveragePoints(cmd.avgPoints) }}</dd>
                </div>
                <div
                  class="cmd-row__stat cmd-row__stat--hoverable"
                  :class="{
                    'cmd-row__stat--positive': cmd.edgeScore > 0,
                    'cmd-row__stat--negative': cmd.edgeScore < 0,
                  }"
                  @mouseenter="onEdgeEnter(cmd, $event)"
                  @mousemove="onEdgeMove($event)"
                  @mouseleave="onEdgeLeave"
                >
                  <dt>Edge</dt>
                  <dd>{{ formatSignedPercent(cmd.edgeScore) }}</dd>
                </div>
                <div class="cmd-row__stat cmd-row__stat--gold">
                  <dt>1st</dt>
                  <dd>{{ cmd.first }}</dd>
                </div>
                <div class="cmd-row__stat cmd-row__stat--danger">
                  <dt>Last</dt>
                  <dd>{{ cmd.last }}</dd>
                </div>
              </dl>
            </div>

            <!-- Chart: full height on the right, drawn onto the artwork like the hero's Form chart -->
            <section
              v-if="cmd.timeline.length > 0 || cmd.mmrTimeline.length > 0"
              class="cmd-row__chart"
              aria-label="Commander form"
            >
              <div class="cmd-row__chart-head">
                <h3 class="cmd-row__chart-title">Form</h3>
                <div class="player-segmented" role="tablist" aria-label="Commander chart">
                  <button
                    type="button"
                    role="tab"
                    class="player-segmented__option"
                    :class="{ 'player-segmented__option--active': activeCommanderTimeline === 'mmr' }"
                    :aria-selected="activeCommanderTimeline === 'mmr'"
                    @click="activeCommanderTimeline = 'mmr'"
                  >
                    MMR
                  </button>
                  <button
                    type="button"
                    role="tab"
                    class="player-segmented__option"
                    :class="{ 'player-segmented__option--active': activeCommanderTimeline === 'placement' }"
                    :aria-selected="activeCommanderTimeline === 'placement'"
                    @click="activeCommanderTimeline = 'placement'"
                  >
                    Placement
                  </button>
                </div>
              </div>
              <div class="cmd-row__chart-canvas">
                <ChartsPlacementTimeline
                  :points="activeCommanderTimeline === 'mmr' ? cmd.mmrTimeline : cmd.timeline"
                  :mode="activeCommanderTimeline"
                  :title="activeCommanderTimeline === 'mmr' ? 'MMR Rating Over Time' : 'Placements Over Time'"
                  :active-range="cmd.timeframe"
                  :seasons="leagueSeasons"
                  :reference-value="getCommanderPeakReference(cmd)"
                  reference-label="Peak"
                  compact
                  @point-click="openGameModal"
                  @range-change="(range) => onCommanderRangeChange(cmd.name, range)"
                />
              </div>
            </section>
          </article>
        </div>
      </div>
      </div>

      <PlayersCardpoolPanel
        v-else-if="activeTab === 'cardpool'"
        role="tabpanel"
        :player-name="displayPlayerName"
        :data="playerCardpoolData"
        :commander-names="isOwnProfile ? cardpoolCommanderNames : []"
        :loading="playerCardpoolPending"
        :deck-saved="onDeckSaved"
        @refresh="refreshPlayerCardpool"
      />

      <PlayersShopHistoryPanel
        v-else
        role="tabpanel"
        :player-name="displayPlayerName"
        :purchases="playerShopHistory"
      />
    </template>

    <div v-else class="player__not-found">
      Player "{{ shownPlayerName }}" not found.
    </div>
  </div>

  <Teleport to="body">
    <div
      v-if="cardPreview.visible && previewUrls.get(cardPreview.name)"
      class="floating-panel"
      :style="{ top: `${cardPreview.y}px`, left: `${cardPreview.x}px` }"
    >
      <img
        :src="previewUrls.get(cardPreview.name)"
        :alt="cardPreview.name"
        class="card-preview__img"
      />
    </div>
  </Teleport>

  <Sidebar
    v-model="ratingSidebarOpen"
    :player-name="playerId"
    :mode="detailSidebarMode"
  />

  <Teleport to="body">
    <div
      v-if="titlePreview.visible && titlePreview.title"
      class="floating-panel"
      :style="{ top: `${titlePreview.y}px`, left: `${titlePreview.x}px` }"
    >
      <TitlesTitleMetaInformation :title="titlePreview.title" />
    </div>
  </Teleport>

  <Teleport to="body">
    <div
      v-if="prognosisPreview.visible && prognosis"
      class="floating-panel"
      :style="{ top: `${prognosisPreview.y}px`, left: `${prognosisPreview.x}px` }"
    >
      <div class="prognosis-tooltip">
        <div class="prognosis-tooltip__title">How prognosis works</div>
        <p class="prognosis-tooltip__line">{{ prognosis.explanation.summary }}</p>
        <p class="prognosis-tooltip__line">{{ prognosis.explanation.pace }}</p>
        <p class="prognosis-tooltip__line">{{ prognosis.explanation.performance }}</p>
        <p class="prognosis-tooltip__line prognosis-tooltip__line--muted">{{ prognosis.explanation.method }}</p>
      </div>
    </div>
  </Teleport>

  <Teleport to="body">
    <div
      v-if="edgePreview.visible && edgePreview.commander"
      class="floating-panel"
      :style="{ top: `${edgePreview.y}px`, left: `${edgePreview.x}px` }"
    >
      <div class="dependency-tooltip">
        <div class="dependency-tooltip__title">Commander Edge</div>
        <p class="dependency-tooltip__line">
          {{ getEdgeTooltipText(edgePreview.commander) }}
        </p>
        <p class="dependency-tooltip__line dependency-tooltip__line--muted">
          Positive = better than this player's usual pool. Negative = worse.
        </p>
      </div>
    </div>
  </Teleport>

  <Teleport to="body">
    <div
      v-if="deckCardPreview.visible && deckCardPreview.hoverImageUrl"
      class="floating-panel"
      :style="{ top: `${deckCardPreview.y}px`, left: `${deckCardPreview.x}px` }"
    >
      <img
        :src="deckCardPreview.hoverImageUrl"
        alt="Card preview"
        class="card-preview__img"
      />
    </div>
  </Teleport>

  <Teleport to="body">
    <div
      v-if="deckPanel.open"
      class="deck-drawer"
      @click.self="closeDeckPanel"
    >
      <div class="deck-drawer__scrim" @click="closeDeckPanel" />

      <aside class="deck-drawer__panel">
        <div class="deck-drawer__header">
          <div>
            <div class="deck-drawer__eyebrow">{{ deckPanel.commanderName }}</div>
            <h2 class="deck-drawer__title">{{ deckPanel.deck?.name || 'Decklist' }}</h2>
            <p v-if="deckPanel.deck" class="deck-drawer__meta">
              {{ deckPanel.deck.cardCount }} cards
              <span v-if="deckPanel.deck.owner"> · by {{ deckPanel.deck.owner }}</span>
            </p>
            <p v-if="deckPanel.deck && deckPanel.loadingCards" class="deck-drawer__meta deck-drawer__meta--loading">
              Loading card details {{ deckPanel.loadedCards }}/{{ deckPanel.totalCards }}
            </p>
          </div>

          <div class="deck-drawer__header-actions">
            <a
              v-if="deckPanel.link"
              :href="deckPanel.link.archidektUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="deck-drawer__link"
            >
              Open Archidekt
            </a>
            <button type="button" class="deck-drawer__close" @click="closeDeckPanel">
              Close
            </button>
          </div>
        </div>

        <div v-if="deckPanel.loading" class="deck-drawer__state">
          Loading deck...
        </div>
        <div v-else-if="deckPanel.error" class="deck-drawer__state deck-drawer__state--error">
          {{ deckPanel.error }}
        </div>
        <div v-else-if="deckPanel.deck" class="deck-drawer__content">
          <section
            v-for="group in deckPanel.deck.groups"
            :key="group.label"
            class="deck-drawer__group"
          >
            <div class="deck-drawer__group-header">
              <h3 class="deck-drawer__group-title">{{ group.label }}</h3>
              <span class="deck-drawer__group-count">{{ group.count }}</span>
            </div>

            <div class="deck-drawer__cards">
              <article
                v-for="card in group.cards"
                :key="`${group.label}-${card.name}`"
                class="deck-drawer__card"
              >
                <img
                  loading="lazy"
                  decoding="async"
                  v-if="card.imageUrl"
                  :src="card.imageUrl"
                  :alt="card.name"
                  class="deck-drawer__card-image"
                  @mouseenter="onDeckCardEnter(card.hoverImageUrl, $event)"
                  @mousemove="onDeckCardMove($event)"
                  @mouseleave="onDeckCardLeave"
                />
                <div v-else class="deck-drawer__card-image deck-drawer__card-image--placeholder">
                  <div v-if="card.loading" class="deck-drawer__card-spinner" />
                </div>

                <div class="deck-drawer__card-body">
                  <div class="deck-drawer__card-name-row">
                    <span class="deck-drawer__card-qty">{{ card.quantity }}x</span>
                    <a
                      v-if="card.scryfallUri"
                      :href="card.scryfallUri"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="deck-drawer__card-name"
                    >
                      {{ card.name }}
                    </a>
                    <span v-else class="deck-drawer__card-name">{{ card.name }}</span>
                  </div>
                  <div class="deck-drawer__card-meta">
                    <span>{{ card.loading ? 'Loading card details...' : card.typeLine }}</span>
                    <span>{{ card.loading ? 'Fetching...' : `MV ${fmtManaValue(card.manaValue)}` }}</span>
                  </div>
                  <div v-if="card.categories.length > 0" class="deck-drawer__card-tags">
                    <span
                      v-for="cat in card.categories"
                      :key="cat"
                      class="deck-drawer__card-tag"
                    >{{ cat }}</span>
                  </div>
                </div>
              </article>
            </div>
          </section>
        </div>
      </aside>
    </div>
  </Teleport>

<GamesGameModal :game-id="openGameModalId" @close="closeGameModal" />
</template>

<script setup lang="ts">
import { RATING_FACTOR_COLORS } from '~/utils/ratingFactorColors'
import { compareGamesChronological, getPlayerCommanderPerformanceEdgeMetrics, getPlayerCommanderMetrics } from '~/composables/useLeagueState'
import { useAuth } from '~/composables/useAuth'
import { fetchCardsByName, fetchSetByCode, getCardImageUrl, type ScryfallCard } from '~/services/scryfallService'
import { extractArchidektDeckId } from '~/utils/archidekt'
import { buildCommanderMMRTimeline, buildCommanderPlacementTimeline, type CommanderMMRTimelinePoint, type PlacementTimelinePoint, type PlacementTimelineRange } from '~/utils/commanderTimeline'
import { buildPlayerLeagueTimeline } from '~/utils/playerLeagueTimeline'
import { buildAverageCommanderMmrTimeline } from '~/utils/averageCommanderMmrTimeline'
import {
  buildPlayerRatingDetail,
  calculateCommanderSlotReduction,
  type PlayerRatingBreakdownKey,
} from '~/composables/usePlayerRating'
import { buildAveragePlayerRatingSeries } from '~/utils/playerRatingTimeline'
import { buildPlacementPrognosis } from '~/utils/placementPrognosis'
import { formatPlayerName } from '~/utils/playerNames'
import { normalizeDeckIdentityKey } from '~/utils/deckLinks'
import { formatAveragePoints } from '~/utils/averagePoints'
import { averageSeasonScore, buildLeagueSeasonRanges, getResolvedLeagueSettings } from '~/utils/leagueSettings'
import type { CardpoolResponse } from '~/utils/cardpool'
import { deckSlotCapacity } from '~/utils/shopOptions'
import type { LoosterCardPrinting, LoosterPurchaseRecord } from '~/utils/loosterPurchases'
import type { CommanderTitleId } from '~/utils/titles'
import { getCommanderTierFromMMR, type CommanderMMRTier } from '~/composables/useCommanderMMR'

import { getCommanderTitleSummary, type CommanderTitleResult } from '~/utils/titles'

const { displayName } = usePlayerNames()

const route = useRoute()
const leagueSettings = computed(() => getResolvedLeagueSettings())
// Uses the reactive settings composable (not the getResolvedLeagueSettings() cache above) because
// that cache is only populated by a full client boot flow and can still be empty here on a direct navigation.
const { settings: reactiveLeagueSettings } = useLeagueSettings()
const leagueSeasons = computed(() => buildLeagueSeasonRanges(reactiveLeagueSettings.value.seasons))
const playerId = computed(() => route.params.playerId as string)
// The internal name from the URL: the key for every request on this page.
const displayPlayerName = computed(() => formatPlayerName(playerId.value))
// What people read.
const shownPlayerName = computed(() => displayName(displayPlayerName.value))
const { user, isAdmin, ensureSession } = useAuth()

await ensureSession()

const playerPortraitModules = import.meta.glob('../../assets/img/*.webp', { eager: true, import: 'default' })
const playerPortraits = Object.fromEntries(
  Object.entries(playerPortraitModules).map(([path, url]) => {
    const fileName = path.split('/').pop() ?? ''
    const key = fileName.replace(/\.webp$/i, '').toLowerCase()
    return [key, url as string]
  }),
)
const playerPortraitUrl = computed(() => playerPortraits[playerId.value.toLowerCase()] ?? '')
const ratingSidebarOpen = ref(false)
const detailSidebarMode = ref<'rating' | 'compare'>('rating')

const openGameModalId = ref<string | null>(null)

function openGameModal(gameId: string) {
  openGameModalId.value = gameId
}

function closeGameModal() {
  openGameModalId.value = null
}

const { games, commanders, players, gameRecords, leagueSnapshots, commanderTitleSelections, standings } = useLeagueState()
const { preloadCommanderImages, getCachedCommanderImage } = useImageCache()
const isOwnProfile = computed(() =>
  Boolean(user.value) && formatPlayerName(user.value ?? '').toLowerCase() === displayPlayerName.value.toLowerCase(),
)
const canEditCommanderSlots = computed(() => isOwnProfile.value || isAdmin.value)

const player = computed(() => players.value[playerId.value] ?? null)

function commanderAnchorId(commanderName: string) {
  return 'commander-' + normalizeDeckIdentityKey(commanderName)
}

const playerStanding = computed(() => standings.value.find((entry) => entry.name === playerId.value) ?? null)
const chronologicalGames = computed(() => [...games.value].sort(compareGamesChronological))
const leagueTimeline = computed(() =>
  buildPlayerLeagueTimeline(chronologicalGames.value, gameRecords.value, leagueSnapshots.value, playerId.value),
)
const averageCommanderMmrTimeline = computed(() => averageCommanderMmrTimelineFor(playerId.value))

// The league's average commander MMR after each of this player's games.
const averageCommanderMmrComparison = computed(() => {
  const histories = Object.values(players.value)
    .filter((playerState) => playerState.gamesPlayed > 0)
    .map((playerState) => ({ history: averageCommanderMmrTimelineFor(playerState.name) }))
  return leagueAverageAtGames(histories, averageCommanderMmrTimeline.value)
})

function averageCommanderMmrTimelineFor(playerName: string) {
  const records = chronologicalGames.value.flatMap((game) => gameRecords.value[playerName]?.[game.gameId] ?? [])
  return buildAverageCommanderMmrTimeline(
    records,
    new Map(chronologicalGames.value.map((game) => [game.gameId, game.date])),
    leagueSettings.value.playerRating,
    calculateCommanderSlotReduction(records, chronologicalGames.value, leagueSettings.value),
  )
}

/** The average over all players at the games of `points`, for the gray line in the rating charts. */
function leagueAverageAtGames(
  histories: Array<{ history: Array<{ gameId: string, rating: number }> }>,
  points: Array<{ gameId: string }>,
) {
  const timelineGameIds = chronologicalGames.value.map((game) => game.gameId)
  const averageSeries = buildAveragePlayerRatingSeries(histories, timelineGameIds)
  const averageByGameId = new Map(timelineGameIds.map((gameId, index) => [gameId, averageSeries[index] ?? null]))
  return points.map((point) => averageByGameId.get(point.gameId) ?? null)
}

const playerRatingDetail = computed(() => {
  const playerState = players.value[playerId.value]
  if (!playerState) return null
  return buildPlayerRatingDetail({
    player: playerState,
    players: players.value,
    gameRecords: gameRecords.value,
    games: chronologicalGames.value,
  })
})
const profileRatingFactorColors: Partial<Record<PlayerRatingBreakdownKey, string>> = RATING_FACTOR_COLORS
const profileRatingPieRows = computed(() => {
  const factors = playerRatingDetail.value?.current?.factors
  if (!factors) return []
  const totalWeight = Object.values(leagueSettings.value.playerRating.weights).reduce((sum, value) => sum + value, 0) || 1
  const confidence = Math.min(1, Math.max(0.45, (player.value?.gamesPlayed ?? 0) / 12))
  const span = leagueSettings.value.playerRating.maxRating - leagueSettings.value.playerRating.minRating
  return Object.entries(factors)
    .filter(([, factor]) => factor.weight > 0)
    .map(([key, factor]) => ({
      key,
      label: key.replace(/([A-Z])/g, ' $1').trim(),
      color: profileRatingFactorColors[key as PlayerRatingBreakdownKey] ?? '#aaa',
      value: (factor.weightedContribution / totalWeight) * confidence / 100 * span,
      maxValue: (factor.weight / totalWeight) * span,
    }))
    .sort((left, right) => right.maxValue - left.maxValue || left.label.localeCompare(right.label))
})
const profileRatingPieTotal = computed(() => profileRatingPieRows.value.reduce((sum, row) => sum + row.value, 0))
const profileRatingPieBackground = computed(() => {
  if (profileRatingPieTotal.value <= 0) return 'rgba(255,255,255,.08)'
  let angle = 0
  return 'conic-gradient(' + profileRatingPieRows.value.map((row) => {
    const segment = row.value / profileRatingPieTotal.value * 360
    const gap = Math.min(3.5, segment * .38)
    const end = angle + Math.max(0, segment - gap)
    const value = row.color + ' ' + angle + 'deg ' + end + 'deg, rgba(12, 10, 9,.98) ' + end + 'deg ' + (angle + segment) + 'deg'
    angle += segment
    return value
  }).join(',') + ')'
})

const allPlayerRatingDetails = computed(() => {
  return Object.values(players.value)
    .filter((playerState) => playerState.gamesPlayed > 0)
    .map((playerState) => buildPlayerRatingDetail({
      player: playerState,
      players: players.value,
      gameRecords: gameRecords.value,
      games: chronologicalGames.value,
      settings: leagueSettings.value,
    }))
})

const playerAverageRatingComparison = computed(() => {
  const playerHistory = playerRatingDetail.value?.history ?? []
  if (playerHistory.length === 0) return []

  return leagueAverageAtGames(allPlayerRatingDetails.value, playerHistory)
})
const currentLeagueRank = computed(() =>
  standings.value.find((entry) => entry.name === playerId.value)?.rank ?? standings.value.length,
)
const activePlayerChart = ref<'league' | 'rating' | 'commanderMmr'>('league')
const playerChartOptions = [
  { key: 'league', label: 'Placement' },
  { key: 'rating', label: 'Rating' },
  { key: 'commanderMmr', label: 'Avg Cmdr MMR' },
] as const

// ── Panel tabs (synced to ?tab= so a panel can be linked directly) ───────────
type PlayerTabKey = 'commanders' | 'cardpool' | 'shop'
const PLAYER_TAB_KEYS: PlayerTabKey[] = ['commanders', 'cardpool', 'shop']
const activeTab = computed<PlayerTabKey>(() => {
  const tab = route.query.tab
  return PLAYER_TAB_KEYS.includes(tab as PlayerTabKey) ? tab as PlayerTabKey : 'commanders'
})
// The cardpool and shop history need the vertical room: fold the hero's stats +
// Form chart away. The rating then is a plain number (no factor popover).
const heroDetailsCollapsed = computed(() => activeTab.value === 'cardpool' || activeTab.value === 'shop')
function setActiveTab(tab: PlayerTabKey) {
  if (tab === activeTab.value) return
  navigateTo({ query: { ...route.query, tab: tab === 'commanders' ? undefined : tab }, hash: '' }, { replace: true })
}

const activeCommanderTimeline = ref<"mmr" | "placement">("mmr")
const { projection: leagueProjection, pending: projectionPending } = useLeagueProjection()
const placementPrognosis = computed(() => {
  const result = buildPlacementPrognosis(
    playerId.value,
    chronologicalGames.value,
    gameRecords.value,
    players.value,
    commanders.value,
    leagueProjection.value,
    reactiveLeagueSettings.value,
  )
  return {
    ...result,
    commanderSuggestions: result.commanderSuggestions.filter((suggestion) => !isCommanderRetired(suggestion.commander)),
  }
})
const prognosis = computed(() => placementPrognosis.value.prognosis)

// ── Player-level stats ────────────────────────────────────────────────────────

const totalScore = computed(() => {
  return playerStanding.value?.totalScore ?? 0
})

function openRatingSidebar() {
  detailSidebarMode.value = 'rating'
  ratingSidebarOpen.value = true
}

const winRate = computed(() => {
  if (!player.value || player.value.gamesPlayed === 0) return 0
  return Math.round((player.value.baseWins / player.value.gamesPlayed) * 100)
})

const avgPerGame = computed(() => {
  if (!player.value || player.value.gamesPlayed === 0) return 0
  return Math.round((player.value.totalPoints / player.value.gamesPlayed) * 1000) / 1000
})

// Until a league season has games (demonstration mode, before the league starts),
// all games shown count as one season.
const avgSeasonPoints = computed(() => {
  const average = averageSeasonScore(playerStanding.value?.seasonScores, leagueSeasons.value)
  return average === null
    ? { value: avgPerGame.value, title: 'Average points per game (no league season played yet)' }
    : { value: average, title: 'Average of the season averages (points per game) over every season played' }
})

const averageCommanderMmrTitle = computed(() => {
  const insight = averageCommanderMmrInsight.value
  if (!insight) return undefined
  const base = `Average ${insight.usePeakCommanderMmr ? 'peak' : 'current'} MMR of the top ${insight.topCount} commanders`
  return insight.fallbackSlots > 0 ? `${base} (projected with fallback slots)` : base
})

const allRecords = computed(() => Object.values(gameRecords.value[playerId.value] ?? {}))
const showAverageCommanderMmrHighlight = computed(() => true)

type CommanderAverageMmrInsight = {
  commander: string
  plays: number
  currentMmr: number
  peakMmr: number
  sourceMmr: number
  usedMmr: number
  contribution: number
  rank: number | null
  status: 'counted' | 'eligible' | 'ineligible'
}

const averageCommanderMmrInsight = computed(() => {
  if (!showAverageCommanderMmrHighlight.value) return null

  const configuredTopCount = Math.max(1, leagueSettings.value.playerRating.topCommandersForAverageMmr)
  const minimumGames = Math.max(1, leagueSettings.value.playerRating.minimumGamesForAverageCommanderMmr)
  const fallbackMmr = Number.isFinite(leagueSettings.value.playerRating.missingCommanderMmr)
    ? leagueSettings.value.playerRating.missingCommanderMmr
    : 0
  const usePeakCommanderMmr = leagueSettings.value.playerRating.usePeakCommanderMmrForAverage

  const orderedRecords = chronologicalGames.value
    .map((game) => gameRecords.value[playerId.value]?.[game.gameId])
    .filter((record): record is NonNullable<typeof record> => Boolean(record))
  const slotReduction = calculateCommanderSlotReduction(orderedRecords, chronologicalGames.value, leagueSettings.value)
  const topCount = Math.max(1, configuredTopCount - slotReduction)

  const statsByCommander = new Map<string, { commander: string; plays: number; currentMmr: number; peakMmr: number }>()

  for (const record of orderedRecords) {
    const mmrValue = record.commanderMMRAfter ?? record.commanderMMRBefore ?? 0
    const current = statsByCommander.get(record.commander)
    statsByCommander.set(record.commander, {
      commander: record.commander,
      plays: (current?.plays ?? 0) + 1,
      currentMmr: mmrValue,
      peakMmr: Math.max(current?.peakMmr ?? mmrValue, mmrValue),
    })
  }

  const eligible = [...statsByCommander.values()]
    .filter((entry) => entry.plays >= minimumGames)
    .map((entry) => ({
      ...entry,
      sourceMmr: usePeakCommanderMmr ? entry.peakMmr : entry.currentMmr,
      usedMmr: usePeakCommanderMmr ? entry.peakMmr : entry.currentMmr,
    }))
    .sort((left, right) => right.sourceMmr - left.sourceMmr || left.commander.localeCompare(right.commander))

  const counted = eligible.slice(0, topCount)
  const countedNames = new Set(counted.map((entry) => entry.commander))
  const entries = Object.fromEntries(
    [...statsByCommander.values()].map((entry) => {
      const sourceMmr = usePeakCommanderMmr ? entry.peakMmr : entry.currentMmr
      const usedMmr = sourceMmr
      const rank = eligible.findIndex((eligibleEntry) => eligibleEntry.commander === entry.commander)
      const status: CommanderAverageMmrInsight['status'] = countedNames.has(entry.commander)
        ? 'counted'
        : entry.plays >= minimumGames
          ? 'eligible'
          : 'ineligible'

      return [entry.commander, {
        commander: entry.commander,
        plays: entry.plays,
        currentMmr: entry.currentMmr,
        peakMmr: entry.peakMmr,
        sourceMmr,
        usedMmr,
        contribution: countedNames.has(entry.commander) ? usedMmr / topCount : 0,
        rank: rank >= 0 ? rank + 1 : null,
        status,
      } satisfies CommanderAverageMmrInsight]
    }),
  ) as Record<string, CommanderAverageMmrInsight>

  const countedMmrSum = counted.reduce((sum, entry) => sum + entry.usedMmr, 0)
  const fallbackSlots = Math.max(0, topCount - counted.length)
  const averageCommanderMmr = (countedMmrSum + fallbackSlots * fallbackMmr) / topCount

  return {
    topCount,
    configuredTopCount,
    slotReduction,
    minimumGames,
    fallbackMmr,
    fallbackSlots,
    countedCommanders: counted.length,
    usePeakCommanderMmr,
    averageCommanderMmr,
    entries,
  }
})

const participationRate = computed(() => {
  if (!player.value) return 0
  const totalLeagueGames = games.value.length
  if (totalLeagueGames === 0) return 0
  return Math.round((player.value.gamesPlayed / totalLeagueGames) * 100)
})

function getAverageCommanderMmrInsight(commanderName: string) {
  return averageCommanderMmrInsight.value?.entries[commanderName] ?? null
}

function getAverageCommanderMmrInsightLabel(commanderName: string) {
  const insight = getAverageCommanderMmrInsight(commanderName)
  if (!insight) return ''
  if (insight.status === 'counted') {
    return insight.rank ? `Tribute (#${insight.rank})` : 'Tribute'
  }
  if (insight.status === 'eligible') return 'Eligible'
  return 'Not Eligible'
}

function isCommanderCounting(commanderName: string) {
  return getAverageCommanderMmrInsight(commanderName)?.status === 'counted'
}

function getCommanderCountingTooltip(commanderName: string) {
  return `${getAverageCommanderMmrInsightLabel(commanderName)} toward player rating. ${getAverageCommanderMmrInsightText(commanderName)}`
}

function getAverageCommanderMmrInsightText(commanderName: string) {
  const insight = getAverageCommanderMmrInsight(commanderName)
  const summary = averageCommanderMmrInsight.value
  if (!insight || !summary) return ''

 if (insight.status === 'counted') {
    if (insight.sourceMmr < summary.fallbackMmr) {
      return `Its ${summary.usePeakCommanderMmr ? 'peak' : 'current'} MMR is below the fallback, so the fallback MMR of ${fmt(summary.fallbackMmr)} is used for this slot.`
    }

   return `Uses ${summary.usePeakCommanderMmr ? 'peak' : 'current'} commander MMR and contributes ${fmt(insight.contribution)} to the player's Avg Cmdr MMR.`
 }

  if (insight.status === 'eligible') {
    return `Eligible at ${insight.plays} games, but outside the top ${summary.topCount} commanders currently counted.`
  }

  return `Not eligible yet: ${insight.plays}/${summary.minimumGames} games played for this commander.`
}

// ── Per-commander aggregation ─────────────────────────────────────────────────

interface CommanderRow {
  name: string
  plays: number
  first: number
  second: number
  last: number
  winRate: number
  avgPoints: number
  avgPlacement: number
  edgeScore: number
  edgeWithGames: number
  edgeWithoutGames: number
  edgeWithAvg: number
  edgeWithoutAvg: number
  edgeConfidence: number
  edgeRaw: number
  edgePickRate: number
  edgeImportanceScore: number
  edgeLowCommanderSample: boolean
  edgeLowPoolSample: boolean
  edgeReliable: boolean
  timeline: PlacementTimelinePoint[]
  mmr: number
  peakMmr: number
  mmrTier: CommanderMMRTier
  mmrTierLabel: string
  mmrTimeline: CommanderMMRTimelinePoint[]
  currentTitle: CommanderTitleResult
  title: CommanderTitleResult
  availableTitles: CommanderTitleResult[]
  timeframe: PlacementTimelineRange | null
}

// Commander titles are hidden on the profile for now; the markup and save logic stay in place.
const showCommanderTitles = false

type CommanderDeckLinkRecord = {
  playerName: string
  playerNameKey?: string
  commanderName: string
  commanderNameKey?: string
  archidektUrl: string
  archidektDeckId: string
  selectedTitle?: CommanderTitleId
  /** Cards in the deck's game changer / combo slots, one entry per slot. */
  slotCards?: string[][]
  retired?: boolean
  updatedAt?: string
}

type CommanderSlotCard = {
  name: string
  imageUrl: string
  scryfallUrl: string
}

type ArchidektDeckCard = {
  name: string
  quantity: number
  categories: string[]
}

type ArchidektDeckResponse = {
  deckId: string
  name: string
  owner: string
  url: string
  cards: ArchidektDeckCard[]
}

type DeckPanelCard = ArchidektDeckCard & {
  imageUrl: string | null
  hoverImageUrl: string | null
  manaValue: number
  typeLine: string
  scryfallUri: string
  groupLabel: string
  groupOrder: number
  loading: boolean
}

type DeckPanelGroup = {
  label: string
  count: number
  cards: DeckPanelCard[]
}

type DeckPanelData = {
  name: string
  owner: string
  url: string
  cardCount: number
  groups: DeckPanelGroup[]
}

const commanderDeckLinks = ref<Record<string, CommanderDeckLinkRecord>>({})
const commanderDeckInputs = reactive<Record<string, string>>({})
const deckLinkSaving = reactive<Record<string, boolean>>({})
const titleSaving = reactive<Record<string, boolean>>({})
const deckPopoverOpen = ref<string | null>(null)
const deckLinkErrors = reactive<Record<string, string>>({})
const titleErrors = reactive<Record<string, string>>({})
const playerPurchases = ref<Array<LoosterPurchaseRecord & { cardPrintings?: LoosterCardPrinting[] }>>([])
// Forwards the session cookie during SSR, so the purchases route sees the signed-in user.
const purchaseFetch = import.meta.server ? useRequestFetch() : $fetch
// Shop history tab: this player's purchases, newest first (the endpoint already sorts them).
const playerShopHistory = computed(() =>
  playerPurchases.value.filter((purchase) => purchase.playerName === displayPlayerName.value),
)
// Stat strip: bought Loosters only, the shop also sells commander slots.
const playerLoosters = computed(() => playerShopHistory.value.filter((purchase) => purchase.type === 'looster'))
// Purchases come newest first, so on a tie the most recently bought set wins.
const topLoosterSet = computed(() => {
  const sets = new Map<string, { code: string, name: string, count: number }>()
  for (const purchase of playerLoosters.value) {
    const code = purchase.set.trim().toLowerCase()
    if (!code) continue
    const entry = sets.get(code) ?? { code, name: purchase.set_name || code.toUpperCase(), count: 0 }
    entry.count += 1
    sets.set(code, entry)
  }
  return [...sets.values()].sort((left, right) => right.count - left.count)[0] ?? null
})
const topLoosterSetIcon = ref('')
watch(() => topLoosterSet.value?.code, async (code) => {
  topLoosterSetIcon.value = ''
  if (!import.meta.client || !code) return
  const set = await fetchSetByCode(code).catch(() => null)
  if (topLoosterSet.value?.code === code) topLoosterSetIcon.value = set?.icon_svg_uri ?? ''
}, { immediate: true })
// Game changer / combo slots come from the deck built in the cardpool; every player sees them here.
/** Images of the cards in the slots, by card name. */
const commanderSlotCards = ref<Record<string, CommanderSlotCard>>({})

function getCommanderDeckLink(commanderName: string) {
  const normalizedCommanderName = normalizeDeckIdentityKey(commanderName)
  const directMatch = commanderDeckLinks.value[normalizedCommanderName]
  if (directMatch?.archidektUrl) return directMatch

  return Object.values(commanderDeckLinks.value).find(
    (link) =>
      Boolean(link.archidektUrl) &&
      (link.commanderNameKey ?? normalizeDeckIdentityKey(link.commanderName)) === normalizedCommanderName,
  )
}

function getCommanderDeckEntry(commanderName: string) {
  const normalizedCommanderName = normalizeDeckIdentityKey(commanderName)
  return commanderDeckLinks.value[normalizedCommanderName]
    ?? Object.values(commanderDeckLinks.value).find(
      (link) => (link.commanderNameKey ?? normalizeDeckIdentityKey(link.commanderName)) === normalizedCommanderName,
    )
}

/** Slots to show: those the player has, or more when an imported deck is over the limit. */
function getCommanderSlotCount(commanderName: string) {
  const capacity = deckSlotCapacity(playerPurchases.value.filter((purchase) => purchase.playerName === displayPlayerName.value))
  return Math.max(capacity, getCommanderDeckEntry(commanderName)?.slotCards?.length ?? 0)
}

function getCommanderSlotValue(commanderName: string, slotIndex: number) {
  return getCommanderDeckEntry(commanderName)?.slotCards?.[slotIndex]?.join(' + ') ?? ''
}

function getCommanderSlotCards(commanderName: string, slotIndex: number): CommanderSlotCard[] {
  return (getCommanderDeckEntry(commanderName)?.slotCards?.[slotIndex] ?? [])
    .map((name) => commanderSlotCards.value[name] ?? { name, imageUrl: '', scryfallUrl: '' })
}

let slotCardsRequest = 0

/** Card images for the slots. Runs in the browser only; a card without an image shows its name. */
async function hydrateCommanderSlotCards() {
  if (!import.meta.client) return
  const request = ++slotCardsRequest
  const links = Object.values(commanderDeckLinks.value)
  const names = [...new Set(links.flatMap((link) => (link.slotCards ?? []).flat()))]
  const scryfallCards = names.length
    ? await fetchCardsByName(names).catch(() => new Map<string, ScryfallCard | null>())
    : new Map<string, ScryfallCard | null>()
  // The decks changed meanwhile: the newer request fills the slots.
  if (request !== slotCardsRequest) return

  const nextCards: Record<string, CommanderSlotCard> = {}
  for (const name of names) {
    const card = scryfallCards.get(name)
    if (!card) continue
    nextCards[name] = {
      name,
      imageUrl: getCardImageUrl(card, 'small') ?? getCardImageUrl(card, 'normal') ?? '',
      scryfallUrl: card.scryfall_uri ?? '',
    }
  }
  commanderSlotCards.value = nextCards
}

function getCommanderSelectedTitleId(commanderName: string) {
  const deckEntry = getCommanderDeckEntry(commanderName)
  if (deckEntry?.selectedTitle) return deckEntry.selectedTitle

  const playerKey = normalizeDeckIdentityKey(displayPlayerName.value)
  const commanderKey = normalizeDeckIdentityKey(commanderName)
  return commanderTitleSelections.value[playerKey]?.[commanderKey]
}

function getCommanderSelectedTitleValue(commander: CommanderRow) {
  return getCommanderSelectedTitleId(commander.name) ?? commander.currentTitle.id
}

function toggleDeckPopover(commanderName: string) {
  if (deckPopoverOpen.value === commanderName) {
    deckPopoverOpen.value = null
    return
  }

  const savedLink = getCommanderDeckLink(commanderName)
  commanderDeckInputs[commanderName] = savedLink?.archidektUrl ?? commanderDeckInputs[commanderName] ?? ''
  deckLinkErrors[commanderName] = ''
  deckPopoverOpen.value = commanderName
}

async function loadPlayerPurchases() {
  const response = await purchaseFetch<{ purchases: LoosterPurchaseRecord[] }>(
    `/api/players/${encodeURIComponent(displayPlayerName.value)}/purchases`,
  ).catch(() => ({ purchases: [] }))
  playerPurchases.value = response.purchases ?? []
  return playerPurchases.value
}

function normalizePlacement(placement: number, playerCount: number) {
  if (playerCount <= 1) return 0
  return (placement - 1) / (playerCount - 1)
}

function average(values: number[]) {
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function standardDeviation(values: number[]) {
  if (values.length === 0) return 0
  const mean = average(values)
  const variance = average(values.map((value) => (value - mean) ** 2))
  return Math.sqrt(variance)
}

// ── Per-commander timeframe filtering (drag-to-zoom on the commander chart) ────

const commanderTimeframes = reactive<Record<string, PlacementTimelineRange | undefined>>({})

const gameChronoIndex = computed(() => {
  const map = new Map<string, number>()
  chronologicalGames.value.forEach((game, index) => map.set(game.gameId, index))
  return map
})

function onCommanderRangeChange(commanderName: string, range: PlacementTimelineRange | null) {
  if (range) {
    commanderTimeframes[commanderName] = range
  } else {
    delete commanderTimeframes[commanderName]
  }
}

function getTimeframeFilteredGameRecords(playerName: string, range: PlacementTimelineRange): typeof gameRecords.value {
  const startIdx = gameChronoIndex.value.get(range.startGameId)
  const endIdx = gameChronoIndex.value.get(range.endGameId)
  if (startIdx === undefined || endIdx === undefined) return gameRecords.value

  const lo = Math.min(startIdx, endIdx)
  const hi = Math.max(startIdx, endIdx)
  const filtered: (typeof gameRecords.value)[string] = {}
  for (const [gameId, record] of Object.entries(gameRecords.value[playerName] ?? {})) {
    const idx = gameChronoIndex.value.get(gameId)
    if (idx !== undefined && idx >= lo && idx <= hi) filtered[gameId] = record
  }

  return { ...gameRecords.value, [playerName]: filtered }
}

// Kept separate from commanderRows so its array references stay stable when only
// commanderTimeframes changes — the chart relies on reference equality of `points`
// to know whether its own drag-selection is still valid.
const commanderChartTimelines = computed(() => {
  const names = new Set(allRecords.value.map((r) => r.commander))
  const map: Record<string, { timeline: PlacementTimelinePoint[]; mmrTimeline: CommanderMMRTimelinePoint[] }> = {}
  for (const name of names) {
    map[name] = {
      timeline: buildCommanderPlacementTimeline(chronologicalGames.value, gameRecords.value, playerId.value, name),
      mmrTimeline: buildCommanderMMRTimeline(chronologicalGames.value, gameRecords.value, playerId.value, name),
    }
  }
  return map
})

const commanderRows = computed((): CommanderRow[] => {
  const byCommander: Record<string, typeof allRecords.value> = {}
  for (const r of allRecords.value) {
    if (!byCommander[r.commander]) byCommander[r.commander] = []
    byCommander[r.commander].push(r)
  }

  return Object.entries(byCommander).map(([name, records]) => {
    const timeframe: PlacementTimelineRange | null = commanderTimeframes[name] ?? null
    const effectiveGameRecords = timeframe
      ? getTimeframeFilteredGameRecords(playerId.value, timeframe)
      : gameRecords.value
    const metrics = getPlayerCommanderMetrics(playerId.value, name, effectiveGameRecords)
    if (!metrics) return null
    const edgeMetrics = getPlayerCommanderPerformanceEdgeMetrics(playerId.value, name, effectiveGameRecords)
    const mmr = records[records.length - 1]?.commanderMMRAfter ?? 0
    const mmrTier = getCommanderTierFromMMR(mmr)
    const mmrTierLabel = commanderMmrTierLabel(mmrTier)
    const { timeline, mmrTimeline } = commanderChartTimelines.value[name] ?? { timeline: [], mmrTimeline: [] }
    const peakMmr = mmrTimeline.reduce((peak, point) => Math.max(peak, point.mmr), mmr)
    const titleSummary = getCommanderTitleSummary({
      playerName: playerId.value,
      commanderName: name,
      commanderRecords: records,
      playerRecords: allRecords.value,
      allRecords: Object.values(gameRecords.value).flatMap((entry) => Object.values(entry)),
      games: chronologicalGames.value,
      standings: standings.value,
    }, getCommanderSelectedTitleId(name))

    return {
      name,
      plays: metrics.plays,
      first: metrics.first,
      second: metrics.second,
      last: metrics.last,
      winRate: metrics.winRate,
      avgPoints: metrics.avgBasePoints,
      avgPlacement: metrics.avgPlacement,
      edgeScore: edgeMetrics?.weightedEdge ?? 0,
      edgeWithGames: edgeMetrics?.withGames ?? 0,
      edgeWithoutGames: edgeMetrics?.withoutGames ?? 0,
      edgeWithAvg: edgeMetrics?.withAvg ?? 0,
      edgeWithoutAvg: edgeMetrics?.withoutAvg ?? 0,
      edgeConfidence: edgeMetrics?.confidence ?? 0,
      edgeRaw: edgeMetrics?.rawEdge ?? 0,
      edgePickRate: edgeMetrics?.pickRate ?? 0,
      edgeImportanceScore: edgeMetrics?.importanceScore ?? 0,
      edgeLowCommanderSample: edgeMetrics?.hasLowCommanderSample ?? true,
      edgeLowPoolSample: edgeMetrics?.hasLowPoolSample ?? true,
      edgeReliable: edgeMetrics?.isReliable ?? false,
      timeline,
      mmr,
      peakMmr,
      mmrTier,
      mmrTierLabel,
      mmrTimeline,
      currentTitle: titleSummary.currentTitle,
      title: titleSummary.displayTitle,
      availableTitles: titleSummary.earnedTitles,
      timeframe,
    }
  }).filter((row): row is CommanderRow => !!row)
})

function formatCommanderMmr(value: number) {
  return `${Math.round(value)} MMR`
}

// Peak MMR reference line for the chart, only while the commander sits below its peak.
function getCommanderPeakReference(cmd: CommanderRow) {
  if (activeCommanderTimeline.value !== 'mmr') return null
  return Math.round(cmd.peakMmr) > Math.round(cmd.mmr) ? cmd.peakMmr : null
}

function commanderMmrTierLabel(tier: ReturnType<typeof getCommanderTierFromMMR>) {
  return tier.charAt(0).toUpperCase() + tier.slice(1)
}

// ── Card art images ───────────────────────────────────────────────────────────

const artUrls = ref(new Map<string, string>())
const previewUrls = ref(new Map<string, string>())

// Most-played commander: shown in the hero and used as its backdrop art.
const signatureCommander = computed(() =>
  [...commanderRows.value].sort((left, right) => right.plays - left.plays || right.mmr - left.mmr)[0] ?? null,
)
const heroArtUrl = computed(() =>
  signatureCommander.value ? artUrls.value.get(signatureCommander.value.name) ?? '' : '',
)

const playerTabs = computed(() => [
  {
    key: 'commanders' as const,
    label: 'Commanders',
    count: commanderRows.value.length,
    icon: 'M6 6 L20 20 M17 23 L23 17 M20 20 L24 24 M26 6 L12 20 M9 17 L15 23 M12 20 L8 24 M6 6 L6 10 M6 6 L10 6 M26 6 L22 6 M26 6 L26 10',
  },
  {
    key: 'cardpool' as const,
    label: 'Cardpool',
    count: playerCardpoolCount.value,
    icon: 'M11 9 H26 V28 H11 Z M7 5 H22 V9 M7 5 V24 H11 M15 15 L18.5 19 L15 23 L11.5 19 Z',
  },
  {
    key: 'shop' as const,
    label: 'Shop history',
    count: playerShopHistory.value.length,
    icon: 'M6 11 H26 L24 28 H8 Z M11 11 C11 4 21 4 21 11 M16 15 L19 19.5 L16 24 L13 19.5 Z',
  },
])

watch(
  commanderRows,
  async (rows) => {
    const names = rows.map((row) => row.name)
    await preloadCommanderImages(names, ['art_crop', 'normal'])

    const nextArtUrls = new Map<string, string>()
    const nextPreviewUrls = new Map<string, string>()

    for (const name of names) {
      nextArtUrls.set(name, getCachedCommanderImage(name, 'art_crop') ?? '')
      nextPreviewUrls.set(name, getCachedCommanderImage(name, 'normal') ?? '')
    }

    artUrls.value = nextArtUrls
    previewUrls.value = nextPreviewUrls
  },
  { immediate: true },
)

watch(
  [commanderRows, () => route.hash],
  () => {
    if (!import.meta.client || !route.hash.startsWith('#commander-')) return
    nextTick(() => {
      document.getElementById(route.hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  },
  { immediate: true },
)

const PREVIEW_OFFSET_X = 18
const PREVIEW_OFFSET_Y = 18

const cardPreview = reactive({
  visible: false,
  name: '',
  x: 0,
  y: 0,
})
const titlePreview = reactive<{
  visible: boolean
  title: CommanderTitleResult | null
  x: number
  y: number
}>({
  visible: false,
  title: null,
  x: 0,
  y: 0,
})
const prognosisPreview = reactive({
  visible: false,
  x: 0,
  y: 0,
})
const edgePreview = reactive<{
  visible: boolean
  commander: CommanderRow | null
  x: number
  y: number
}>({
  visible: false,
  commander: null,
  x: 0,
  y: 0,
})
const deckPanel = reactive<{
  open: boolean
  loading: boolean
  loadingCards: boolean
  error: string
  commanderName: string
  link: CommanderDeckLinkRecord | null
  deck: DeckPanelData | null
  loadedCards: number
  totalCards: number
}>({
  open: false,
  loading: false,
  loadingCards: false,
  error: '',
  commanderName: '',
  link: null,
  deck: null,
  loadedCards: 0,
  totalCards: 0,
})

function applyCommanderDeckLinks(links: CommanderDeckLinkRecord[]) {
  const nextLinks: Record<string, CommanderDeckLinkRecord> = {}

  for (const link of links) {
    const commanderKey = link.commanderNameKey ?? normalizeDeckIdentityKey(link.commanderName)
    nextLinks[commanderKey] = link
    if (isOwnProfile.value) commanderDeckInputs[link.commanderName] = link.archidektUrl
  }

  commanderDeckLinks.value = nextLinks
  void hydrateCommanderSlotCards()
}

function isCommanderRetired(commanderName: string) {
  // Retirement entries may intentionally have no Archidekt link, so use the
  // deck entry lookup rather than the link-only helper.
  return Boolean(getCommanderDeckEntry(commanderName)?.retired)
}

async function setCommanderRetired(commanderName: string, retired: boolean) {
  try {
    await $fetch('/api/commander-retirement', {
      method: 'PUT',
      body: { playerName: displayPlayerName.value, commanderName, retired },
    })
    const key = normalizeDeckIdentityKey(commanderName)
    const existing = commanderDeckLinks.value[key]
    commanderDeckLinks.value = {
      ...commanderDeckLinks.value,
      [key]: existing
        ? { ...existing, retired }
        : { playerName: displayPlayerName.value, commanderName, commanderNameKey: key, archidektUrl: '', archidektDeckId: '', retired },
    }
  } catch (error: any) {
    titleErrors[commanderName] = error?.data?.statusMessage ?? 'Could not update commander retirement.'
  }
}

async function loadCommanderDeckLinks(playerName: string) {
  if (!playerName) {
    commanderDeckLinks.value = {}
    return []
  }

  const links = await $fetch<CommanderDeckLinkRecord[]>('/api/deck-links', {
    query: { playerName },
  }).catch(() => [])

  applyCommanderDeckLinks(links)
  return links
}

const { data: loadedDeckLinks } = await useAsyncData(
  () => `player-deck-links:${displayPlayerName.value}`,
  () => loadCommanderDeckLinks(displayPlayerName.value),
  { watch: [displayPlayerName] },
)
// After a full page load the loader only ran on the server: take its result from the payload.
if (loadedDeckLinks.value && !Object.keys(commanderDeckLinks.value).length) applyCommanderDeckLinks(loadedDeckLinks.value)

let deckLinksRequest = 0
/** Loads the decks' public side again (links, slots); on an error the current one stays. */
async function refreshCommanderDeckLinks() {
  const playerName = displayPlayerName.value
  const request = ++deckLinksRequest
  const links = await $fetch<CommanderDeckLinkRecord[]>('/api/deck-links', { query: { playerName } }).catch(() => null)
  if (links && request === deckLinksRequest && playerName === displayPlayerName.value) applyCommanderDeckLinks(links)
}

// Decks are edited in the cardpool tab: back on the commanders, their slots are up to date.
// The cardpool saves its last change while closing, so that save reloads them as well.
watch(activeTab, (tab) => {
  if (tab === 'commanders') void refreshCommanderDeckLinks()
})
function onDeckSaved() {
  if (activeTab.value === 'commanders') void refreshCommanderDeckLinks()
}
const { data: loadedPurchases } = await useAsyncData(
  () => `player-purchases:${displayPlayerName.value}`,
  () => loadPlayerPurchases(),
  { watch: [displayPlayerName] },
)
// After a full page load the loader only ran on the server: take its result from the payload.
if (loadedPurchases.value) playerPurchases.value = loadedPurchases.value
// Cards owned by this player. The route decides what this viewer may see:
// the owner gets every copy and their decks, others only the free copies.
const {
  data: playerCardpoolData,
  pending: playerCardpoolPending,
  refresh: refreshPlayerCardpool,
} = await useAsyncData(
  () => `player-cardpool:${displayPlayerName.value}`,
  () => purchaseFetch<CardpoolResponse>(`/api/players/${encodeURIComponent(displayPlayerName.value)}/cardpool`)
    .catch(() => null),
  { watch: [displayPlayerName] },
)
const playerCardpoolCount = computed(() => playerCardpoolData.value?.cards.filter((card) => card.quantity > 0).length ?? 0)

// Cards change hands live: a completed trade (or an import, a looster …) pushes
// a cardpool change over the realtime socket, and an open cardpool reloads.
const { cardpoolChange } = useRealtimeNotifications()
let cardpoolReloadTimer: ReturnType<typeof setTimeout> | undefined
watch(() => cardpoolChange.value.seq, () => {
  if (cardpoolChange.value.playerKey !== normalizeDeckIdentityKey(displayPlayerName.value)) return
  clearTimeout(cardpoolReloadTimer)
  cardpoolReloadTimer = setTimeout(() => {
    void refreshPlayerCardpool()
    void refreshCommanderDeckLinks()
  }, 250)
})
onBeforeUnmount(() => clearTimeout(cardpoolReloadTimer))
const cardpoolCommanderNames = computed(() => commanderRows.value.map((row) => row.name))
const deckCardPreview = reactive<{
  visible: boolean
  hoverImageUrl: string | null
  x: number
  y: number
}>({
  visible: false,
  hoverImageUrl: null,
  x: 0,
  y: 0,
})

function calcPreviewPosition(e: MouseEvent, width: number, height: number) {
  let x = e.clientX + PREVIEW_OFFSET_X
  let y = e.clientY + PREVIEW_OFFSET_Y
  if (x + width > window.innerWidth) x = e.clientX - width - PREVIEW_OFFSET_X
  if (y + height > window.innerHeight) y = e.clientY - height - PREVIEW_OFFSET_Y
  return { x: x + window.scrollX, y: y + window.scrollY }
}

function onCardPreviewEnter(name: string, e: MouseEvent) {
  cardPreview.name = name
  cardPreview.visible = true
  const pos = calcPreviewPosition(e, 260, 364)
  cardPreview.x = pos.x
  cardPreview.y = pos.y
}

function onCardPreviewMove(e: MouseEvent) {
  if (!cardPreview.visible) return
  const pos = calcPreviewPosition(e, 260, 364)
  cardPreview.x = pos.x
  cardPreview.y = pos.y
}

function onCardPreviewLeave() {
  cardPreview.visible = false
}

function onTitleEnter(title: CommanderTitleResult, e: MouseEvent) {
  titlePreview.title = title
  titlePreview.visible = true
  const pos = calcPreviewPosition(e, 250, 180)
  titlePreview.x = pos.x
  titlePreview.y = pos.y
}

function onTitleMove(e: MouseEvent) {
  if (!titlePreview.visible) return
  const pos = calcPreviewPosition(e, 250, 180)
  titlePreview.x = pos.x
  titlePreview.y = pos.y
}

function onTitleLeave() {
  titlePreview.visible = false
}

function onPrognosisEnter(e: MouseEvent) {
  prognosisPreview.visible = true
  const pos = calcPreviewPosition(e, 320, 260)
  prognosisPreview.x = pos.x
  prognosisPreview.y = pos.y
}

function onPrognosisMove(e: MouseEvent) {
  if (!prognosisPreview.visible) return
  const pos = calcPreviewPosition(e, 320, 260)
  prognosisPreview.x = pos.x
  prognosisPreview.y = pos.y
}

function onPrognosisLeave() {
  prognosisPreview.visible = false
}

function onEdgeEnter(commander: CommanderRow, e: MouseEvent) {
  edgePreview.visible = true
  edgePreview.commander = commander
  const pos = calcPreviewPosition(e, 340, 230)
  edgePreview.x = pos.x
  edgePreview.y = pos.y
}

function onEdgeMove(e: MouseEvent) {
  if (!edgePreview.visible) return
  const pos = calcPreviewPosition(e, 340, 230)
  edgePreview.x = pos.x
  edgePreview.y = pos.y
}

function onEdgeLeave() {
  edgePreview.visible = false
  edgePreview.commander = null
}

function onDeckCardEnter(hoverImageUrl: string | null, e: MouseEvent) {
  if (!hoverImageUrl) return
  deckCardPreview.hoverImageUrl = hoverImageUrl
  deckCardPreview.visible = true
  const pos = calcPreviewPosition(e, 260, 364)
  deckCardPreview.x = pos.x
  deckCardPreview.y = pos.y
}

function onDeckCardMove(e: MouseEvent) {
  if (!deckCardPreview.visible) return
  const pos = calcPreviewPosition(e, 260, 364)
  deckCardPreview.x = pos.x
  deckCardPreview.y = pos.y
}

function onDeckCardLeave() {
  deckCardPreview.visible = false
  deckCardPreview.hoverImageUrl = null
}

// ── Sort ──────────────────────────────────────────────────────────────────────

const deckPanelCache = new Map<string, DeckPanelData>()
let activeDeckLoadToken = 0

watch(
  isOwnProfile,
  (value) => {
    if (!value) return
    for (const [commanderName, link] of Object.entries(commanderDeckLinks.value)) {
      commanderDeckInputs[commanderName] = link.archidektUrl
    }
  },
  { immediate: true },
)

useScrollLock(() => deckPanel.open)

if (import.meta.client) {
  const onKeydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && deckPanel.open) closeDeckPanel()
  }

  onMounted(() => {
    window.addEventListener('keydown', onKeydown)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKeydown)
  })
}

async function saveCommanderDeckLink(commanderName: string) {
  const archidektUrl = (commanderDeckInputs[commanderName] ?? '').trim()
  deckLinkSaving[commanderName] = true
  deckLinkErrors[commanderName] = ''

  if (!extractArchidektDeckId(archidektUrl)) {
    deckLinkErrors[commanderName] = 'Please enter a valid Archidekt deck URL.'
    deckLinkSaving[commanderName] = false
    return
  }

  try {
    const result = await $fetch<{ ok: boolean; link: CommanderDeckLinkRecord }>('/api/deck-links', {
      method: 'PUT',
      body: {
        playerName: displayPlayerName.value,
        commanderName,
        archidektUrl,
      },
    })

    const commanderKey = result.link.commanderNameKey ?? normalizeDeckIdentityKey(commanderName)
    commanderDeckLinks.value = {
      ...commanderDeckLinks.value,
      [commanderKey]: { ...result.link, slotCards: commanderDeckLinks.value[commanderKey]?.slotCards },
    }
    commanderDeckInputs[commanderName] = result.link.archidektUrl
    // A deck without cards just got them from Archidekt, slots included.
    void refreshCommanderDeckLinks()
  } catch (error: any) {
    deckLinkErrors[commanderName] = error?.data?.statusMessage ?? 'Could not save deck link.'
  } finally {
    deckLinkSaving[commanderName] = false
  }
}

async function saveCommanderTitle(commander: CommanderRow, selectedTitle: CommanderTitleId) {
  const commanderName = commander.name
  titleSaving[commanderName] = true
  titleErrors[commanderName] = ''

  if (!commander.availableTitles.some((title) => title.id === selectedTitle)) {
    titleErrors[commanderName] = 'This commander has not earned that title yet.'
    titleSaving[commanderName] = false
    return
  }

  try {
    const result = await $fetch<{
      ok: boolean
      selection: {
        playerName: string
        playerNameKey?: string
        commanderName: string
        commanderNameKey?: string
        selectedTitle: CommanderTitleId
      }
    }>('/api/commander-titles', {
      method: 'PUT',
      body: {
        playerName: displayPlayerName.value,
        commanderName,
        selectedTitle,
      },
    })

    const commanderKey = result.selection.commanderNameKey ?? normalizeDeckIdentityKey(commanderName)
    const existingEntry = getCommanderDeckEntry(commanderName)

    commanderDeckLinks.value = {
      ...commanderDeckLinks.value,
      [commanderKey]: {
        playerName: displayPlayerName.value,
        playerNameKey: result.selection.playerNameKey,
        commanderName: result.selection.commanderName,
        commanderNameKey: commanderKey,
        archidektUrl: existingEntry?.archidektUrl ?? '',
        archidektDeckId: existingEntry?.archidektDeckId ?? '',
        selectedTitle: result.selection.selectedTitle,
        updatedAt: existingEntry?.updatedAt,
      },
    }

    const playerKey = result.selection.playerNameKey ?? normalizeDeckIdentityKey(displayPlayerName.value)
    commanderTitleSelections.value = {
      ...commanderTitleSelections.value,
      [playerKey]: {
        ...(commanderTitleSelections.value[playerKey] ?? {}),
        [commanderKey]: result.selection.selectedTitle,
      },
    }
  } catch (error: any) {
    titleErrors[commanderName] = error?.data?.statusMessage ?? 'Could not save commander title.'
  } finally {
    titleSaving[commanderName] = false
  }
}

function onCommanderTitleChange(commander: CommanderRow, event: Event) {
  const selectedTitle = (event.target as HTMLSelectElement).value as CommanderTitleId
  void saveCommanderTitle(commander, selectedTitle)
}

async function clearCommanderDeckLink(commanderName: string) {
  deckLinkSaving[commanderName] = true
  deckLinkErrors[commanderName] = ''

  try {
    await $fetch('/api/deck-links', {
      method: 'PUT',
      body: {
        playerName: displayPlayerName.value,
        commanderName,
        archidektUrl: '',
      },
    })

    const nextLinks = { ...commanderDeckLinks.value }
    delete nextLinks[normalizeDeckIdentityKey(commanderName)]
    commanderDeckLinks.value = nextLinks
    commanderDeckInputs[commanderName] = ''
    // Only the link is gone: a deck built in the cardpool keeps its slots.
    void refreshCommanderDeckLinks()

    if (deckPanel.commanderName === commanderName) closeDeckPanel()
  } catch (error: any) {
    deckLinkErrors[commanderName] = error?.data?.statusMessage ?? 'Could not remove deck link.'
  } finally {
    deckLinkSaving[commanderName] = false
  }
}

async function openCommanderDeck(commander: CommanderRow) {
  const link = getCommanderDeckLink(commander.name)
  if (!link?.archidektDeckId) return
  const loadToken = ++activeDeckLoadToken

  deckPanel.open = true
  deckPanel.loading = true
  deckPanel.loadingCards = false
  deckPanel.error = ''
  deckPanel.commanderName = commander.name
  deckPanel.link = link
  deckPanel.deck = null
  deckPanel.loadedCards = 0
  deckPanel.totalCards = 0

  const cachedDeck = deckPanelCache.get(link.archidektDeckId)
  if (cachedDeck) {
    deckPanel.deck = cachedDeck
    deckPanel.loading = false
    return
  }

  try {
    const deck = await $fetch<ArchidektDeckResponse>(`/api/archidekt/${link.archidektDeckId}`)
    if (loadToken !== activeDeckLoadToken) return

    deckPanel.deck = createDeckPanelData(deck)
    deckPanel.totalCards = deck.cards.length
    deckPanel.loading = false
    deckPanel.loadingCards = true

    const normalizedDeck = await hydrateDeckPanelData(deck, loadToken)
    if (loadToken !== activeDeckLoadToken) return

    deckPanelCache.set(link.archidektDeckId, normalizedDeck)
    deckPanel.deck = normalizedDeck
  } catch (error: any) {
    deckPanel.error = error?.data?.statusMessage ?? 'Could not load this deck from Archidekt.'
  } finally {
    if (loadToken === activeDeckLoadToken) {
      deckPanel.loading = false
      deckPanel.loadingCards = false
    }
  }
}

function closeDeckPanel() {
  activeDeckLoadToken += 1
  deckPanel.open = false
  deckPanel.loading = false
  deckPanel.loadingCards = false
}

const COMMANDER_TIER_SORT_ORDER: Record<CommanderMMRTier, number> = {
  god: 0,
  legend: 1,
  diamond: 2,
  platinum: 3,
  gold: 4,
  silver: 5,
  bronze: 6,
  trash: 7,
}

const sortOptions = [
  { key: 'tier',      label: 'Tier' },
  { key: 'plays',     label: 'Plays' },
  { key: 'avgPoints', label: 'Avg Pts' },
  { key: 'winRate',   label: 'Win %' },
  { key: 'alpha',     label: 'A–Z' },
]

const sortKey = ref<string>('tier')

const sortedCommanders = computed(() => {
  const rows = [...commanderRows.value]
  switch (sortKey.value) {
    case 'tier':
      return rows.sort((a, b) =>
        (COMMANDER_TIER_SORT_ORDER[a.mmrTier] - COMMANDER_TIER_SORT_ORDER[b.mmrTier]) ||
        (b.mmr - a.mmr) ||
        (b.plays - a.plays) ||
        a.name.localeCompare(b.name),
      )
    case 'avgPoints': return rows.sort((a, b) => b.avgPoints - a.avgPoints)
    case 'winRate':   return rows.sort((a, b) => b.winRate - a.winRate)
    case 'alpha':     return rows.sort((a, b) => a.name.localeCompare(b.name))
    default:          return rows.sort((a, b) => b.plays - a.plays)
  }
})

// ── Helpers ───────────────────────────────────────────────────────────────────

const TYPE_GROUPS = [
  { label: 'Commander', order: 0 },
  { label: 'Creature', order: 1 },
  { label: 'Planeswalker', order: 2 },
  { label: 'Battle', order: 3 },
  { label: 'Artifact', order: 4 },
  { label: 'Enchantment', order: 5 },
  { label: 'Instant', order: 6 },
  { label: 'Sorcery', order: 7 },
  { label: 'Land', order: 8 },
  { label: 'Other', order: 9 },
] as const

function getDeckCardGroup(typeLine: string, categories: string[]) {
  const normalizedCategories = categories.map((category) => category.toLowerCase())
  if (normalizedCategories.some((category) => category.includes('commander'))) return TYPE_GROUPS[0]
  if (typeLine.includes('Creature')) return TYPE_GROUPS[1]
  if (typeLine.includes('Planeswalker')) return TYPE_GROUPS[2]
  if (typeLine.includes('Battle')) return TYPE_GROUPS[3]
  if (typeLine.includes('Artifact')) return TYPE_GROUPS[4]
  if (typeLine.includes('Enchantment')) return TYPE_GROUPS[5]
  if (typeLine.includes('Instant')) return TYPE_GROUPS[6]
  if (typeLine.includes('Sorcery')) return TYPE_GROUPS[7]
  if (typeLine.includes('Land')) return TYPE_GROUPS[8]
  return TYPE_GROUPS[9]
}

async function buildDeckPanelData(deck: ArchidektDeckResponse): Promise<DeckPanelData> {
  // Scryfall asks for 50–100 ms between requests.
  // Process in batches of 6 with an 600 ms pause between batches so we
  // never exceed ~10 req/s, even for large decks.
  const scryfallCards = await fetchCardsByName(deck.cards.map((card) => card.name))
  const enrichedCards = deck.cards.map((card): DeckPanelCard =>
    createDeckPanelCardWithScryfall(card, scryfallCards.get(card.name) ?? null),
  )

  const groupsMap = new Map<string, DeckPanelGroup>()
  for (const card of enrichedCards) {
    const existingGroup = groupsMap.get(card.groupLabel) ?? {
      label: card.groupLabel,
      count: 0,
      cards: [],
    }

    existingGroup.count += card.quantity
    existingGroup.cards.push(card)
    groupsMap.set(card.groupLabel, existingGroup)
  }

  const groups = [...groupsMap.values()]
    .map((group) => ({
      ...group,
      cards: [...group.cards].sort((a, b) =>
        a.manaValue - b.manaValue
        || a.name.localeCompare(b.name),
      ),
    }))
    .sort((a, b) => {
      const aOrder = enrichedCards.find((card) => card.groupLabel === a.label)?.groupOrder ?? 999
      const bOrder = enrichedCards.find((card) => card.groupLabel === b.label)?.groupOrder ?? 999
      return aOrder - bOrder || a.label.localeCompare(b.label)
    })

  return {
    name: deck.name,
    owner: deck.owner,
    url: deck.url,
    cardCount: deck.cards.reduce((sum, card) => sum + card.quantity, 0),
    groups,
  }
}

function buildDeckPanelGroups(cards: DeckPanelCard[]) {
  const groupsMap = new Map<string, DeckPanelGroup>()

  for (const card of cards) {
    const existingGroup = groupsMap.get(card.groupLabel) ?? {
      label: card.groupLabel,
      count: 0,
      cards: [],
    }

    existingGroup.count += card.quantity
    existingGroup.cards.push(card)
    groupsMap.set(card.groupLabel, existingGroup)
  }

  return [...groupsMap.values()]
    .map((group) => ({
      ...group,
      cards: [...group.cards].sort((a, b) =>
        a.groupOrder - b.groupOrder
        || a.manaValue - b.manaValue
        || a.name.localeCompare(b.name),
      ),
    }))
    .sort((a, b) => {
      const aOrder = a.cards[0]?.groupOrder ?? 999
      const bOrder = b.cards[0]?.groupOrder ?? 999
      return aOrder - bOrder || a.label.localeCompare(b.label)
    })
}

function createDeckPanelCard(card: ArchidektDeckCard): DeckPanelCard {
  const group = getDeckCardGroup('Unknown', card.categories)

  return {
    ...card,
    imageUrl: null,
    hoverImageUrl: null,
    manaValue: 999,
    typeLine: 'Unknown',
    scryfallUri: '',
    groupLabel: group.label,
    groupOrder: group.order,
    loading: true,
  }
}

function createDeckPanelCardWithScryfall(card: ArchidektDeckCard, scryfallCard: ScryfallCard | null): DeckPanelCard {
  const typeLine = scryfallCard?.type_line ?? 'Unknown'
  const manaValue = Number(scryfallCard?.cmc ?? 999)
  const group = getDeckCardGroup(typeLine, card.categories)

  return {
    ...card,
    imageUrl: scryfallCard ? getCardImageUrl(scryfallCard, 'small') : null,
    hoverImageUrl: scryfallCard ? getCardImageUrl(scryfallCard, 'normal') : null,
    manaValue,
    typeLine,
    scryfallUri: scryfallCard?.scryfall_uri ?? '',
    groupLabel: group.label,
    groupOrder: group.order,
    loading: false,
  }
}

function createDeckPanelData(deck: ArchidektDeckResponse): DeckPanelData {
  const cards = deck.cards.map(createDeckPanelCard)

  return {
    name: deck.name,
    owner: deck.owner,
    url: deck.url,
    cardCount: deck.cards.reduce((sum, card) => sum + card.quantity, 0),
    groups: buildDeckPanelGroups(cards),
  }
}

async function hydrateDeckPanelData(deck: ArchidektDeckResponse, loadToken: number): Promise<DeckPanelData> {
  const cards = deck.cards.map(createDeckPanelCard)
  const scryfallCards = await fetchCardsByName(cards.map((card) => card.name))

  for (const card of cards) {
    if (loadToken !== activeDeckLoadToken) {
      return {
        name: deck.name,
        owner: deck.owner,
        url: deck.url,
        cardCount: deck.cards.reduce((sum, entry) => sum + entry.quantity, 0),
        groups: buildDeckPanelGroups(cards),
      }
    }

    Object.assign(card, createDeckPanelCardWithScryfall(card, scryfallCards.get(card.name) ?? null))

    if (loadToken === activeDeckLoadToken) {
      deckPanel.loadedCards += 1
      if (deckPanel.deck) {
        deckPanel.deck = {
          ...deckPanel.deck,
          groups: buildDeckPanelGroups(cards),
        }
      }
    }
  }

  return {
    name: deck.name,
    owner: deck.owner,
    url: deck.url,
    cardCount: deck.cards.reduce((sum, card) => sum + card.quantity, 0),
    groups: buildDeckPanelGroups(cards),
  }
}

function fmtManaValue(value: number) {
  return value % 1 === 0 ? String(value) : value.toFixed(1).replace(/\.0$/, '')
}

function fmt(n: number): string {
  if (n === 0) return '0'
  return n % 1 === 0 ? String(n) : n.toFixed(3).replace(/\.?0+$/, '')
}

function formatSignedPercent(value: number) {
  const rounded = Math.round(value * 1000) / 10
  const prefix = rounded > 0 ? '+' : ''
  const absRounded = Math.abs(rounded)
  const display = absRounded % 1 === 0 ? String(absRounded) : absRounded.toFixed(1).replace(/\.0$/, '')
  return `${prefix}${rounded < 0 ? '-' : ''}${display}%`
}


function getEdgeTooltipText(cmd: CommanderRow) {
  if (!cmd.edgeReliable) {
    return `Not reliable yet: only ${cmd.edgeWithoutGames} games outside ${cmd.name}.`
  }

  if (cmd.edgeLowCommanderSample) {
    return `${formatSignedPercent(cmd.edgeScore)} weighted edge. Low sample: ${cmd.edgeWithGames} games with ${cmd.name}.`
  }

  return `${formatSignedPercent(cmd.edgeScore)} weighted edge vs this player's other commanders.`
}
</script>

<style lang="scss" scoped>
.player {

  // The tab bar above provides the spacing.
  &__section {
    margin-top: 0;
  }

  &__section-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: $spacing-4;
    gap: $spacing-4;
    flex-wrap: wrap;
  }

  &__section-title {
    font-size: $font-size-xl;
    color: $color-text;
  }

  &__section-heading {
    display: flex;
    flex-direction: column;
    gap: $spacing-1;
    min-width: 0;
  }

  &__section-summary {
    display: flex;
    flex-wrap: wrap;
    gap: $spacing-1 $spacing-3;
    font-size: $font-size-xs;
    color: rgba($color-text-muted, 0.88);
  }

  &__sort {
    display: inline-flex;
    align-items: center;
    gap: $spacing-2;
  }

  &__sort-label {
    @include ui-label(0.66rem);
    color: $color-text-muted;
  }

  &__sort-options {
    @include sort-toggle-group;
  }

  &__sort-btn {
    @include sort-toggle;

    &--active {
      @include sort-toggle-active;
    }
  }

  &__not-found {
    margin-top: $spacing-8;
    color: $color-text-muted;
    font-size: $font-size-lg;
  }
}

// ── Commander row list ────────────────────────────────────────────────────────

// ── Hero (full viewport width) ────────────────────────────────────────────────
// Bleeds out of .page: pulled up under the nav's bottom margin and widened to
// the viewport. Its inner column re-applies the page's max width.
.player-hero {
  position: relative;
  width: 100vw;
  margin-left: calc(50% - 50vw);
  margin-top: calc(-1 * (#{$spacing-8} + #{$spacing-6}));
  // The tab bar sits flush underneath.
  margin-bottom: 0;
  border-bottom: 1px solid rgba($color-accent, 0.28);
  background: #050404;
  overflow: hidden;
  isolation: isolate;

  &::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    bottom: -1px;
    height: 1px;
    background: linear-gradient(90deg, transparent, rgba($color-accent, 0.75) 25%, rgba($color-accent, 0.75) 75%, transparent);
  }

  &__backdrop {
    position: absolute;
    inset: 0;
    z-index: -1;
    background:
      radial-gradient(60% 90% at 85% 10%, rgba($color-primary-dark, 0.35), transparent 70%),
      #050404;

    &::after {
      content: '';
      position: absolute;
      inset: 0;
      background:
        linear-gradient(90deg, rgba(5, 4, 4, 0.96) 0%, rgba(5, 4, 4, 0.7) 40%, rgba(5, 4, 4, 0.5) 72%, rgba(5, 4, 4, 0.85) 100%),
        linear-gradient(180deg, rgba(5, 4, 4, 0.1) 0%, rgba(5, 4, 4, 0.35) 45%, rgba(5, 4, 4, 0.6) 80%, rgba(5, 4, 4, 0.92) 100%);
    }
  }

  &__backdrop-art {
    position: absolute;
    top: 0;
    right: 0;
    width: 78%;
    height: 100%;
    object-fit: cover;
    object-position: center 25%;
    filter: saturate(0.75) contrast(1.1) brightness(0.8);
    mask-image: linear-gradient(90deg, transparent 0%, #000 45%);
  }

  &__inner {
    max-width: 1445px;
    margin: 0 auto;
    padding: $spacing-6 $spacing-8 0;
  }

  &__back {
    display: inline-block;
    margin-bottom: $spacing-6;
    @include ui-label(0.72rem);
    color: $color-text-muted;

    &:hover {
      color: $color-accent;
    }
  }

  &__main {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: $spacing-8;
    padding-bottom: $spacing-8;
  }

  // Portrait in a double gilt frame, with a diamond rank seal on the corner.
  &__portrait {
    position: relative;
    width: 168px;
    height: 168px;
    padding: 5px;
    border: 1px solid rgba($color-accent, 0.7);
    background: #050404;
    box-shadow:
      0 0 0 4px #050404,
      0 0 0 5px rgba($color-accent, 0.25),
      0 18px 40px -12px rgba(0, 0, 0, 0.9);
  }

  &__portrait-img,
  &__portrait-fallback {
    width: 100%;
    height: 100%;
  }

  &__portrait-img {
    display: block;
    object-fit: cover;
    object-position: center top;
    filter: saturate(0.9) contrast(1.05);
  }

  &__portrait-fallback {
    display: grid;
    place-items: center;
    background: linear-gradient(160deg, #1a1714, #080707);
    font-family: $font-family-display;
    font-size: 3rem;
    font-weight: $font-weight-semibold;
    color: $color-accent;
  }

  &__rank-seal {
    position: absolute;
    right: -16px;
    bottom: -16px;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 1px solid rgba($color-accent, 0.8);
    background: linear-gradient(135deg, #1f1a14, #050404);
    color: $color-accent;
    font-family: $font-family-display;
    font-size: 1.05rem;
    font-weight: $font-weight-bold;
    clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);

    &--1 { background: linear-gradient(135deg, #f3cd8a, #8a6a28); color: #120d06; }
    &--2 { background: linear-gradient(135deg, #f2f3f5, #6d7076); color: #0d0e10; }
    &--3 { background: linear-gradient(135deg, #e9a774, #6b3c1d); color: #140a04; }
  }

  &__eyebrow {
    @include ui-label(0.72rem);
    letter-spacing: 0.28em;
    color: $color-accent;
    margin-bottom: $spacing-2;
  }

  &__name {
    margin: 0;
    font-size: clamp(2.4rem, 5vw, 4.4rem);
    font-weight: $font-weight-semibold;
    line-height: 0.95;
    letter-spacing: 0.04em;
    color: #f6eddc;
    text-shadow: 0 3px 24px rgba(0, 0, 0, 0.9);
    overflow-wrap: anywhere;
  }

  &__tags {
    display: flex;
    flex-wrap: wrap;
    gap: $spacing-2;
    margin-top: $spacing-4;
  }

  &__tag {
    display: inline-flex;
    align-items: baseline;
    gap: $spacing-2;
    padding: 5px 10px;
    background: rgba(5, 4, 4, 0.7);
    color: $color-text;
    font-size: $font-size-sm;
    text-decoration: none;

    a {
      color: $color-text;
    }

    &:hover,
    a:hover {
      color: $color-accent-light;
    }

    &--warn {
      border-color: rgba($color-warning, 0.5);
      color: $color-warning;
    }

  }

  &__tag-label {
    @include ui-label(0.62rem);
    color: $color-text-muted;
  }

  &__tag-meta {
    font-size: $font-size-xs;
    color: $color-text-muted;
  }

  &__rating {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 2px;
    padding: $spacing-4 $spacing-6;
    background: linear-gradient(180deg, rgba(20, 17, 13, 0.85), rgba(5, 4, 4, 0.9));

    &:hover .player-hero__rating-popover,
    &:focus-within .player-hero__rating-popover {
      opacity: 1;
      transform: translateY(0);
      pointer-events: auto;
    }
  }

  &__rating-label {
    @include ui-label(0.7rem);
    letter-spacing: 0.24em;
    color: $color-text-muted;
  }

  &__rating-value {
    display: inline-flex;
    align-items: center;
    gap: $spacing-2;
    padding: 0;
    border: 0;
    background: none;
    color: $color-accent;
    font-family: $font-family-display;
    font-size: 3.2rem;
    font-weight: $font-weight-semibold;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    text-shadow: 0 0 24px rgba($color-accent, 0.25);

    &:hover {
      color: $color-accent-light;
    }
  }

  // Cardpool and shop history: the number only, nothing to hover or click.
  &__rating--static &__rating-value {
    cursor: default;

    &:hover {
      color: $color-accent;
    }
  }

  &__rating-hint {
    font-size: 0.68rem;
    color: rgba($color-text-muted, 0.8);
  }

  &__rating-popover {
    position: absolute;
    top: calc(100% + 8px);
    right: 0;
    z-index: 30;
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 300px;
    padding: 12px;
    border: 1px solid rgba($color-accent, 0.4);
    background: rgba(5, 4, 4, 0.98);
    box-shadow: $shadow-lg;
    opacity: 0;
    pointer-events: none;
    transform: translateY(-4px);
    transition: opacity $transition-fast, transform $transition-fast;
  }

  &__rating-pie {
    position: relative;
    display: grid;
    place-items: center;
    flex: 0 0 84px;
    width: 84px;
    aspect-ratio: 1;
    border-radius: 50%;

    &::after {
      content: '';
      position: absolute;
      width: 40px;
      height: 40px;
      border-radius: 50%;
      background: #050404;
    }

    span {
      position: relative;
      z-index: 1;
      font-size: 11px;
      font-weight: $font-weight-bold;
    }
  }

  &__rating-legend {
    display: grid;
    gap: 3px;
    flex: 1;
    font-size: 0.68rem;

    > span {
      display: grid;
      grid-template-columns: 8px minmax(0, 1fr) auto;
      align-items: center;
      gap: 6px;
    }

    i {
      width: 8px;
      height: 8px;
    }
  }

  &__rating-legend-label {
    text-transform: capitalize;
    color: $color-text;
  }

  &__rating-legend-value {
    color: $color-text-muted;
    font-variant-numeric: tabular-nums;
  }

  // Wrapper around stats + Form; animates its height to zero when collapsed.
  &__details {
    display: grid;
    grid-template-rows: 1fr;
    opacity: 1;
    transition: grid-template-rows 0.35s ease, opacity 0.25s ease;

    &--collapsed {
      grid-template-rows: 0fr;
      opacity: 0;
    }
  }

  &__details-inner {
    min-height: 0;
    overflow: hidden;
  }

  // Stat strip along the bottom edge of the hero.
  &__stats {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    border-top: 1px solid rgba($color-accent, 0.22);
    background: rgba(5, 4, 4, 0.55);
  }

  &__stat {
    padding: $spacing-3 $spacing-4;
    border-left: 1px solid rgba($color-accent, 0.14);

    &:first-child {
      border-left: 0;
    }

    dt {
      @include ui-label(0.64rem);
      color: $color-text-muted;
    }

    dd {
      font-family: $font-family-display;
      font-size: 1.45rem;
      font-weight: $font-weight-medium;
      color: $color-text;
      font-variant-numeric: tabular-nums;
    }

    &--hoverable {
      cursor: help;

      dd {
        text-decoration: underline dotted rgba($color-accent, 0.6);
        text-underline-offset: 4px;
      }
    }

    &--mmr dd {
      display: flex;
      align-items: center;
      gap: 6px;
      color: $color-mmr;
      font-weight: $font-weight-semibold;
    }
  }

  &__stat-loosters {
    display: flex;
    align-items: center;
    gap: $spacing-2;
  }

  &__stat-set-icon {
    width: 24px;
    height: 24px;
    object-fit: contain;
    // Scryfall set symbols are black SVGs: tint them gold.
    filter: invert(78%) sepia(38%) saturate(620%) hue-rotate(345deg) brightness(95%);
  }

  // Form section: chart + prognosis drawn straight onto the commander art.
  &__form {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 220px;
    gap: $spacing-8;
    padding: $spacing-6 0 $spacing-8;
  }

  &__form-chart {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  &__form-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: $spacing-4;
    margin-bottom: $spacing-3;
  }

  &__form-title {
    margin: 0;
    @include ui-label(0.72rem);
    color: $color-accent;
  }

  &__form-canvas {
    height: 340px;
    min-height: 0;

    > * {
      height: 100%;
    }

    :deep(.league-chart),
    :deep(.rating-chart),
    :deep(.match-chart) {
      background: transparent;
      padding: 0;
      backdrop-filter: none;
    }
  }

  &__prognosis {
    display: flex;
    flex-direction: column;
    gap: $spacing-1;
    padding-left: $spacing-6;
    background: linear-gradient(180deg, rgba($color-accent, 0.35), rgba($color-accent, 0) 85%) left / 1px 100% no-repeat;
  }

  &__prognosis-rank {
    margin-top: $spacing-3;
    font-family: $font-family-display;
    font-size: 3rem;
    font-weight: $font-weight-semibold;
    line-height: 1;
    color: $color-accent;
    text-shadow: 0 0 24px rgba($color-accent, 0.25);
    cursor: help;
    align-self: flex-start;
  }

  &__prognosis-caption {
    @include ui-label(0.62rem);
    color: $color-text-muted;
  }

  &__prognosis-list {
    margin: $spacing-4 0 0;

    div {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      padding: 6px 0;
      border-bottom: 1px solid rgba($color-accent, 0.1);
    }

    dt {
      font-size: $font-size-xs;
      color: $color-text-muted;
    }

    dd {
      margin: 0;
      font-family: $font-family-ui;
      font-size: $font-size-sm;
      color: $color-text;
      font-variant-numeric: tabular-nums;
    }
  }

  &__prognosis-empty {
    margin-top: $spacing-3;
    font-size: $font-size-sm;
    color: $color-text-muted;
  }
}

.player-segmented {
  display: inline-flex;
  border: 1px solid $border-color-strong;
  background: $color-bg;

  &__option {
    padding: 5px 12px;
    border: 0;
    border-left: 1px solid $border-color;
    background: transparent;
    color: $color-text-muted;
    @include ui-label(0.68rem);
    cursor: pointer;
    transition: color $transition-fast, background $transition-fast;

    &:first-child {
      border-left: 0;
    }

    &:hover {
      color: $color-text;
    }

    &--active {
      color: $color-text-inverse;
      background: $color-accent;

      &:hover {
        color: $color-text-inverse;
      }
    }
  }
}

// ── Panel tabs (nav bar flush under the hero) ─────────────────────────────────
// Full viewport width like the hero; the inner row re-applies the hero's
// max width so the tabs line up with the hero content.

.player-tabs {
  position: relative;
  width: 100vw;
  margin-left: calc(50% - 50vw);
  margin-bottom: $spacing-8;
  border-bottom: 1px solid rgba($color-accent, 0.22);
  background: #000;

  &__inner {
    display: flex;
    max-width: 1445px;
    margin: 0 auto;
    padding: 0 $spacing-8;
    overflow-x: auto;
    scrollbar-width: none;

    &::-webkit-scrollbar {
      display: none;
    }
  }

  &__tab {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: $spacing-2;
    padding: $spacing-3 $spacing-6;
    border: 0;
    border-right: 1px solid rgba($color-accent, 0.1);
    background: transparent;
    color: $color-text-muted;
    white-space: nowrap;
    cursor: pointer;
    transition: color $transition-fast, background $transition-fast;

    &:first-child {
      border-left: 1px solid rgba($color-accent, 0.1);
    }

    // Gilt underline, grows in on the active tab.
    &::after {
      content: '';
      position: absolute;
      left: 0;
      right: 0;
      // Inside the tab: the scrolling row would clip anything below its edge.
      bottom: 0;
      height: 2px;
      background: $color-accent;
      box-shadow: 0 0 12px rgba($color-accent, 0.6);
      transform: scaleX(0);
      transition: transform $transition-fast;
    }

    &:hover {
      color: $color-text;
      background: rgba($color-accent, 0.05);
    }

    &--active {
      color: $color-accent-light;
      background: linear-gradient(180deg, rgba($color-accent, 0), rgba($color-accent, 0.08));

      &::after {
        transform: scaleX(1);
      }
    }
  }

  &__icon {
    width: 18px;
    height: 18px;
    flex-shrink: 0;
  }

  &__label {
    @include ui-label(0.78rem);
    letter-spacing: 0.16em;
  }

  // Same pill as the open-trades count in the top menu.
  &__count {
    display: inline-grid;
    place-items: center;
    min-width: 18px;
    height: 18px;
    padding: 0 5px;
    border-radius: $border-radius-full;
    background: $color-accent;
    color: $color-text-inverse;
    font-family: $font-family-ui;
    font-size: 0.66rem;
    font-weight: $font-weight-bold;
    letter-spacing: 0;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    box-shadow: 0 0 0 2px rgba(0, 0, 0, 0.6);
  }
}

@media (max-width: 1100px) {
  .player-hero {
    &__main {
      grid-template-columns: auto minmax(0, 1fr);
    }

    &__rating {
      grid-column: 1 / -1;
      flex-direction: row;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
    }

    &__rating-popover {
      left: 0;
      right: auto;
    }

    &__stats {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }

    &__stat:nth-child(5) {
      border-left: 0;
    }

    // Seven stats: the last one fills up the row (4 or 2 columns).
    &__stat:last-child {
      grid-column: span 2;
    }

    &__form {
      grid-template-columns: 1fr;
      gap: $spacing-6;
    }

    &__prognosis {
      padding-left: 0;
      background: none;
    }
  }
}

@media (max-width: $breakpoint-md) {
  .player-hero {
    margin-top: calc(-1 * (#{$spacing-4} + #{$spacing-6}));

    &__inner {
      padding: $spacing-4 $spacing-4 0;
    }

    &__main {
      grid-template-columns: 1fr;
      justify-items: start;
      gap: $spacing-6;
    }

    &__portrait {
      width: 120px;
      height: 120px;
    }

    &__rating {
      width: 100%;
    }

    &__stats {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    &__stat {
      border-left: 0;
      border-top: 1px solid rgba($color-accent, 0.1);
    }
  }

  .player-hero__form-head {
    flex-direction: column;
    align-items: flex-start;
  }

  .player-hero__form-canvas {
    height: 280px;
  }

  .player__sort,
  .player__sort-options {
    flex-wrap: wrap;
  }

  .player-tabs {
    margin-bottom: $spacing-6;

    &__inner {
      padding: 0 $spacing-4;
    }

    &__tab {
      padding: $spacing-3 $spacing-4;
    }

    &__label {
      font-size: 0.7rem;
    }
  }
}

@media (max-width: $breakpoint-sm) {
  .player-hero {
    margin-top: calc(-1 * (#{$spacing-3} + #{$spacing-6}));

    &__inner {
      padding: $spacing-3 $spacing-3 0;
    }
  }
}

// ── Commander rows (styled after the hero) ────────────────────────────────────

// Green used for commanders whose MMR counts toward the player rating.
$cmd-counting-color: #72d6a2;

.cmd-list {
  display: flex;
  flex-direction: column;
  gap: $spacing-4;
}

.cmd-row {
  --tier-color: #{$color-accent};
  --tier-glow: #{rgba($color-accent, 0.5)};

  position: relative;
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr) minmax(0, 1.05fr);
  min-height: 290px;
  background: #050404;
  overflow: hidden;
  isolation: isolate;

  // Tier colour drives the banner, emblem aura and art glow.
  @each $tier, $color in (
    'god': $tier-god-color,
    'legend': $tier-legend-color,
    'diamond': $tier-diamond-color,
    'platinum': $tier-platinum-color,
    'gold': $tier-gold-color,
    'silver': $tier-silver-color,
    'bronze': $tier-bronze-color,
    'trash': #d85b72,
  ) {
    &--tier-#{$tier} {
      --tier-color: #{$color};
      --tier-glow: #{rgba($color, 0.55)};
    }
  }

  // Counts toward the player rating: a faint green frame with a bright
  // shimmer travelling around it. Drawn as an overlay ring (masked to the
  // edge) because the row's overflow: hidden would clip a real outer border.
  &--counting::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 5;
    padding: 2px;
    pointer-events: none;
    background:
      conic-gradient(
        from var(--cmd-shimmer-angle),
        transparent 0turn,
        transparent 0.6turn,
        rgba($cmd-counting-color, 0.9) 0.72turn,
        #eafff3 0.76turn,
        rgba($cmd-counting-color, 0.9) 0.8turn,
        transparent 0.92turn
      ),
      rgba($cmd-counting-color, 0.35);
    -webkit-mask:
      linear-gradient(#000 0 0) content-box,
      linear-gradient(#000 0 0);
    -webkit-mask-composite: xor;
    mask:
      linear-gradient(#000 0 0) content-box exclude,
      linear-gradient(#000 0 0);
    animation: cmd-counting-shimmer 4s linear infinite;
  }

  // ── Backdrop: the commander art drawn faintly behind body + chart ─────────

  &__backdrop {
    position: absolute;
    inset: 0;
    z-index: -1;
    background:
      radial-gradient(60% 90% at 85% 10%, rgba($color-primary-dark, 0.3), transparent 70%),
      #050404;

    &::after {
      content: '';
      position: absolute;
      inset: 0;
      background:
        linear-gradient(90deg, rgba(5, 4, 4, 0.97) 0%, rgba(5, 4, 4, 0.84) 45%, rgba(5, 4, 4, 0.62) 75%, rgba(5, 4, 4, 0.85) 100%),
        linear-gradient(180deg, rgba(5, 4, 4, 0.15) 0%, rgba(5, 4, 4, 0.45) 60%, rgba(5, 4, 4, 0.85) 100%);
    }
  }

  &__backdrop-art {
    position: absolute;
    top: 0;
    right: 0;
    width: 62%;
    height: 100%;
    object-fit: cover;
    object-position: center 25%;
    filter: saturate(0.75) contrast(1.1) brightness(0.75);
    opacity: 0.55;
    mask-image: linear-gradient(90deg, transparent 0%, #000 50%);
  }

  // ── Commander art (left column) ──────────────────────────────────────────

  &__art {
    position: relative;
    // Lets the tier name scale with the art column's width.
    container-type: inline-size;
    overflow: hidden;
    background: #0b0908;
    border-right: 1px solid rgba($color-accent, 0.18);
    cursor: zoom-in;

    // Tier-coloured glow rising from the bottom edge.
    &::before {
      content: '';
      position: absolute;
      inset: 0;
      z-index: 1;
      pointer-events: none;
      background: radial-gradient(120% 55% at 30% 105%, var(--tier-glow), transparent 70%);
      opacity: 0.55;
    }

    // Darken the lower part so the tier banner reads clearly.
    &::after {
      content: '';
      position: absolute;
      inset: 0;
      z-index: 1;
      pointer-events: none;
      background:
        linear-gradient(180deg, rgba(5, 4, 4, 0) 40%, rgba(5, 4, 4, 0.6) 68%, rgba(5, 4, 4, 0.96) 100%),
        linear-gradient(90deg, transparent 82%, rgba(5, 4, 4, 0.5));
    }
  }

  &__art-img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center 20%;
    filter: saturate(0.95) contrast(1.05);
    transition: transform 0.6s ease;
  }

  &:hover &__art-img {
    transform: scale(1.04);
  }

  &__art-placeholder {
    position: absolute;
    inset: 0;
    background: linear-gradient(160deg, #1a1714, #080707);
  }

  // ── Tier banner along the bottom of the art ──────────────────────────────

  // Bottom of the art: optional "Tribute" label stacked above the tier banner.
  &__art-foot {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 2;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
  }

  &__counting-label {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    margin: 0 0 $spacing-2 $spacing-4;
    padding: 4px 10px 4px 9px;
    border: 1px solid rgba($cmd-counting-color, 0.55);
    background: rgba(5, 4, 4, 0.78);
    color: $cmd-counting-color;
    @include ui-label(0.62rem);
    letter-spacing: 0.3em;
    text-shadow: 0 0 10px rgba($cmd-counting-color, 0.45);
    box-shadow: 0 0 14px -4px rgba($cmd-counting-color, 0.6);
    cursor: help;
  }

  &__counting-gem {
    width: 6px;
    height: 6px;
    background: $cmd-counting-color;
    transform: rotate(45deg);
    box-shadow: 0 0 6px rgba($cmd-counting-color, 0.9);
  }

  &__tier-banner {
    position: relative;
    align-self: stretch;
    display: flex;
    align-items: center;
    gap: $spacing-3;
    padding: $spacing-3 $spacing-4 $spacing-4;
    overflow: hidden;

    &::before {
      content: '';
      position: absolute;
      top: 0;
      left: $spacing-4;
      right: $spacing-4;
      height: 1px;
      background: linear-gradient(90deg, transparent, var(--tier-color) 25%, var(--tier-color) 75%, transparent);
      opacity: 0.75;
    }
  }

  &__tier-emblem {
    position: relative;
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: 66px;
    height: 66px;

    &::before {
      content: '';
      position: absolute;
      inset: -8px;
      border-radius: 50%;
      background: radial-gradient(circle, var(--tier-glow) 0%, transparent 68%);
      animation: cmd-tier-aura 3.2s ease-in-out infinite;
    }

    > img {
      position: relative;
      filter:
        drop-shadow(0 0 10px var(--tier-glow))
        drop-shadow(0 4px 8px rgba(0, 0, 0, 0.85));
    }
  }

  &__tier-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1;
  }

  &__tier-eyebrow {
    @include ui-label(0.58rem);
    letter-spacing: 0.34em;
    color: rgba($color-text, 0.7);
  }

  &__tier-name {
    font-family: $font-family-display;
    // Sized so the longest names (PLATINUM, DIAMOND) fit beside the emblem.
    font-size: min(1.6rem, 8.5cqi);
    font-weight: $font-weight-bold;
    line-height: 1;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    white-space: nowrap;
    color: var(--tier-color);
    background: linear-gradient(180deg, #fff 0%, var(--tier-color) 55%, color-mix(in srgb, var(--tier-color) 55%, #000) 100%);
    -webkit-background-clip: text;
    background-clip: text;
    -webkit-text-fill-color: transparent;
    filter:
      drop-shadow(0 0 12px var(--tier-glow))
      drop-shadow(0 2px 2px rgba(0, 0, 0, 0.9));
  }

  // ── Body (middle column) ─────────────────────────────────────────────────

  &__body {
    position: relative;
    container: cmd-body / inline-size;
    display: flex;
    flex-direction: column;
    gap: $spacing-3;
    min-width: 0;
    padding: $spacing-6 $spacing-6 0;
  }

  &__head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: $spacing-3;
  }

  &__name {
    font-family: $font-family-display;
    font-size: clamp(1.35rem, 2vw, 1.9rem);
    font-weight: $font-weight-semibold;
    line-height: 1.05;
    letter-spacing: 0.03em;
    color: #f6eddc;
    text-decoration: none;
    text-shadow: 0 3px 18px rgba(0, 0, 0, 0.9);
    overflow-wrap: anywhere;

    &:hover {
      color: $color-accent-light;
    }
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 4px;
    flex-shrink: 0;
  }

  &__ratings {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: $spacing-2 $spacing-6;
  }

  &__rating {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-family: $font-family-display;
    font-size: 1.35rem;
    font-weight: $font-weight-semibold;
    line-height: 1;
    color: $color-accent;
    font-variant-numeric: tabular-nums;
    text-shadow: 0 0 18px rgba($color-accent, 0.2);

    &--counting {
      color: $cmd-counting-color;
      text-shadow: 0 0 18px rgba($cmd-counting-color, 0.3);
      cursor: help;

      img {
        filter: drop-shadow(0 0 6px rgba($cmd-counting-color, 0.8));
      }
    }
  }

  &__deck-trigger {
    appearance: none;
    padding: 3px 8px;
    white-space: nowrap;
    border: 1px solid transparent;
    background: transparent;
    color: rgba($color-text-muted, 0.6);
    @include ui-label(0.6rem);
    cursor: pointer;
    transition: color $transition-fast, border-color $transition-fast, background $transition-fast;

    &:hover {
      color: $color-text;
      border-color: rgba($color-accent, 0.35);
      background: rgba(5, 4, 4, 0.6);
    }

    &--linked,
    &--view {
      color: rgba($color-accent, 0.8);

      &:hover {
        color: $color-accent-light;
      }
    }

    &--open {
      color: $color-accent-light;
      border-color: rgba($color-accent, 0.45);
      background: rgba($color-accent, 0.08);
    }
  }

  &__deck-popover {
    display: flex;
    flex-direction: column;
    gap: $spacing-2;
    padding: $spacing-3;
    border: 1px solid rgba($color-accent, 0.18);
    background: rgba(5, 4, 4, 0.75);
  }

  &__deck-popover-row,
  &__deck-popover-actions {
    display: flex;
    align-items: center;
    gap: $spacing-2;
    flex-wrap: wrap;
  }

  &__deck-input {
    flex: 1 1 260px;
    min-width: 200px;
    padding: $spacing-2 $spacing-3;
    border: 1px solid $border-color;
    background: rgba(0, 0, 0, 0.35);
    color: $color-text;
    font: inherit;

    &::placeholder {
      color: rgba($color-text-muted, 0.9);
    }

    &:focus {
      outline: none;
      border-color: rgba($color-accent, 0.6);
    }
  }

  &__deck-btn {
    appearance: none;
    border: 1px solid $border-color;
    background: rgba(0, 0, 0, 0.3);
    color: $color-text;
    font: inherit;
    font-size: $font-size-xs;
    padding: $spacing-2 $spacing-3;
    cursor: pointer;
    text-decoration: none;
    transition: border-color $transition-fast, color $transition-fast;

    &:hover:not(:disabled) {
      border-color: rgba($color-accent, 0.5);
      color: $color-accent-light;
    }

    &:disabled {
      opacity: 0.7;
      cursor: wait;
    }

    &--primary {
      background: rgba($color-accent, 0.12);
      border-color: rgba($color-accent, 0.45);
      color: $color-accent-light;
    }
  }

  &__deck-error {
    color: #f1a0a0;
    font-size: 11px;
  }

  // Hidden for now (showCommanderTitles), kept styled for when titles return.
  &__title-row {
    display: flex;
    align-items: center;
    gap: $spacing-2;
    flex-wrap: wrap;
  }

  &__title-badge {
    appearance: none;
    padding: 4px 11px;
    border: 0;
    background: linear-gradient(180deg, rgba(30, 22, 18, 0.98), rgba(14, 10, 8, 0.98));
    color: #d8b06a;
    @include ui-label(10px);
    cursor: help;
  }

  &__title-select-wrap {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }

  &__title-select-label {
    @include ui-label(10px);
    color: rgba($color-text-muted, 0.82);
  }

  &__title-select {
    min-width: 170px;
    padding: 6px 10px;
    border: 1px solid rgba($color-accent, 0.22);
    background: rgba(5, 4, 4, 0.9);
    color: $color-text;
    font: inherit;
    font-size: 11px;

    &:disabled {
      opacity: 0.7;
      cursor: wait;
    }
  }

  // ── Game changer / combo slots (display only) ────────────────────────────

  &__slots {
    display: flex;
    flex-direction: column;
    gap: $spacing-2;
  }

  // Section label on the left, deck / retire actions on the right.
  // Never wraps: the buttons stay pinned right and the label truncates if space runs out.
  &__slots-head {
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    gap: $spacing-3;
    min-width: 0;

    .cmd-row__section-label {
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .cmd-row__actions {
      flex: 0 0 auto;
      flex-wrap: nowrap;
      margin-left: auto;
    }
  }

  &__section-label {
    @include ui-label(0.62rem);
    color: $color-text-muted;
  }

  &__slot-list {
    display: flex;
    flex-wrap: wrap;
    gap: $spacing-3;
  }

  &__slot {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 62px;
    height: 86px;
    border: 1px dashed rgba($color-accent, 0.25);
    background: rgba(5, 4, 4, 0.5);

    &--filled {
      border: 0;
      background: none;
      justify-content: flex-start;
    }

    &--combo {
      width: 94px;
    }
  }

  &__slot-card {
    position: relative;
    display: block;
    flex-shrink: 0;
    width: 62px;
    height: 86px;
    border-radius: 4px;
    overflow: hidden;
    box-shadow:
      0 8px 18px rgba(0, 0, 0, 0.6),
      0 0 0 1px rgba($color-accent, 0.25);
    transition: transform $transition-fast;

    & + & {
      margin-left: -30px;
    }

    &:hover {
      z-index: 2;
      transform: translateY(-3px);
    }
  }

  &__slot-card-image {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  // Stands in until the card's image is known.
  &__slot-card-name {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    padding: 4px;
    background: rgb(5, 4, 4);
    color: $color-text-muted;
    font-size: 0.56rem;
    line-height: 1.2;
    text-align: center;
    overflow-wrap: anywhere;
  }

  &__slot-empty {
    @include ui-label(0.56rem);
    color: rgba($color-text-muted, 0.6);
  }

  &__timeframe-badge {
    display: flex;
    align-items: center;
    gap: $spacing-2;
    width: fit-content;
    padding: 4px 10px;
    border: 1px solid rgba($color-accent, 0.3);
    background: rgba($color-accent, 0.08);
    font-size: 11px;
    color: $color-text;
  }

  &__timeframe-clear {
    padding: 1px 8px;
    border: 1px solid rgba($color-accent, 0.25);
    background: transparent;
    color: $color-text-muted;
    font-size: 10px;
    cursor: pointer;

    &:hover {
      border-color: rgba($color-accent, 0.6);
      color: $color-text;
    }
  }

  // ── Stat strip (like the hero's), pinned to the bottom of the body ───────

  &__stats {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    margin: auto (-$spacing-6) 0;
    border-top: 1px solid rgba($color-accent, 0.22);
    background: rgba(5, 4, 4, 0.55);
  }

  // Always one row of six: sizes scale with the body width (cqi of the
  // cmd-body container) and cap at the regular size on wide rows.
  &__stat {
    min-width: 0;
    padding: $spacing-2 min(#{$spacing-2}, 1.4cqi);
    border-left: 1px solid rgba($color-accent, 0.14);

    &:first-child {
      border-left: 0;
    }

    dt,
    dd {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    dt {
      @include ui-label(min(0.6rem, 2.2cqi));
      color: $color-text-muted;
    }

    dd {
      margin: 0;
      font-family: $font-family-display;
      font-size: min(1.1rem, 3.4cqi);
      font-weight: $font-weight-medium;
      color: $color-text;
      font-variant-numeric: tabular-nums;
    }

    &--sorted {
      box-shadow: inset 0 2px 0 $color-accent;

      dt {
        color: $color-accent;
      }
    }

    &--gold dd { color: $color-accent; }
    &--danger dd { color: $color-danger; }
    &--positive dd { color: #72d6a2; }
    &--negative dd { color: #f18a8a; }

    &--hoverable {
      cursor: help;

      dd {
        text-decoration: underline dotted rgba($color-accent, 0.6);
        text-underline-offset: 4px;
      }
    }
  }

  // ── Chart (right column, full height, drawn onto the backdrop art) ───────

  &__chart {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: $spacing-6 $spacing-6 $spacing-4;
    background: linear-gradient(180deg, rgba($color-accent, 0.35), rgba($color-accent, 0) 85%) left / 1px 100% no-repeat;
  }

  &__chart-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: $spacing-3;
    margin-bottom: $spacing-2;
  }

  &__chart-title {
    margin: 0;
    @include ui-label(0.72rem);
    color: $color-accent;
  }

  &__chart-canvas {
    position: relative;
    flex: 1;
    min-height: 180px;

    // Absolutely positioned so the canvas never feeds back into the row height.
    > * {
      position: absolute;
      inset: 0;
    }

    :deep(.placement-chart) {
      padding: 0;
      border-radius: 0;
      background: transparent;
    }

    :deep(.placement-chart__frame) {
      flex: 1;
      min-height: 0;
    }
  }
}

// Top tiers get a slow light sweep across the banner.
.cmd-row--tier-god,
.cmd-row--tier-legend,
.cmd-row--tier-diamond {
  .cmd-row__tier-banner::after {
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: linear-gradient(105deg, transparent 38%, rgba(255, 255, 255, 0.16) 50%, transparent 62%);
    background-size: 260% 100%;
    animation: cmd-tier-shine 5s ease-in-out infinite;
  }
}

// Registered so the conic-gradient angle can be animated (browsers without
// @property just show the ring with a static highlight).
@property --cmd-shimmer-angle {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}

@keyframes cmd-counting-shimmer {
  to { --cmd-shimmer-angle: 360deg; }
}

@keyframes cmd-tier-aura {
  0%, 100% { opacity: 0.55; transform: scale(0.94); }
  50% { opacity: 1; transform: scale(1.06); }
}

@keyframes cmd-tier-shine {
  0% { background-position: 130% 0; }
  60%, 100% { background-position: -30% 0; }
}

@media (prefers-reduced-motion: reduce) {
  .cmd-row__tier-emblem::before,
  .cmd-row__tier-banner::after,
  .cmd-row--counting::after {
    animation: none;
  }
}

// ── Retired ───────────────────────────────────────────────────────────────────

.cmd-row--retired {
  // Muted, desaturated art: the commander is resting, not gone.
  .cmd-row__art-img,
  .cmd-row__backdrop-art {
    filter: grayscale(1) sepia(0.15) brightness(0.55);
  }

  .cmd-row__art::before {
    background: radial-gradient(80% 70% at 50% 45%, transparent 40%, rgba(5, 4, 4, 0.65) 100%);
    opacity: 1;
  }

  .cmd-row__tier-banner {
    filter: grayscale(0.8) brightness(0.85);
  }
}

// Gilt plaque across the art: hairline rules, spaced display caps, diamond ornaments.
.cmd-row__retired-tag {
  position: absolute;
  z-index: 3;
  top: 40%;
  left: 0;
  right: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.9em;
  padding: 0.85em $spacing-4;
  background: linear-gradient(90deg, rgba(5, 4, 4, 0) 0%, rgba(5, 4, 4, 0.82) 22%, rgba(5, 4, 4, 0.82) 78%, rgba(5, 4, 4, 0) 100%);
  color: $color-accent-light;
  font-family: $font-family-display;
  font-size: min(1.15rem, 6.5cqi);
  font-weight: $font-weight-semibold;
  letter-spacing: 0.42em;
  text-transform: uppercase;
  line-height: 1;
  white-space: nowrap;
  text-shadow: 0 0 18px rgba($color-accent, 0.35), 0 2px 4px rgba(0, 0, 0, 0.9);
  pointer-events: none;
  transform: translateY(-50%);

  // Gilt hairlines above and below, fading at the ends.
  &::before,
  &::after {
    content: '';
    position: absolute;
    left: 12%;
    right: 12%;
    height: 1px;
    background: linear-gradient(90deg, transparent, rgba($color-accent, 0.75) 25%, rgba($color-accent, 0.75) 75%, transparent);
  }

  &::before { top: 0; }
  &::after { bottom: 0; }
}

// Letter-spacing leaves a gap after the last letter; pull it back so the word sits centred.
.cmd-row__retired-word {
  margin-right: -0.42em;
}

// Small diamond ornaments either side of the word, like the hero's rank seal.
.cmd-row__retired-gem {
  display: block;
  flex-shrink: 0;
  width: 0.42em;
  height: 0.42em;
  background: $color-accent;
  transform: rotate(45deg);
  box-shadow: 0 0 8px rgba($color-accent, 0.6);
}

// ── Responsive ────────────────────────────────────────────────────────────────

// Narrower screens: art + body on top, chart drops to a full-width row below.
@media (max-width: $breakpoint-xl) {
  .cmd-row {
    grid-template-columns: 260px minmax(0, 1fr);

    &__chart {
      grid-column: 1 / -1;
      min-height: 240px;
      border-top: 1px solid rgba($color-accent, 0.18);
      background: none;
    }
  }
}

@media (max-width: $breakpoint-md) {
  .cmd-row {
    grid-template-columns: 1fr;
    min-height: 0;

    &__art {
      height: 220px;
      border-right: 0;
      border-bottom: 1px solid rgba($color-accent, 0.18);
    }

    &__body {
      padding: $spacing-4 $spacing-4 0;
    }

    &__stats {
      margin: $spacing-2 (-$spacing-4) 0;
    }

    &__chart {
      padding: $spacing-4;
    }
  }
}
</style>

<style lang="scss">
.floating-panel {
  position: absolute;
  z-index: 9999;
  pointer-events: none;
}

.card-preview__img {
  width: 260px;
  border-radius: 14px;
  display: block;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.45);
}

.prognosis-tooltip {
  width: min(320px, calc(100vw - 2rem));
  padding: 12px 14px;
  border-radius: $border-radius-md;
  border: 1px solid rgba(123, 211, 255, 0.2);
  background:
    linear-gradient(180deg, rgba(12, 10, 9, 0.96), rgba(8, 7, 6, 0.98));
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.4);
  color: $color-text;

  &__title {
    margin-bottom: 8px;
    font-size: 11px;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: rgba($color-primary-light, 0.85);
  }

  &__line {
    margin: 0;
    font-size: 12px;
    line-height: 1.45;
    color: rgba($color-text, 0.92);

    & + & {
      margin-top: 6px;
    }

    &--muted {
      color: $color-text-muted;
    }
  }
}

.dependency-tooltip {
  width: min(340px, calc(100vw - 2rem));
  padding: 12px 14px;
  border-radius: $border-radius-md;
  border: 1px solid rgba(123, 211, 255, 0.2);
  background:
    linear-gradient(180deg, rgba(12, 10, 9, 0.96), rgba(8, 7, 6, 0.98));
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.4);
  color: $color-text;

  &__title {
    margin-bottom: 8px;
    font-size: 11px;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: rgba($color-primary-light, 0.85);
  }

  &__line {
    margin: 0;
    font-size: 12px;
    line-height: 1.45;
    color: rgba($color-text, 0.92);

    & + & {
      margin-top: 6px;
    }

    &--muted {
      color: $color-text-muted;
    }
  }
}

.deck-drawer {
  position: fixed;
  inset: 0;
  z-index: 9500;
  display: flex;
  justify-content: flex-end;
}

.deck-drawer__scrim {
  position: absolute;
  inset: 0;
  background: rgba(4, 3, 10, 0.72);
  backdrop-filter: blur(6px);
}

.deck-drawer__panel {
  position: relative;
  z-index: 1;
  width: min(780px, 100vw);
  height: 100vh;
  overflow-y: auto;
  padding: 28px 28px 40px;
  background:
    linear-gradient(180deg, rgba(18, 11, 30, 0.99), rgba(11, 7, 20, 0.99));
  border-left: 1px solid rgba($color-primary, 0.22);
  box-shadow:
    -24px 0 64px rgba(0, 0, 0, 0.55),
    inset 1px 0 0 rgba($color-primary-light, 0.04);
}

.deck-drawer__header {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: flex-start;
  margin-bottom: 24px;
  padding-bottom: 20px;
  border-bottom: 1px solid rgba($color-primary, 0.15);
}

.deck-drawer__eyebrow {
  font-size: 10px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: rgba($color-primary-light, 0.7);
  margin-bottom: 4px;
}

.deck-drawer__title {
  margin: 0;
  font-size: clamp(1.3rem, 2.8vw, 1.8rem);
  color: $color-text;
}

.deck-drawer__meta {
  margin: 5px 0 0;
  color: $color-text-muted;
  font-size: 12px;
}

.deck-drawer__meta--loading {
  color: rgba($color-primary-light, 0.82);
}

.deck-drawer__header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: flex-end;
  flex-shrink: 0;
}

.deck-drawer__link,
.deck-drawer__close {
  appearance: none;
  border: 1px solid $border-color;
  border-radius: $border-radius-md;
  background: rgba(0, 0, 0, 0.24);
  color: $color-text-muted;
  font: inherit;
  font-size: 11px;
  padding: 8px 13px;
  text-decoration: none;
  cursor: pointer;
  transition: border-color $transition-fast, color $transition-fast, background $transition-fast;
  white-space: nowrap;
}

.deck-drawer__link:hover,
.deck-drawer__close:hover {
  border-color: rgba($color-primary, 0.55);
  color: $color-primary-light;
  background: rgba($color-primary, 0.1);
}

.deck-drawer__state {
  padding: 32px 20px;
  border-radius: $border-radius-lg;
  background: rgba(0, 0, 0, 0.18);
  color: $color-text-muted;
  font-size: 13px;
  text-align: center;
}

.deck-drawer__state--error {
  color: #f4afaf;
  border-color: rgba(190, 80, 80, 0.32);
  background: rgba(120, 20, 20, 0.12);
}

.deck-drawer__content {
  display: flex;
  flex-direction: column;
  gap: 28px;
}

.deck-drawer__group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.deck-drawer__group-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid rgba($color-primary, 0.14);
}

.deck-drawer__group-title {
  margin: 0;
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: rgba($color-primary-light, 0.6);
  padding-left: 8px;
  border-left: 2px solid rgba($color-primary, 0.45);
}

.deck-drawer__group-count {
  margin-left: auto;
  color: $color-primary-light;
  font-size: 11px;
  font-weight: $font-weight-semibold;
  background: rgba($color-primary, 0.12);
  border-radius: $border-radius-full;
  padding: 1px 8px;
}

.deck-drawer__cards {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.deck-drawer__card {
  display: grid;
  grid-template-columns: 68px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
  padding: 9px;
  border-radius: $border-radius-md;
  background: rgba(0, 0, 0, 0.2);
  transition: border-color $transition-fast, background $transition-fast, box-shadow $transition-fast;

  &:hover {
    border-color: rgba($color-primary, 0.28);
    background: rgba($color-primary, 0.05);
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.28);
  }
}

.deck-drawer__card-image {
  width: 68px;
  height: 95px;
  object-fit: cover;
  border-radius: $border-radius-md;
  background: rgba(255, 255, 255, 0.04);
  cursor: zoom-in;
  transition: filter $transition-fast, transform $transition-fast;
  display: block;

  .deck-drawer__card:hover & {
    filter: brightness(1.08);
  }
}

.deck-drawer__card-image--placeholder {
  border: 1px dashed rgba(255, 255, 255, 0.08);
  cursor: default;
  display: flex;
  align-items: center;
  justify-content: center;
}

.deck-drawer__card-spinner {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 2px solid rgba($color-primary-light, 0.22);
  border-top-color: rgba($color-primary-light, 0.95);
  animation: deck-drawer-spin 0.9s linear infinite;
}

.deck-drawer__card-body {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding-top: 2px;
}

.deck-drawer__card-name-row {
  display: flex;
  align-items: baseline;
  gap: 7px;
  flex-wrap: wrap;
}

.deck-drawer__card-qty {
  color: $color-primary-light;
  font-size: 11px;
  font-weight: $font-weight-bold;
  font-variant-numeric: tabular-nums;
  background: rgba($color-primary, 0.14);
  border-radius: 4px;
  padding: 1px 5px;
  line-height: 1.4;
  flex-shrink: 0;
}

.deck-drawer__card-name {
  color: $color-text;
  text-decoration: none;
  font-size: 13px;
  font-weight: $font-weight-semibold;
  line-height: 1.3;
}

.deck-drawer__card-name:hover {
  color: $color-primary-light;
  text-decoration: underline dotted;
}

.deck-drawer__card-meta {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 11px;
  color: $color-text-muted;
  align-items: center;
}

.deck-drawer__card-tags {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
  margin-top: 1px;
}

.deck-drawer__card-tag {
  font-size: 10px;
  color: rgba($color-text-muted, 0.85);
  background: rgba($color-primary, 0.07);
  border-radius: 4px;
  padding: 1px 6px;
  white-space: nowrap;
}

.player__estimated-mmr { color: $color-alert; }

@keyframes deck-drawer-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: $breakpoint-sm) {
  .deck-drawer__panel {
    padding: 18px 14px 28px;
  }

  .deck-drawer__header {
    flex-direction: column;
  }

  .deck-drawer__header-actions {
    justify-content: flex-start;
  }

  .deck-drawer__card {
    grid-template-columns: 54px minmax(0, 1fr);
  }

  .deck-drawer__card-image {
    width: 54px;
    height: 76px;
  }
}

</style>
