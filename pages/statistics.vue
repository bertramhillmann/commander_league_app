<template>
  <div class="page page--dashboard">
    <div class="dashboard__heading">
      <h1 class="dashboard__title">{{ activeTableLabel }}</h1>
      <div class="dashboard__simulation-actions">
        <!-- Hidden for now: "Check new games" and simulation mode controls.
        <button type="button" class="dashboard__simulation-button" :disabled="checkingNewGames" @click="checkForNewGames">
          {{ checkingNewGames ? 'Checking…' : 'Check new games' }}
        </button>
        <button v-if="isAdmin" type="button" class="dashboard__simulation-button" @click="simulationMode = !simulationMode">
          {{ simulationMode ? 'Exit simulation' : 'Simulation mode' }}
        </button>
        <button v-if="isAdmin && simulationMode" type="button" class="dashboard__simulation-button" @click="resetSimulation">Reset</button>
        <span v-if="newGameCheckMessage" class="dashboard__new-game-status">{{ newGameCheckMessage }}</span>
        -->
        <button
          v-if="isAdmin && activeTable === 'looster'"
          type="button"
          class="dashboard__simulation-button"
          @click="openPrizePoolModal"
        >
          Add prize-pool item
        </button>
        <div class="dashboard__view-toggle" role="group" aria-label="Switch table">
          <div class="dashboard__view-toggle-options">
            <button
              v-for="option in tableOptions"
              :key="option.key"
              type="button"
              class="dashboard__view-toggle-option"
              :class="{ 'dashboard__view-toggle-option--active': activeTable === option.key }"
              :aria-pressed="activeTable === option.key"
              @click="activeTable = option.key"
            >
              {{ option.label }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <div v-if="pageLoading" class="dash-loader" aria-live="polite" aria-busy="true">
      <div class="dash-loader__inner">
        <div class="dash-loader__dots"><span /><span /><span /></div>
        <p class="dash-loader__label">{{ progressLabel }}</p>
        <div class="dash-loader__track">
          <div class="dash-loader__fill" :style="{ width: `${progressPercent}%` }" />
        </div>
      </div>
    </div>

    <template v-else>
    <UITableScroll v-if="activeTable === 'standings'" label="Standings">
    <table class="standings">
      <thead>
        <tr>
          <th class="standings__th standings__th--rank">#</th>
          <th class="standings__th standings__th--name">Player</th>
          <th class="standings__th standings__th--num" :title="totalScoreColumnTitle">
            <button
              type="button"
              class="standings__sort-button standings__sort-button--num"
              :title="totalScoreColumnTitle"
              @click="toggleSort('totalScore')"
            >
              <span>{{ totalScoreColumnLabel }}</span>
              <span class="standings__sort-indicator">{{ sortIndicator('totalScore') }}</span>
            </button>
          </th>
          <th class="standings__th standings__th--num">
            <button
              type="button"
              class="standings__sort-button standings__sort-button--num"
              title="Participation: share of all games played"
              @click="toggleSort('participationRate')"
            >
              <span class="th-long">Participation</span><span class="th-short">Played</span>
              <span class="standings__sort-indicator">{{ sortIndicator('participationRate') }}</span>
            </button>
          </th>
          <th class="standings__th standings__th--num">
            <button
              type="button"
              class="standings__sort-button standings__sort-button--num"
              @click="toggleSort('winRate')"
            >
              <span>Win %</span>
              <span class="standings__sort-indicator">{{ sortIndicator('winRate') }}</span>
            </button>
          </th>
          <th v-show="showAveragePerGameColumn" class="standings__th standings__th--num">
            <button
              type="button"
              class="standings__sort-button standings__sort-button--num"
              @click="toggleSort('avgPerGame')"
            >
              <span>Avg / Game</span>
              <span class="standings__sort-indicator">{{ sortIndicator('avgPerGame') }}</span>
            </button>
          </th>
          <th class="standings__th standings__th--num">
            <button
              type="button"
              class="standings__sort-button standings__sort-button--num"
              title="Average commander MMR"
              @click="toggleSort('averageCommanderMmr')"
            >
              <span class="th-long">Avg Cmdr MMR</span><span class="th-short">MMR</span>
              <span class="standings__sort-indicator">{{ sortIndicator('averageCommanderMmr') }}</span>
            </button>
          </th>
          <th
            v-for="season in displayedLeagueSeasons"
            :key="season.index"
            class="standings__th standings__th--num"
            :title="`${season.label}: ${formatSeasonDate(season.startDate)} – ${formatSeasonDate(season.endDate)}`"
          >
            <button
              type="button"
              class="standings__sort-button standings__sort-button--num"
              @click="toggleSort(seasonSortKey(season.index))"
            >
              <span class="th-long">{{ season.label }}</span>
              <span class="th-short">{{ season.label.replace(/^Season\s+/i, 'S') }}</span>
              <span class="standings__sort-indicator">{{ sortIndicator(seasonSortKey(season.index)) }}</span>
            </button>
          </th>
          <!-- <th class="standings__th standings__th--commander">Most Played Commander</th> -->
          <th class="standings__th standings__th--commander">Top Commander</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="row in table"
          :key="row.name"
          class="standings__row"
          :class="{
            'standings__row--self': row.name === loggedInPlayerName,
            'standings__row--top1': row.rank === 1,
            'standings__row--top2': row.rank === 2,
            'standings__row--top3': row.rank === 3
          }"
        >
          <td class="standings__td standings__td--rank">
            <span class="standings__rank" :class="`standings__rank--${row.rank}`">
              {{ row.rank }}
            </span>
          </td>
          <td class="standings__td standings__td--name">
            <span class="standings__player">
              <PlayersPlayerPortrait :name="row.name" :size="34" :tone="rankTone(row.rank)" />
              <NuxtLink
                class="standings__player-link"
                :to="`/players/${encodeURIComponent(row.name)}`"
                @mouseenter="onPlayerEnter(row, $event)"
                @mousemove="onMouseMove($event)"
                @mouseleave="onPlayerLeave"
                @contextmenu.prevent="onPlayerContextMenu(row, $event)"
              >{{ displayName(row.name) }}</NuxtLink>
            </span>
          </td>
          <td
            class="standings__td standings__td--num standings__td--total"
            @mouseenter="onRatingEnter(row, $event)"
            @mousemove="onMouseMove($event)"
            @mouseleave="onRatingLeave"
          >
            <button
              type="button"
              class="standings__rating-button"
              @click="openRatingSidebar(row.name)"
            >
              <IconsPlayerRatingIcon :size="20" style="margin-right: 3px" />
              {{ Math.round(row.totalScore) }}
            </button>
          </td>
          <td
            class="standings__td standings__td--num standings__td--hoverable"
            @mouseenter="onParticipationEnter(row, $event)"
            @mousemove="onMouseMove($event)"
            @mouseleave="onParticipationLeave"
          >{{ row.participationRate }}%</td>
          <td class="standings__td standings__td--num">
            <input
              v-if="simulationMode"
              class="standings__simulation-input"
              type="number"
              min="0"
              max="100"
              :value="simulatedWinRate(row)"
              @input="setSimulatedWinRate(row.name, Number(($event.target as HTMLInputElement).value))"
            />
            <template v-else>{{ row.winRate }}%</template>
          </td>
          <td v-show="showAveragePerGameColumn" class="standings__td standings__td--num">{{ formatAveragePoints(row.avgPerGame) }}</td>
          <td
            class="standings__td standings__td--num standings__td--avg-mmr"
            :class="{ 'standings__td--insufficient': row.averageCommanderMmrEstimated }"
            :title="`Avg Commander MMR: ${Math.round(row.averageCommanderMmr)}${row.averageCommanderMmrEstimated ? ' (projected with fallback slots)' : ''}`"
            @mouseenter="onAverageCommanderMmrEnter(row, $event)"
            @mousemove="onMouseMove($event)"
            @mouseleave="onAverageCommanderMmrLeave"
          >
            <input
              v-if="simulationMode"
              class="standings__simulation-input"
              type="number"
              :value="simulatedAverageCommanderMmr(row)"
              @input="setSimulatedAverageCommanderMmr(row.name, Number(($event.target as HTMLInputElement).value))"
            />
            <span v-else class="standings__avg-mmr" :class="{ 'standings__avg-mmr--estimated': row.averageCommanderMmrEstimated }">
              <span v-if="row.averageCommanderMmrEstimated" class="standings__avg-mmr-warning" aria-label="Projected value" title="Projected with fallback commander slots">⚠</span>
              <IconsMmrIcon v-else :size="11" />{{ Math.round(row.averageCommanderMmr) }}
            </span>
          </td>
          <td
            v-for="season in displayedLeagueSeasons"
            :key="season.index"
            class="standings__td standings__td--num"
            :class="{
              'standings__td--prejoin': isPreJoinSeason(row, season),
              'standings__td--insufficient': !isPreJoinSeason(row, season) && season.startMs <= Date.now() && seasonGamesPlayed(row, season.index) < 10,
            }"
            @mouseenter="onSeasonGamesEnter(row, season, $event)"
            @mousemove="onMouseMove($event)"
            @mouseleave="onSeasonGamesLeave"
          >
            <span class="standings__season-score">{{ formatSeasonScoreCell(row.seasonScores?.[season.index] ?? null, season) }}</span>
          </td>
          <td class="standings__td standings__td--commander">
            <NuxtLink
              v-if="row.topCommander"
              class="standings__commander-name"
              :to="`/commanders/${encodeURIComponent(row.topCommander!)}`"
              @mouseenter="onCommanderEnter(row.name, row.topCommander!, $event)"
              @mousemove="onMouseMove($event)"
              @mouseleave="onCommanderLeave"
            >
              <IconsTierIcon
                v-if="row.topCommanderTier"
                :tier="row.topCommanderTier"
                :size="20"
                :title="row.topCommanderTierLabel ?? undefined"
              />
              {{ row.topCommander }}
              <span v-if="row.topCommanderMmr" class="standings__commander-mmr"><IconsMmrIcon :size="11" />{{ Math.round(row.topCommanderMmr) }}</span>
            </NuxtLink>
            <span v-else class="standings__muted">—</span>
          </td>
        </tr>
      </tbody>
    </table>
    </UITableScroll>

    <CommandersPairingsTable v-else-if="activeTable === 'commanders'" />

    <section v-else class="dashboard__looster-section">
      <UITableScroll label="Looster points">
        <table class="looster-table">
          <thead>
            <tr>
              <th class="looster-table__th looster-table__th--name">Player</th>
              <th class="looster-table__th looster-table__th--num" title="Loosters available"><span class="th-long">Loosters Available</span><span class="th-short">Available</span></th>
              <th class="looster-table__th looster-table__th--num" title="Looster points"><span class="th-long">Looster Points</span><span class="th-short">Points</span></th>
              <th v-if="showLoosterDetailColumns" class="looster-table__th looster-table__th--num">Looster Points Spent</th>
              <th class="looster-table__th looster-table__th--num" title="Bought loosters"><span class="th-long">Bought Loosters</span><span class="th-short">Bought</span></th>
              <th class="looster-table__th looster-table__th--set" title="Most bought set"><span class="th-long">Most Bought Set</span><span class="th-short">Top Set</span></th>
              <th v-if="showLoosterDetailColumns" class="looster-table__th looster-table__th--num">LP Over Games</th>
              <th v-if="showLoosterDetailColumns" class="looster-table__th looster-table__th--num">LP Over Missed</th>
              <th v-if="showLoosterDetailColumns" class="looster-table__th looster-table__th--num">Looster Points Total</th>
              <th class="looster-table__th looster-table__th--num" title="Prize pool balance"><span class="th-long">Prize Pool Balance</span><span class="th-short">Balance</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in loosterTable" :key="row.name" class="looster-table__row">
              <td class="looster-table__td looster-table__td--name">
                <span class="looster-table__player">
                  <PlayersPlayerPortrait :name="row.name" :size="34" />
                  <NuxtLink class="looster-table__player-link" :to="`/players/${encodeURIComponent(row.name)}`">
                    {{ displayName(row.name) }}
                  </NuxtLink>
                </span>
              </td>
              <td
                class="looster-table__td looster-table__td--num looster-table__td--available"
                :class="row.availableLoosters > 0 ? 'looster-table__td--available-yes' : 'looster-table__td--available-no'"
              >
                <NuxtLink v-if="row.availableLoosters > 0" class="looster-table__available-link" to="/shop">
                  {{ row.availableLoosters }}
                </NuxtLink>
                <template v-else>{{ row.availableLoosters }}</template>
              </td>
              <td class="looster-table__td looster-table__td--num">{{ fmtLoosterOneDecimal(row.currentLoosterPoints) }}</td>
              <td v-if="showLoosterDetailColumns" class="looster-table__td looster-table__td--num looster-table__td--spent">{{ fmtLooster(row.spentLoosterPoints) }}</td>
              <td class="looster-table__td looster-table__td--num">{{ row.boughtLoosters }}</td>
              <td class="looster-table__td looster-table__td--set">
                <a
                  v-if="row.mostBoughtSet"
                  class="looster-table__set-link"
                  :href="loosterSetMeta[row.mostBoughtSet]?.scryfallUrl || `https://scryfall.com/sets/${row.mostBoughtSet.toLowerCase()}`"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <img
                    v-if="loosterSetMeta[row.mostBoughtSet]?.iconUrl"
                    :src="loosterSetMeta[row.mostBoughtSet].iconUrl"
                    :alt="`${row.mostBoughtSet} set icon`"
                    class="looster-table__set-icon"
                  >
                  <span>{{ row.mostBoughtSet }}</span>
                </a>
                <span v-else>-</span>
              </td>
              <td
                v-if="showLoosterDetailColumns"
                class="looster-table__td looster-table__td--num looster-table__td--hoverable"
                @mouseenter="onLoosterEnter(row, 'games', $event)"
                @mousemove="onMouseMove($event)"
                @mouseleave="onLoosterLeave"
              >
                {{ fmtLooster(row.gameLoosterPoints) }}
              </td>
              <td
                v-if="showLoosterDetailColumns"
                class="looster-table__td looster-table__td--num looster-table__td--hoverable"
                @mouseenter="onLoosterEnter(row, 'missed', $event)"
                @mousemove="onMouseMove($event)"
                @mouseleave="onLoosterLeave"
              >
                {{ fmtLooster(row.missedGameLoosterPoints) }}
              </td>
              <td v-if="showLoosterDetailColumns" class="looster-table__td looster-table__td--num">{{ fmtLooster(row.totalLoosterPoints) }}</td>
              <td class="looster-table__td looster-table__td--num" :class="row.prizePoolBalance < 0 ? 'looster-table__td--balance-negative' : 'looster-table__td--balance-positive'">
                {{ fmtEuro(row.prizePoolBalance) }}
              </td>
            </tr>
          </tbody>
        </table>
      </UITableScroll>
    </section>

    <div class="dashboard__prize-pool">
      <button type="button" class="dashboard__prize-pool-link" @click="prizePoolSidebarOpen = true">Prize Pool</button>
      <strong class="dashboard__prize-pool-value">{{ fmtEuro(currentPrizePool) }}</strong>
      <span class="dashboard__prize-pool-divider" aria-hidden="true" />
      <span class="dashboard__prize-pool-label">Projected final</span>
      <strong class="dashboard__prize-pool-value">{{ fmtEuro(projectedPrizePool) }}</strong>
    </div>

    <section
      v-if="showHighlights && (featuredPlayer || loggedInArchEnemy)"
      class="dashboard__spotlight"
      :class="{ 'dashboard__spotlight--no-art': !featuredPlayer }"
    >
      <div v-if="featuredPlayer" class="dashboard__spotlight-art">
        <img
          v-if="featuredPlayer.imageUrl"
          :src="featuredPlayer.imageUrl"
          :alt="displayName(featuredPlayer.name)"
          class="dashboard__spotlight-art-img"
        />
        <div v-else class="dashboard__spotlight-art-placeholder">
          {{ displayName(featuredPlayer.name).slice(0, 2).toUpperCase() }}
        </div>
        <div class="dashboard__spotlight-art-overlay" />
      </div>

      <div class="dashboard__spotlight-body">
        <div v-if="featuredPlayer" class="dashboard__spotlight-player">
          <div class="dashboard__spotlight-eyebrow">Featured Player</div>
          <NuxtLink
            class="dashboard__spotlight-name"
            :to="`/players/${encodeURIComponent(featuredPlayer.name)}`"
          >{{ displayName(featuredPlayer.name) }}</NuxtLink>
          <div class="dashboard__spotlight-player-title">{{ featuredPlayer.title }}</div>
          <p class="dashboard__spotlight-summary">{{ withKnownDisplayNames(featuredPlayer.summary) }}</p>
          <ul class="dashboard__spotlight-reasons">
            <li
              v-for="reason in featuredPlayer.reasons"
              :key="reason"
              class="dashboard__spotlight-reason"
            >{{ withKnownDisplayNames(reason) }}</li>
          </ul>
          <div v-if="featuredPlayer.relevantGameIds.length" class="dashboard__spotlight-games">
            <button
              v-for="gameId in featuredPlayer.relevantGameIds"
              :key="gameId"
              type="button"
              class="dashboard__spotlight-game-chip"
              @click="openGameModal(gameId)"
            >{{ gameChipLabel(gameId) }}</button>
          </div>
        </div>

        <div v-if="honorableMentions.length" class="dashboard__spotlight-honorable">
          <div class="dashboard__spotlight-honorable-label">Honorable Mentions</div>
          <div class="dashboard__spotlight-honorable-list">
            <NuxtLink
              v-for="(player, index) in honorableMentions"
              :key="player.name"
              class="dashboard__spotlight-mention"
              :to="`/players/${encodeURIComponent(player.name)}`"
            >
              <div class="dashboard__spotlight-mention-rank">#{{ index + 2 }}</div>
              <div class="dashboard__spotlight-mention-header">
                <div class="dashboard__spotlight-mention-name">{{ displayName(player.name) }}</div>
                <div class="dashboard__spotlight-mention-title">{{ player.title }}</div>
              </div>
              <div class="dashboard__spotlight-mention-stats">
                <span>{{ player.rankLabel }}</span>
                <span>{{ player.gamesPlayed }} games</span>
                <span>{{ player.winRate }}% win</span>
                <span>{{ formatAveragePoints(player.avgPerGame) }} avg pts</span>
              </div>
              <p class="dashboard__spotlight-mention-summary">{{ withKnownDisplayNames(player.summary) }}</p>
              <div v-if="player.relevantGameIds.length" class="dashboard__spotlight-games">
                <button
                  v-for="gameId in player.relevantGameIds"
                  :key="gameId"
                  type="button"
                  class="dashboard__spotlight-game-chip dashboard__spotlight-game-chip--sm"
                  @click.stop.prevent="openGameModal(gameId)"
                >{{ gameChipLabel(gameId) }}</button>
              </div>
            </NuxtLink>
          </div>
        </div>

        <div v-if="loggedInArchEnemy" class="dashboard__spotlight-aside">
          <div class="dashboard__spotlight-aside-label">Your Arch Enemy</div>
          <PlayersArchEnemyCard :summary="loggedInArchEnemy" />
        </div>
      </div>

    </section>

    <section v-if="showHighlights && spotlightStatTiles.length" class="dashboard__spotlight-stats-section">
      <div class="dashboard__spotlight-stats">
        <NuxtLink
          v-for="tile in spotlightStatTiles"
          :key="tile.key"
          class="dashboard__spotlight-stat"
          :to="`/players/${encodeURIComponent(tile.name)}`"
        >
          <div class="dashboard__spotlight-stat-label">{{ tile.label }}</div>
          <div class="dashboard__spotlight-stat-player">
            <PlayersPlayerPortrait :name="tile.name" :src="tile.imageUrl || null" :size="42" />
            <span class="dashboard__spotlight-stat-name">{{ displayName(tile.name) }}</span>
          </div>
          <div class="dashboard__spotlight-stat-value">{{ tile.value }}</div>
          <div class="dashboard__spotlight-stat-detail">{{ withKnownDisplayNames(tile.detail) }}</div>
        </NuxtLink>
      </div>
    </section>

    <section v-if="fullPerformanceChartData.series.length > 0" class="dashboard__perf-section">
      <header class="dash-section-head">
        <h2 class="dash-section-head__title">League Timeline</h2>
        <div class="dash-section-head__controls">
          <div class="dash-toggle" role="tablist" aria-label="Chart">
            <button
              v-for="option in chartOptions"
              :key="option.key"
              type="button"
              role="tab"
              class="dash-toggle__option"
              :class="{ 'dash-toggle__option--active': activeChart === option.key }"
              :aria-selected="activeChart === option.key"
              @click="activeChart = option.key"
            >{{ option.label }}</button>
          </div>
        </div>
      </header>

      <div class="dashboard__perf-panel">
        <div
          v-if="chartSeasonOptions.length > 0"
          class="dashboard__perf-season-switcher"
          role="group"
          aria-label="Season"
        >
          <span class="dashboard__perf-season-label">Season</span>
          <div class="dash-toggle dash-toggle--sm">
            <button
              type="button"
              class="dash-toggle__option"
              :class="{ 'dash-toggle__option--active': selectedChartSeason === 'all' }"
              :aria-pressed="selectedChartSeason === 'all'"
              @click="selectedChartSeason = 'all'"
            >All</button>
            <button
              v-for="season in chartSeasonOptions"
              :key="season.index"
              type="button"
              class="dash-toggle__option"
              :class="{ 'dash-toggle__option--active': selectedChartSeason === season.index }"
              :aria-pressed="selectedChartSeason === season.index"
              @click="toggleChartSeason(season.index)"
            >{{ season.label }}</button>
          </div>
        </div>
      <ChartsPerformanceTimeline
        v-if="activeChart === 'performance'"
        :labels="activePerformanceChartData.labels"
        :series="activePerformanceChartData.series"
        :title="activePerfChartTitle"
        :subtitle="activePerfChartSubtitle"
        :season-filtered="selectedChartSeason !== 'all'"
        :game-ids="seasonFilteredGameIds"
        @reset="selectedChartSeason = 'all'"
        @point-click="openGameModal"
      />
      <ChartsPerformanceTimeline
        v-else-if="activeChart === 'total'"
        :labels="scoreChartData.labels"
        :series="scoreChartData.series"
        :title="activePerfChartTitle"
        :subtitle="activePerfChartSubtitle"
        :season-filtered="selectedChartSeason !== 'all'"
        :game-ids="seasonFilteredGameIds"
        @reset="selectedChartSeason = 'all'"
        @point-click="openGameModal"
      />
      <ChartsPerformanceTimeline
        v-else-if="activeChart === 'participation'"
        :labels="participationChartData.labels"
        :series="participationChartData.series"
        :title="activePerfChartTitle"
        :subtitle="activePerfChartSubtitle"
        :season-filtered="selectedChartSeason !== 'all'"
        @reset="selectedChartSeason = 'all'"
      />
      <ChartsPerformanceTimeline
        v-else
        :labels="averageCommanderMmrChartData.labels"
        :series="averageCommanderMmrChartData.series"
        :title="activePerfChartTitle"
        :subtitle="activePerfChartSubtitle"
        :season-filtered="selectedChartSeason !== 'all'"
        :game-ids="seasonFilteredGameIds"
        @reset="selectedChartSeason = 'all'"
        @point-click="openGameModal"
      />
      <div v-if="currentChartStandings.length" class="dashboard__perf-ranking">
        <NuxtLink
          v-for="player in currentChartStandings"
          :key="`${activeChart}-${player.name}`"
          class="dashboard__perf-player"
          :class="player.rank <= 3 ? `dashboard__perf-player--rank-${player.rank}` : ''"
          :to="`/players/${encodeURIComponent(player.name)}`"
        >
          <span class="dashboard__perf-player-rank" :aria-label="`Rank ${player.rank}`">{{ player.rank }}</span>
          <PlayersPlayerPortrait
            :name="player.name"
            :src="player.imageUrl || null"
            :size="36"
            :tone="rankTone(player.rank)"
          />
          <span class="dashboard__perf-player-name">{{ displayName(player.name) }}</span>
          <span
            class="dashboard__perf-player-points"
            :title="player.pointsTitle"
          >{{ fmt(player.points) }}</span>
        </NuxtLink>
      </div>
      </div>
    </section>

    <CommandersTopCommander v-if="showHighlights" @open-game="openGameModal" />

    <section v-if="showHighlights && commanderMmrChartData.series.length > 0" class="dashboard__perf-section">
      <header class="dash-section-head">
        <h2 class="dash-section-head__title">Commander MMR</h2>
      </header>
      <div class="dashboard__perf-panel">
        <div class="dashboard__mmr-filter" role="group" aria-label="Filter by player">
          <span class="dashboard__perf-season-label">Players</span>
          <div class="dash-toggle dash-toggle--sm dash-toggle--wrap">
            <button
              v-for="row in table"
              :key="row.name"
              type="button"
              class="dash-toggle__option"
              :class="{ 'dash-toggle__option--active': !commanderHiddenPlayers.has(row.name) }"
              :aria-pressed="!commanderHiddenPlayers.has(row.name)"
              @click="toggleCommanderPlayer(row.name)"
            >{{ displayName(row.name) }}</button>
          </div>
        </div>
        <ChartsPerformanceTimeline
          :labels="commanderMmrChartData.labels"
          :series="filteredCommanderMmrSeries"
          title="Commander MMR Timeline"
          subtitle="All commanders in the league, carrying forward their latest recorded MMR after each game."
          :game-ids="chronologicalGameIds"
          @point-click="openGameModal"
        />
      </div>
    </section>
    </template>

    <Teleport to="body">
      <div
        v-if="catchupHover.visible"
        class="floating-panel mult-tooltip"
        :style="{ top: `${catchupHover.y}px`, left: `${catchupHover.x}px` }"
      >
        <template v-if="catchupHover.targetName">
          <div class="mult-tooltip__title">Rating Matchup</div>
          <div class="mult-tooltip__summary">
            {{ catchupHover.summary }}
          </div>
          <table class="mult-tooltip__table">
            <tbody>
            <tr>
              <td class="mult-tooltip__label">Target</td>
              <td class="mult-tooltip__op"></td>
              <td class="mult-tooltip__detail">current rating</td>
              <td class="mult-tooltip__value">{{ displayName(catchupHover.targetName) }} · {{ Math.round(catchupHover.targetRating) }}</td>
            </tr>
            <tr>
              <td class="mult-tooltip__label">You</td>
              <td class="mult-tooltip__op"></td>
              <td class="mult-tooltip__detail">current rating</td>
              <td class="mult-tooltip__value">{{ displayName(catchupHover.viewerName) }} · {{ Math.round(catchupHover.viewerRating) }}</td>
            </tr>
            <tr
              v-for="entry in catchupHover.strongerFactors"
              :key="`stronger-${entry.key}`"
              class="mult-tooltip__row--stronger"
            >
              <td class="mult-tooltip__label">They lead</td>
              <td class="mult-tooltip__op">-</td>
              <td class="mult-tooltip__detail">
                <strong>{{ entry.label }} </strong>
                <span class="mult-tooltip__inline-note"> {{ entry.note }}</span>
              </td>
              <td class="mult-tooltip__value">+{{ fmt(entry.delta) }}</td>
            </tr>
            <tr
              v-for="entry in catchupHover.weakerFactors"
              :key="`weaker-${entry.key}`"
              class="mult-tooltip__row--weaker"
            >
              <td class="mult-tooltip__label">You lead</td>
              <td class="mult-tooltip__op">+</td>
              <td class="mult-tooltip__detail">
                <strong>{{ entry.label }} </strong>
                <span class="mult-tooltip__inline-note"> {{ entry.note }}</span>
              </td>
              <td class="mult-tooltip__value">+{{ fmt(Math.abs(entry.delta)) }}</td>
            </tr>
            </tbody>
          </table>
          <div v-if="catchupHover.improvementIdeas.length" class="mult-tooltip__ideas">
            <div class="mult-tooltip__ideas-title">How to improve against this player</div>
            <ul class="mult-tooltip__ideas-list">
              <li
                v-for="idea in catchupHover.improvementIdeas"
                :key="idea"
                class="mult-tooltip__ideas-item"
              >
                {{ idea }}
              </li>
            </ul>
          </div>
        </template>
      </div>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="loosterHover.visible"
        class="floating-panel mult-tooltip looster-tooltip"
        :style="{ top: `${loosterHover.y}px`, left: `${loosterHover.x}px` }"
      >
        <div class="mult-tooltip__title">{{ loosterHover.title }}</div>
        <div class="mult-tooltip__summary">{{ displayName(loosterHover.playerName) }}</div>
        <table class="mult-tooltip__table">
          <tbody>
            <tr v-for="entry in loosterHover.entries" :key="entry.label">
              <td class="mult-tooltip__label">{{ entry.label }}</td>
              <td class="mult-tooltip__op"></td>
              <td class="mult-tooltip__detail">{{ entry.detail }}</td>
              <td class="mult-tooltip__value">{{ entry.value }}</td>
            </tr>
            <tr class="mult-tooltip__row--sep">
              <td class="mult-tooltip__label">Total</td>
              <td class="mult-tooltip__op">=</td>
              <td class="mult-tooltip__detail">{{ loosterHover.totalLabel }}</td>
              <td class="mult-tooltip__value">{{ loosterHover.totalValue }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="hover.visible"
        class="floating-panel"
        :style="{ top: `${hover.y}px`, left: `${hover.x}px` }"
      >
        <GamesCommanderMetaInformation
          :player-name="hover.playerName"
          :commander-name="hover.commanderName"
        />
      </div>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="ratingHover.visible"
        class="floating-panel mult-tooltip"
        :style="{ top: `${ratingHover.y}px`, left: `${ratingHover.x}px` }"
      >
        <div class="mult-tooltip__title">{{ displayName(ratingHover.playerName) }}'s Player Rating</div>
        <div v-if="ratingHoverRows.length" class="rating-hover">
          <div
            class="rating-hover__pie"
            :style="{ background: ratingHoverPieBackground }"
            aria-label="Player rating points by factor"
          >
            <span class="rating-hover__pie-value">+{{ Math.round(ratingHoverTotal) }}</span>
          </div>
          <div class="rating-hover__legend">
            <div v-for="entry in ratingHoverRows" :key="entry.key" class="rating-hover__legend-row">
              <span class="rating-hover__swatch" :style="{ backgroundColor: entry.color }"></span>
              <span class="rating-hover__label">{{ entry.label }}</span>
              <span class="rating-hover__value">
                <span>{{ Math.round(entry.value) }}</span>
                <span class="rating-hover__value-separator">/</span>
                <span>{{ Math.round(entry.maxValue) }}</span>
              </span>
            </div>
          </div>
        </div>
        <div v-else class="mult-tooltip__summary">No factor breakdown is available for this rating.</div>
        <div v-if="ratingHover.provisional" class="rating-hover__status">Provisional rating</div>
      </div>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="participationHover.visible"
        class="floating-panel mult-tooltip"
        :style="{ top: `${participationHover.y}px`, left: `${participationHover.x}px` }"
      >
        <div class="mult-tooltip__title">{{ displayName(participationHover.playerName) }}'s Participation</div>
        <table class="mult-tooltip__table">
          <tbody>
            <tr>
              <td class="mult-tooltip__label">Total</td>
              <td class="mult-tooltip__op"></td>
              <td class="mult-tooltip__detail">games played</td>
              <td class="mult-tooltip__value">{{ participationHover.gamesPlayed }}</td>
            </tr>
            <tr
              v-for="season in participationHover.seasons"
              :key="season.index"
              class="mult-tooltip__row--sep"
              :class="`participation-tooltip__row--${season.status}`"
            >
              <td class="mult-tooltip__label">{{ season.label }}</td>
              <td class="mult-tooltip__op"></td>
              <td class="mult-tooltip__detail">{{ season.dateRange }}</td>
              <td class="mult-tooltip__value">{{ season.gamesPlayed }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="averageCommanderMmrHover.visible"
        class="floating-panel mult-tooltip"
        :style="{ top: `${averageCommanderMmrHover.y}px`, left: `${averageCommanderMmrHover.x}px` }"
      >
        <div class="mult-tooltip__title">{{ displayName(averageCommanderMmrHover.playerName) }}'s Average Commander MMR</div>
        <table class="mult-tooltip__table">
          <tbody>
            <tr
              v-for="entry in averageCommanderMmrHover.entries"
              :key="entry.key"
              :class="{ 'average-mmr-tooltip__fallback': entry.fallback }"
            >
              <td class="mult-tooltip__label">{{ entry.label }}</td>
              <td class="mult-tooltip__op"></td>
              <td class="mult-tooltip__detail">{{ Math.round(entry.mmr) }} / {{ averageCommanderMmrHover.slotCount }}</td>
              <td class="mult-tooltip__value">{{ fmt(entry.contribution) }}</td>
            </tr>
            <tr class="mult-tooltip__row--sep">
              <td class="mult-tooltip__label">Total</td>
              <td class="mult-tooltip__op">=</td>
              <td class="mult-tooltip__detail">{{ fmt(averageCommanderMmrHover.mmrSum) }} / {{ averageCommanderMmrHover.slotCount }}</td>
              <td class="mult-tooltip__value">{{ fmt(averageCommanderMmrHover.average) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="seasonGamesHover.visible"
        class="floating-panel mult-tooltip"
        :style="{ top: `${seasonGamesHover.y}px`, left: `${seasonGamesHover.x}px` }"
      >
        <div class="mult-tooltip__title">{{ displayName(seasonGamesHover.playerName) }} · {{ seasonGamesHover.seasonLabel }}</div>
        <div class="mult-tooltip__summary season-games-tooltip__value" :class="{ 'season-games-tooltip__value--prejoin': seasonGamesHover.preJoin }">
          <template v-if="seasonGamesHover.preJoin">Joined on {{ seasonGamesHover.joinDate }} after {{ seasonGamesHover.seasonLabel }}</template>
          <template v-else>{{ seasonGamesHover.gamesPlayed }} / 10 games played</template>
        </div>
      </div>
    </Teleport>

    <Sidebar
      v-model="ratingSidebarOpen"
      :player-name="ratingSidebarPlayer"
      :compare-player-name="ratingSidebarComparePlayer"
      :mode="detailSidebarMode"
    />

    <GamesGameModal :game-id="openGameModalId" @close="closeGameModal" />

    <Teleport to="body">
      <div v-if="prizePoolModalOpen" class="prize-pool-modal-overlay" @click.self="closePrizePoolModal">
        <section class="prize-pool-modal" role="dialog" aria-modal="true" aria-labelledby="prize-pool-modal-title">
          <button type="button" class="prize-pool-modal__close" aria-label="Close" @click="closePrizePoolModal">×</button>
          <p class="prize-pool-modal__eyebrow">Prize Pool</p>
          <h2 id="prize-pool-modal-title" class="prize-pool-modal__title">Add contributed item</h2>
          <p class="prize-pool-modal__subtitle">Record an item a player contributed to the prize pool.</p>

          <form class="prize-pool-form" @submit.prevent="submitPrizePoolItem">
            <p v-if="prizePoolError" class="prize-pool-form__error">{{ prizePoolError }}</p>
            <label class="form-field">
              <span class="form-label">Player</span>
              <select v-model="prizePoolForm.playerName" class="form-input" required>
                <option value="" disabled>Select a player</option>
                <option v-for="name in prizePoolPlayerOptions" :key="name" :value="name">{{ displayName(name) }}</option>
              </select>
            </label>
            <label class="form-field">
              <span class="form-label">Description</span>
              <input v-model="prizePoolForm.description" type="text" class="form-input" maxlength="200" placeholder="e.g. Collector booster" required>
            </label>
            <label class="form-field">
              <span class="form-label">Date</span>
              <input v-model="prizePoolForm.date" type="date" class="form-input" required>
            </label>
            <label class="form-field">
              <span class="form-label">Value in euro</span>
              <input v-model.number="prizePoolForm.priceEuro" type="number" class="form-input" min="0.01" step="0.01" placeholder="0.00" required>
            </label>
            <div class="prize-pool-form__actions">
              <button type="button" class="btn btn--ghost btn--sm" @click="closePrizePoolModal">Cancel</button>
              <button type="submit" class="btn btn--muted btn--sm" :disabled="savingPrizePoolItem">
                {{ savingPrizePoolItem ? 'Saving…' : 'Add item' }}
              </button>
            </div>
          </form>

          <div v-if="prizePoolItems.length" class="prize-pool-items">
            <h3>Recorded items</h3>
            <div v-for="item in prizePoolItems" :key="item.id" class="prize-pool-items__row">
              <div><strong>{{ displayName(item.playerName) }}</strong><span>{{ formatSeasonDate(item.date) }} · {{ item.description }}</span></div>
              <strong>{{ fmtEuro(item.priceEuro) }}</strong>
              <button type="button" class="prize-pool-items__delete" :disabled="deletingPrizePoolItemId === item.id" aria-label="Delete item" @click="deletePrizePoolItem(item)">×</button>
            </div>
          </div>
        </section>
      </div>
    </Teleport>

    <Teleport to="body">
      <div v-if="prizePoolSidebarOpen" class="prize-pool-sidebar">
        <button type="button" class="prize-pool-sidebar__scrim" aria-label="Close prize pool" @click="prizePoolSidebarOpen = false" />
        <aside class="prize-pool-sidebar__panel" aria-labelledby="prize-pool-sidebar-title">
          <header class="prize-pool-sidebar__header">
            <div>
              <p class="prize-pool-sidebar__eyebrow">Current inventory</p>
              <h2 id="prize-pool-sidebar-title">Prize Pool</h2>
              <p>{{ prizePoolItems.length }} items · {{ fmtEuro(currentPrizePool) }}</p>
            </div>
            <button type="button" class="prize-pool-sidebar__close" @click="prizePoolSidebarOpen = false">Close</button>
          </header>

          <div class="prize-pool-sidebar__table-wrap">
            <table class="prize-pool-sidebar__table">
              <thead><tr><th>Date</th><th>Player</th><th>Description</th><th>Price</th></tr></thead>
              <tbody>
                <tr v-for="item in prizePoolItems" :key="item.id">
                  <td>{{ formatSeasonDate(item.date) }}</td>
                  <td>{{ displayName(item.playerName) }}</td>
                  <td>{{ item.description }}</td>
                  <td>{{ fmtEuro(item.priceEuro) }}</td>
                </tr>
                <tr v-if="prizePoolItems.length === 0"><td colspan="4" class="prize-pool-sidebar__empty">No prize-pool items recorded.</td></tr>
              </tbody>
            </table>
          </div>
        </aside>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { RATING_FACTOR_COLORS } from '~/utils/ratingFactorColors'
import { computed, reactive, ref, watch } from 'vue'
import { compareGamesChronological, type PlayerGameRecord } from '~/composables/useLeagueState'
import { calculateAverageCommanderMMRScore, calculateCommanderSlotReduction, calculatePlayerRatingValues } from '~/composables/usePlayerRating'
import { getCommanderTierFromMMR, getInitialCommanderMMR, type CommanderMMRTier } from '~/composables/useCommanderMMR'
import type { PerformancePlayerSeries } from '~/components/charts/PerformanceTimeline.vue'
import { fetchSetByCode } from '~/services/scryfallService'
import { getArchEnemySummary } from '~/utils/archEnemy'
import { getFeaturedPlayers, type FeaturedPlayerCandidate } from '~/utils/featuredPlayer'
import type { PlayerRatingBreakdownKey, RatingBreakdownEntry } from '~/composables/usePlayerRating'
import {
  buildLeagueSeasonRanges,
  hasActiveSeasons,
} from '~/utils/leagueSettings'
import { formatAveragePoints, toDisplayPoints } from '~/utils/averagePoints'
import { formatLoosterPoints, roundLoosterPoints } from '~/utils/loosterPoints'
import { formatPlayerName } from '~/utils/playerNames'
import type { LoosterPurchaseRecord } from '~/utils/loosterPurchases'
import type { PrizePoolItemRecord } from '~/utils/prizePoolItems'

const { displayName, withKnownDisplayNames } = usePlayerNames()

const { gameRecords, games, leagueSnapshots, players, standings, loading, loaded, progress, checkNewGames } = useLeagueState()
const { settings } = useLeagueSettings()
const { user, isAdmin, ensureSession } = useAuth()
const simulationMode = ref(false)
type DashboardTable = 'standings' | 'commanders' | 'looster'
const tableOptions: Array<{ key: DashboardTable, label: string }> = [
  { key: 'standings', label: 'Standings' },
  { key: 'commanders', label: 'Commanders' },
  { key: 'looster', label: 'Looster Points' }
]
// ?table=commanders opens the page on that table.
const requestedTable = useRoute().query.table
const activeTable = ref<DashboardTable>(tableOptions.find((option) => option.key === requestedTable)?.key ?? 'standings')
const activeTableLabel = computed(() => tableOptions.find((option) => option.key === activeTable.value)?.label)
const checkingNewGames = ref(false)
const newGameCheckMessage = ref('')
const simulatedAverageCommanderMmrs = reactive<Record<string, number>>({})
const simulatedWinRates = reactive<Record<string, number>>({})

type SortKey =
  | 'totalScore'
  | 'totalPoints'
  | 'gamesPlayed'
  | 'participationRate'
  | 'totalLosses'
  | 'winRate'
  | 'avgPerGame'
  | 'averageCommanderMmr'
  | 'totalLPoints'
  | `season:${number}`

type ChartStandingRow = {
  rank: number
  name: string
  points: number
  pointsTitle?: string
  imageUrl: string
  initials: string
}

type SpotlightStatTile = {
  key: string
  label: string
  name: string
  value: string
  detail: string
  imageUrl: string
  initials: string
}

type LoosterTableRow = {
  name: string
  availableLoosters: number
  currentLoosterPoints: number
  gameLoosterPoints: number
  gameLoosterPointsEntries: LoosterTooltipEntry[]
  spentLoosterPoints: number
  boughtLoosters: number
  mostBoughtSet: string
  missedGameLoosterPoints: number
  missedGameLoosterPointsEntries: LoosterTooltipEntry[]
  totalLoosterPoints: number
  prizePoolBalance: number
}

type LoosterTooltipEntry = {
  label: string
  detail: string
  value: string
}

type DashboardSetMeta = {
  iconUrl: string
  scryfallUrl: string
}

const sortKey = ref<SortKey>('totalScore')
const sortDirection = ref<'desc' | 'asc'>('desc')
const hasMounted = ref(false)
const showLoosterDetailColumns = false
// Featured player, stat tiles, top commanders and the commander MMR chart: hidden for now.
const showHighlights = false
const purchases = ref<LoosterPurchaseRecord[]>([])
const prizePoolItems = ref<PrizePoolItemRecord[]>([])
const prizePoolModalOpen = ref(false)
const prizePoolSidebarOpen = ref(false)
useScrollLock(() => prizePoolModalOpen.value || prizePoolSidebarOpen.value)
const savingPrizePoolItem = ref(false)
const deletingPrizePoolItemId = ref('')
const prizePoolError = ref('')
const prizePoolForm = reactive({
  playerName: '',
  description: '',
  priceEuro: null as number | null,
  date: new Date().toISOString().slice(0, 10),
})
const loosterSetMeta = ref<Record<string, DashboardSetMeta>>({})
const pageLoading = computed(() => !hasMounted.value || loading.value || !loaded.value)
const progressPercent = computed(() => {
  if (progress.value.total <= 0) return 8
  return Math.max(8, Math.min(100, Math.round((progress.value.current / progress.value.total) * 100)))
})
const progressLabel = computed(() => {
  if (progress.value.total <= 0) return 'Preparing league data...'
  return `${progress.value.current}/${progress.value.total} games computed`
})
const currentPrizePool = computed(() =>
  prizePoolItems.value.reduce((sum, item) => sum + item.priceEuro, 0),
)
const projectedPrizePool = computed(() =>
  Math.abs(
    currentPrizePool.value
      - purchases.value.reduce((sum, purchase) => sum + Number(purchase.priceEuro ?? 0), 0),
  ),
)
const prizePoolPlayerOptions = computed(() => table.value.map((row) => row.name).sort((a, b) => a.localeCompare(b)))
const loosterCost = computed(() => Number(settings.value.shop.loosterCost ?? 0))
const chronologicalGames = computed(() => [...games.value].sort(compareGamesChronological))
const playerPortraitModules = import.meta.glob('../assets/img/*.webp', { eager: true, import: 'default' })
const playerPortraits = Object.fromEntries(
  Object.entries(playerPortraitModules).map(([path, url]) => {
    const fileName = path.split('/').pop() ?? ''
    const key = fileName.replace(/\.webp$/i, '').toLowerCase()
    return [key, url as string]
  }),
)
const gameOrderMap = computed(() =>
  new Map(chronologicalGames.value.map((game, index) => [game.gameId, index])),
)
const loggedInArchEnemy = computed(() => {
  if (!user.value) return null
  const playerName = formatPlayerName(user.value)
  if (!players.value[playerName]) return null
  return getArchEnemySummary(playerName, chronologicalGames.value, gameRecords.value)
})
const loggedInPlayerName = computed(() => (user.value ? formatPlayerName(user.value) : ''))
const seasonalRankingEnabled = computed(() => hasActiveSeasons(settings.value.seasons))
const showSeasonScoresInTable = computed(() => seasonalRankingEnabled.value)
const generatedLeagueSeasons = computed(() => buildLeagueSeasonRanges(settings.value.seasons))
const displayedLeagueSeasons = computed(() => showSeasonScoresInTable.value ? generatedLeagueSeasons.value : [])
const chartSeasonOptions = computed(() => {
  const now = Date.now()
  return generatedLeagueSeasons.value.filter((season) => season.startMs <= now)
})
const selectedChartSeason = ref<'all' | number>('all')
watch(chartSeasonOptions, (options) => {
  if (selectedChartSeason.value === 'all') return
  if (!options.some((season) => season.index === selectedChartSeason.value)) {
    selectedChartSeason.value = 'all'
  }
}, { immediate: true })
function toggleChartSeason(index: number) {
  selectedChartSeason.value = selectedChartSeason.value === index ? 'all' : index
}
const showStandingsDetailColumns = false
const showAveragePerGameColumn = false
const totalScoreColumnLabel = 'Rating'
const secondaryChartLabel = computed(() => 'Player Rating')
const activePerfChartTitle = computed(() => {
  const selectedSeason = getSelectedChartSeason()
  if (activeChart.value === 'performance') {
    return selectedSeason ? `${selectedSeason.label} Performance` : 'Performance Over Time'
  }
  if (activeChart.value === 'total') {
    return selectedSeason ? `${selectedSeason.label} ${secondaryChartLabel.value}` : secondaryChartLabel.value
  }
  if (activeChart.value === 'averageCommanderMmr') {
    return selectedSeason ? `${selectedSeason.label} Average Commander MMR` : 'Average Commander MMR Over Time'
  }
  return selectedSeason ? `${selectedSeason.label} Participation` : 'Participation Over Time'
})
const activePerfChartSubtitle = computed(() => {
  const selectedSeason = getSelectedChartSeason()
  if (activeChart.value === 'performance') {
    if (selectedSeason) {
      return `Season-only average trend for ${selectedSeason.label}, resetting at the start of that season.`
    }
    return 'League performance trend after each recorded game.'
  }
  if (activeChart.value === 'total') {
    const base = 'Player rating'
    return selectedSeason
      ? `${base} within ${selectedSeason.label} only.`
      : `${base} across the full league timeline.`
  }
  if (activeChart.value === 'averageCommanderMmr') {
    return selectedSeason
      ? `Rolling average commander strength per player, reset at the start of ${selectedSeason.label}.`
      : 'Rolling average commander strength per player after each recorded game.'
  }
  return selectedSeason
    ? `Games played per week for each player during ${selectedSeason.label}.`
    : 'Games played per week for each player.'
})
const totalScoreColumnTitle = [
  'Player Rating combines recent form, long-term performance, season points, win rate, commander MMR context, commander points, clutch play, and commander diversity.',
  'Recent games count more than old ones.',
  'Low sample sizes are confidence-adjusted, so provisional players move more as they build a history.',
  'Commander MMR context rewards strong results into stronger pods and softens results farmed only in easier ones.',
].join('\n')

function playerRatingTooltip(row: {
  provisional?: boolean
  ratingBreakdown?: any
}) {
  const lines = [
    'Player Rating combines recent form, long-term performance, season points, win rate, commander MMR context, total points as a small activity signal, clutch play, and commander diversity.',
    'Missed games never count against this rating.',
  ]

  const breakdown = row.ratingBreakdown
  if (breakdown) {
    lines.push('')
    lines.push('Current weighted factors:')
    lines.push(`Recent form: ${fmt(breakdown.recentPerformance?.weightedContribution ?? 0)}`)
    lines.push(`All-time performance: ${fmt(breakdown.allTimePerformance?.weightedContribution ?? 0)}`)
    lines.push(`Season points: ${fmt(breakdown.seasonPoints?.weightedContribution ?? 0)}`)
    lines.push(`Win rate: ${fmt(breakdown.winRate?.weightedContribution ?? 0)}`)
    lines.push(`Finishes vs stronger opponents: ${fmt(breakdown.commanderMMRContext?.weightedContribution ?? 0)}`)
    lines.push(`Average commander MMR: ${fmt(breakdown.averageCommanderMMR?.weightedContribution ?? 0)}`)
    lines.push(`Total points / activity: ${fmt(breakdown.activityPoints?.weightedContribution ?? 0)}`)
    lines.push(`Clutch: ${fmt(breakdown.clutch?.weightedContribution ?? 0)}`)
    lines.push(`Diversity: ${fmt(breakdown.commanderDiversity?.weightedContribution ?? 0)}`)
  }

  if (row.provisional) {
    lines.push('')
    lines.push('This rating is provisional until enough games have been played.')
  }

  return lines.join('\n')
}

const purchasesByPlayer = computed(() => {
  const grouped = new Map<string, LoosterPurchaseRecord[]>()

  for (const purchase of purchases.value) {
    const existing = grouped.get(purchase.playerName) ?? []
    existing.push(purchase)
    grouped.set(purchase.playerName, existing)
  }

  return grouped
})

const prizePoolValueByPlayer = computed(() => {
  const grouped = new Map<string, number>()
  for (const item of prizePoolItems.value) {
    grouped.set(item.playerName, (grouped.get(item.playerName) ?? 0) + Number(item.priceEuro ?? 0))
  }
  return grouped
})

const missedLoosterBreakdownByPlayer = computed(() => {
  const grouped = new Map<string, { counts: Record<3 | 4 | 5, number>, total: number }>()

  for (const standingRow of table.value) {
    grouped.set(standingRow.name, {
      counts: { 3: 0, 4: 0, 5: 0 },
      total: 0,
    })
  }

  for (const game of chronologicalGames.value) {
    const playerCount = game.players.length
    if (playerCount !== 3 && playerCount !== 4 && playerCount !== 5) continue

    const missedPoints = getMissedGameLoosterPoints(playerCount)
    if (missedPoints <= 0) continue

    const participants = new Set(game.players.map((player) => player.name))

    for (const [playerName, breakdown] of grouped.entries()) {
      if (participants.has(playerName)) continue
      breakdown.counts[playerCount] += 1
      breakdown.total = roundLoosterPoints(breakdown.total + missedPoints)
    }
  }

  return grouped
})

const loosterTable = computed<LoosterTableRow[]>(() =>
  table.value.map((standingRow) => {
    const playerName = standingRow.name
    const player = players.value[playerName]
    const playerPurchases = purchasesByPlayer.value.get(playerName) ?? []
    // Upgrades and single cards cost L-Points too, but they are no Loosters.
    const playerLoosters = playerPurchases.filter((purchase) => purchase.type === 'looster')
    const playerRecords = Object.values(gameRecords.value[playerName] ?? {})
    const loosterAwardRecords = playerRecords.filter((record) => record.placement > 1 && record.lPoints > 0)
    const gameLoosterPoints = roundLoosterPoints(
      loosterAwardRecords.reduce((sum, record) => sum + record.lPoints, 0),
    )
    const spentLoosterPoints = roundLoosterPoints(
      playerPurchases.reduce((sum, purchase) => sum + Number(purchase.cost ?? 0), 0),
    )
    const totalLoosterPoints = roundLoosterPoints(player?.totalLPoints ?? 0)
    const missedGameLoosterPoints = roundLoosterPoints(
      Math.max(0, totalLoosterPoints - gameLoosterPoints),
    )
    const currentLoosterPoints = roundLoosterPoints(totalLoosterPoints - spentLoosterPoints)
    const purchasedEuro = playerPurchases.reduce((sum, purchase) => sum + Number(purchase.priceEuro ?? 0), 0)
    const contributedEuro = prizePoolValueByPlayer.value.get(playerName) ?? 0
    const prizePoolBalance = Math.round((contributedEuro - purchasedEuro) * 100) / 100
    const availableLoosters = loosterCost.value > 0
      ? Math.max(0, Math.floor(currentLoosterPoints / loosterCost.value))
      : 0

    const setCounts = playerLoosters.reduce((counts, purchase) => {
      counts.set(purchase.set, (counts.get(purchase.set) ?? 0) + 1)
      return counts
    }, new Map<string, number>())

    const mostBoughtSet = [...setCounts.entries()]
      .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))[0]?.[0] ?? ''

    const placementCounts = loosterAwardRecords.reduce((counts, record) => {
      const key = `${record.placement}-${record.playerCount}`
      counts.set(key, (counts.get(key) ?? 0) + 1)
      return counts
    }, new Map<string, number>())
    const placementTotals = loosterAwardRecords.reduce((totals, record) => {
      const key = `${record.placement}-${record.playerCount}`
      totals.set(key, roundLoosterPoints((totals.get(key) ?? 0) + record.lPoints))
      return totals
    }, new Map<string, number>())
    const gameLoosterPointsEntries = [...placementCounts.entries()]
      .sort((left, right) => {
        const [leftPlacement, leftPlayerCount] = left[0].split('-').map(Number)
        const [rightPlacement, rightPlayerCount] = right[0].split('-').map(Number)
        return leftPlacement - rightPlacement || leftPlayerCount - rightPlayerCount
      })
      .map(([key, count]) => {
        const [placement, playerCount] = key.split('-').map(Number)
        return {
          label: placementOfPodLabel(placement, playerCount),
          detail: `${count} game${count === 1 ? '' : 's'}`,
          value: fmtLooster(placementTotals.get(key) ?? 0),
        }
      })

    const missedBreakdown = missedLoosterBreakdownByPlayer.value.get(playerName) ?? {
      counts: { 3: 0, 4: 0, 5: 0 },
      total: 0,
    }
    const missedGameLoosterPointsEntries = (Object.entries(missedBreakdown.counts) as [string, number][])
      .filter(([, count]) => count > 0)
      .map(([playerCount, count]) => {
        const numericPlayerCount = Number(playerCount) as 3 | 4 | 5
        const total = roundLoosterPoints(count * getMissedGameLoosterPoints(numericPlayerCount))
        return {
          label: `Missed ${playerCount}-player pod`,
          detail: `${count} game${count === 1 ? '' : 's'}`,
          value: fmtLooster(total),
        }
      })

    return {
      name: playerName,
      availableLoosters,
      currentLoosterPoints,
      gameLoosterPoints,
      gameLoosterPointsEntries,
      spentLoosterPoints,
      boughtLoosters: playerLoosters.length,
      mostBoughtSet,
      missedGameLoosterPoints,
      missedGameLoosterPointsEntries,
      totalLoosterPoints,
      prizePoolBalance,
    }
  }),
)

onMounted(async () => {
  hasMounted.value = true
  await ensureSession()
  await loadPrizePool()
})

async function checkForNewGames() {
  checkingNewGames.value = true
  newGameCheckMessage.value = ''
  try {
    const addedGames = await checkNewGames()
   newGameCheckMessage.value = addedGames > 0
      ? addedGames + ' new game' + (addedGames === 1 ? '' : 's') + ' loaded.'
     : 'No new games found.'
  } catch {
    newGameCheckMessage.value = 'Could not check for new games.'
  } finally {
    checkingNewGames.value = false
  }
}

async function loadPrizePool() {
  try {
    const [purchaseResponse, itemResponse] = await Promise.all([
      $fetch<{ purchases: LoosterPurchaseRecord[] }>('/api/purchases'),
      $fetch<{ items: PrizePoolItemRecord[] }>('/api/prize-pool-items'),
    ])
    purchases.value = purchaseResponse.purchases ?? []
    prizePoolItems.value = itemResponse.items ?? []
    await loadLoosterSetMeta()
  } catch {
    purchases.value = []
    prizePoolItems.value = []
    loosterSetMeta.value = {}
  }
}

function openPrizePoolModal() {
  prizePoolError.value = ''
  if (!prizePoolForm.playerName) prizePoolForm.playerName = prizePoolPlayerOptions.value[0] ?? ''
  prizePoolModalOpen.value = true
}

function closePrizePoolModal() {
  if (savingPrizePoolItem.value) return
  prizePoolModalOpen.value = false
  prizePoolError.value = ''
}

async function submitPrizePoolItem() {
  prizePoolError.value = ''
  savingPrizePoolItem.value = true
  try {
    await $fetch('/api/prize-pool-items', { method: 'POST', body: prizePoolForm })
    prizePoolForm.description = ''
    prizePoolForm.priceEuro = null
    const response = await $fetch<{ items: PrizePoolItemRecord[] }>('/api/prize-pool-items')
    prizePoolItems.value = response.items ?? []
  } catch (error: any) {
    prizePoolError.value = error?.data?.statusMessage ?? 'Could not save the prize-pool item.'
  } finally {
    savingPrizePoolItem.value = false
  }
}

async function deletePrizePoolItem(item: PrizePoolItemRecord) {
  deletingPrizePoolItemId.value = item.id
  prizePoolError.value = ''
  try {
    await $fetch(`/api/prize-pool-items/${encodeURIComponent(item.id)}`, { method: 'DELETE' })
    prizePoolItems.value = prizePoolItems.value.filter((entry) => entry.id !== item.id)
  } catch (error: any) {
    prizePoolError.value = error?.data?.statusMessage ?? 'Could not delete the prize-pool item.'
  } finally {
    deletingPrizePoolItemId.value = ''
  }
}

async function loadLoosterSetMeta() {
  const uniqueSetCodes = [...new Set(
    purchases.value.map((purchase) => purchase.set?.trim()).filter(Boolean),
  )] as string[]

  if (uniqueSetCodes.length === 0) {
    loosterSetMeta.value = {}
    return
  }

  const resolvedSets = await Promise.all(uniqueSetCodes.map(async (setCode) => {
    const set = await fetchSetByCode(setCode)
    return [setCode, set] as const
  }))

  const nextMeta: Record<string, DashboardSetMeta> = {}

  for (const [setCode, set] of resolvedSets) {
    if (!set?.icon_svg_uri || !set?.scryfall_uri) continue

    nextMeta[setCode] = {
      iconUrl: set.icon_svg_uri,
      scryfallUrl: set.scryfall_uri,
    }
  }

  loosterSetMeta.value = nextMeta
}

// ── Most played commander ─────────────────────────────────────────────────────

// function topCommander(playerName: string): string | null {
//   const records = Object.values(gameRecords.value[playerName] ?? {})
//   if (records.length === 0) return null
//   const counts: Record<string, number> = {}
//   for (const r of records) counts[r.commander] = (counts[r.commander] ?? 0) + 1
//   return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
// }

function fmtEuro(value: number) {
  return new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: 'EUR',
  }).format(value)
}

function joinNaturalLanguage(values: string[]) {
  if (values.length === 0) return ''
  if (values.length === 1) return values[0]
  if (values.length === 2) return `${values[0]} and ${values[1]}`
  return `${values.slice(0, -1).join(', ')}, and ${values[values.length - 1]}`
}

function topCommanderByMmr(playerName: string) {
  const records = Object.values(gameRecords.value[playerName] ?? {})
  if (records.length === 0) return null

  const latestByCommander = records.reduce<Record<string, { commander: string; mmr: number; tier: CommanderMMRTier }>>((acc, record) => {
    acc[record.commander] = {
      commander: record.commander,
      mmr: record.commanderMMRAfter,
      tier: getCommanderTierFromMMR(record.commanderMMRAfter),
    }
    return acc
  }, {})

  return Object.values(latestByCommander).sort((left, right) =>
    right.mmr - left.mmr || left.commander.localeCompare(right.commander),
  )[0] ?? null
}

function averageCommanderMmr(playerName: string) {
  const records = Object.values(gameRecords.value[playerName] ?? {})
  const slotReduction = calculateCommanderSlotReduction(records, chronologicalGames.value, settings.value)
  const topCount = Math.max(1, settings.value.playerRating.topCommandersForAverageMmr - slotReduction)
  const minimumGames = Math.max(1, settings.value.playerRating.minimumGamesForAverageCommanderMmr)
  const fallbackMmr = settings.value.playerRating.missingCommanderMmr
  const usePeak = settings.value.playerRating.usePeakCommanderMmrForAverage
  const commanderStats = new Map<string, { games: number, current: number, peak: number }>()

  for (const record of records) {
    const mmr = record.commanderMMRAfter ?? record.commanderMMRBefore ?? 0
    const current = commanderStats.get(record.commander)
    commanderStats.set(record.commander, {
      games: (current?.games ?? 0) + 1,
      current: mmr,
      peak: Math.max(current?.peak ?? mmr, mmr),
    })
  }

  const entries = [...commanderStats.entries()]
    .filter(([, commander]) => commander.games >= minimumGames)
    .map(([commander, stats]) => ({ commander, mmr: usePeak ? stats.peak : stats.current }))
    .sort((left, right) => right.mmr - left.mmr || left.commander.localeCompare(right.commander))
    .slice(0, topCount)
    .map((entry, index) => ({
      key: `commander-${index}-${entry.commander}`,
      label: entry.commander,
      mmr: entry.mmr,
      contribution: entry.mmr / topCount,
      fallback: false,
    }))

  while (entries.length < topCount) {
    const slot = entries.length + 1
    entries.push({
      key: `fallback-${slot}`,
      label: `Missing commander #${slot}`,
      mmr: fallbackMmr,
      contribution: fallbackMmr / topCount,
      fallback: true,
    })
  }

  const result = calculateAverageCommanderMMRScore(
    records,
    settings.value.playerRating.topCommandersForAverageMmr,
    settings.value.playerRating.minimumGamesForAverageCommanderMmr,
    settings.value.playerRating.missingCommanderMmr,
    settings.value.playerRating.usePeakCommanderMmrForAverage,
    slotReduction,
  )
  return {
    value: result.averageCommanderMMR,
    estimated: result.fallbackSlots > 0,
    entries,
    slotCount: topCount,
    mmrSum: entries.reduce((sum, entry) => sum + entry.mmr, 0),
  }
}

// ── Table rows ────────────────────────────────────────────────────────────────

const table = computed(() => {
  const playerSummaries = Object.values(players.value).map((player) => {
    const records = Object.values(gameRecords.value[player.name] ?? {})
    const totalPoints = r3(records.reduce((sum, record) => sum + record.finalPoints, 0))
    const gamesPlayed = records.length
    const baseWins = records.filter((record) => record.placement === 1).length
    const totalLPoints = player.totalLPoints

    return {
      name: player.name,
      totalPoints,
      gamesPlayed,
      baseWins,
      totalLPoints,
    }
  })

  const standingsMap = new Map(standings.value.map((standing) => [standing.name, standing]))

  const rows = playerSummaries.map((player) => {
    const avgPerGame = player.gamesPlayed > 0 ? r3(player.totalPoints / player.gamesPlayed) : 0
    const winRate = player.gamesPlayed > 0 ? Math.round((player.baseWins / player.gamesPlayed) * 100) : 0
    const standing = standingsMap.get(player.name)
    const topCommanderEntry = topCommanderByMmr(player.name)
    const averageCommanderMmrResult = averageCommanderMmr(player.name)
    const averageCommanderMmrValue = averageCommanderMmrResult.value
    const firstGame = chronologicalGames.value.find((game) => Boolean(gameRecords.value[player.name]?.[game.gameId]))
    const firstGameTimestamp = firstGame ? new Date(firstGame.date).getTime() : null
    const firstGameDate = firstGame ? fmtGameDate(firstGame.date) : ''
    const gamesPlayedBySeason = generatedLeagueSeasons.value.map((season) => ({
      index: season.index,
      gamesPlayed: chronologicalGames.value.filter((game) => {
        const timestamp = new Date(game.date).getTime()
        return timestamp >= season.startMs
          && timestamp <= season.endMs
          && Boolean(gameRecords.value[player.name]?.[game.gameId])
      }).length,
    }))
    const participationRate = chronologicalGames.value.length > 0
      ? Math.round((player.gamesPlayed / chronologicalGames.value.length) * 100)
      : 0
    return {
      rank: standing?.rank ?? 0,
      name: player.name,
      totalScore: standing?.totalScore ?? 0,
      playerRating: standing?.playerRating ?? null,
      provisional: standing?.provisional ?? false,
      ratingBreakdown: standing?.ratingBreakdown ?? null,
      totalPoints: player.totalPoints,
      gamesPlayed: player.gamesPlayed,
      gamesPlayedBySeason,
      firstGameTimestamp,
      firstGameDate,
      participationRate,
      winRate,
      avgPerGame,
      averageCommanderMmr: averageCommanderMmrValue,
      averageCommanderMmrEstimated: averageCommanderMmrResult.estimated,
      averageCommanderMmrEntries: averageCommanderMmrResult.entries,
      averageCommanderMmrSlotCount: averageCommanderMmrResult.slotCount,
      averageCommanderMmrSum: averageCommanderMmrResult.mmrSum,
      seasonScores: standing?.seasonScores ?? generatedLeagueSeasons.value.map(() => null),
      topCommander: topCommanderEntry?.commander ?? null,
      topCommanderMmr: topCommanderEntry?.mmr ?? 0,
      topCommanderTier: topCommanderEntry?.tier ?? null,
      topCommanderTierLabel: topCommanderEntry ? commanderMmrTierLabel(topCommanderEntry.tier) : null,
      totalLPoints: player.totalLPoints,
    }
  })

  const simulatedRows = simulationMode.value
    ? rows.map((row) => applyRatingSimulation(row))
    : rows

  const rankedRows = [...simulatedRows]
    .sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank
      return a.name.localeCompare(b.name)
    })

  return rankedRows.sort((a, b) => {
    const direction = sortDirection.value === 'desc' ? -1 : 1
    const delta = getTableSortValue(a, sortKey.value) - getTableSortValue(b, sortKey.value)

    if (delta !== 0) return delta * direction

    return (a.rank - b.rank) * direction
  })
})


const featuredPlayers = computed<FeaturedPlayerCandidate[]>(() => {
  // Prefer players who have a portrait image
  const withImages = getFeaturedPlayers(gameRecords.value, gameOrderMap.value, {
    resolveImageUrl: getPlayerPortrait,
    requireImage: true,
  }, 3)
  if (withImages.length > 0) return withImages

  // Fall back to signal-based without image requirement
  const withoutImages = getFeaturedPlayers(gameRecords.value, gameOrderMap.value, {
    resolveImageUrl: getPlayerPortrait,
    requireImage: false,
  }, 3)
  if (withoutImages.length > 0) return withoutImages

  // Final fallback: current league leader with a generic highlight
  const leader = standings.value[0]
  if (!leader) return []
  return [{
    name: leader.name,
    imageUrl: getPlayerPortrait(leader.name),
    initials: leader.name.slice(0, 2).toUpperCase(),
    title: 'League Leader',
    summary: `${leader.name} sits at the top of the standings, currently leading the league.`,
    reasons: [
      `Ranked #1 with ${leader.gamesPlayed} game${leader.gamesPlayed === 1 ? '' : 's'} played.`,
    ],
    score: 0,
    relevantGameIds: [],
  }]
})

const featuredPlayer = computed<FeaturedPlayerCandidate | null>(() => featuredPlayers.value[0] ?? null)
const honorableMentions = computed(() =>
  featuredPlayers.value
    .slice(1, 3)
    .map((player) => {
      const standing = standings.value.find((entry) => entry.name === player.name)

      return {
        ...player,
        rank: standing ? standings.value.findIndex((entry) => entry.name === player.name) + 1 : null,
        rankLabel: standing ? `League #${standings.value.findIndex((entry) => entry.name === player.name) + 1}` : 'League spotlight',
        gamesPlayed: standing?.gamesPlayed ?? 0,
        winRate: standing?.gamesPlayed ? Math.round((standing.baseWins / standing.gamesPlayed) * 100) : 0,
        avgPerGame: standing?.gamesPlayed ? standing.totalPoints / standing.gamesPlayed : 0,
      }
    }),
)

const spotlightStatTiles = computed<SpotlightStatTile[]>(() => {
  const playerNames = standings.value.map((player) => player.name)

  const buildPodWinTile = (playerCount: 3 | 4 | 5): SpotlightStatTile | null => {
    const entries = playerNames
      .map((playerName) => {
        const records = Object.values(gameRecords.value[playerName] ?? {})
          .filter((record) => record.playerCount === playerCount)
        const wins = records.filter((record) => record.placement === 1).length
        const gamesPlayed = records.length
        const winRate = gamesPlayed > 0 ? wins / gamesPlayed : 0

        return {
          name: playerName,
          wins,
          gamesPlayed,
          winRate,
        }
      })
      .filter((entry) => entry.wins > 0)
      .sort((a, b) => {
        if (b.wins !== a.wins) return b.wins - a.wins
        if (b.winRate !== a.winRate) return b.winRate - a.winRate
        if (a.gamesPlayed !== b.gamesPlayed) return a.gamesPlayed - b.gamesPlayed
        return a.name.localeCompare(b.name)
      })

    const leader = entries[0]
    if (!leader) return null

    return {
      key: `wins-${playerCount}`,
      label: `${playerCount}-Player Winner`,
      name: leader.name,
      value: pct(leader.winRate),
      detail: `${leader.wins} win${leader.wins === 1 ? '' : 's'} in ${leader.gamesPlayed} pod${leader.gamesPlayed === 1 ? '' : 's'}`,
      imageUrl: getPlayerPortrait(leader.name),
      initials: leader.name.slice(0, 2).toUpperCase(),
    }
  }

  const buildPlacementRateTile = (
    key: string,
    label: string,
    predicate: (placement: number, playerCount: number) => boolean,
  ): SpotlightStatTile | null => {
    const entries = playerNames
      .map((playerName) => {
        const records = Object.values(gameRecords.value[playerName] ?? {})
        const matches = records.filter((record) => predicate(record.placement, record.playerCount)).length
        const gamesPlayed = records.length
        const rate = gamesPlayed > 0 ? matches / gamesPlayed : 0

        return {
          name: playerName,
          matches,
          gamesPlayed,
          rate,
        }
      })
      .filter((entry) => entry.matches > 0)
      .sort((a, b) => {
        if (b.rate !== a.rate) return b.rate - a.rate
        if (b.matches !== a.matches) return b.matches - a.matches
        if (a.gamesPlayed !== b.gamesPlayed) return a.gamesPlayed - b.gamesPlayed
        return a.name.localeCompare(b.name)
      })

    const leader = entries[0]
    if (!leader) return null

    return {
      key,
      label,
      name: leader.name,
      value: pct(leader.rate),
      detail: `${leader.matches} of ${leader.gamesPlayed} game${leader.gamesPlayed === 1 ? '' : 's'}`,
      imageUrl: getPlayerPortrait(leader.name),
      initials: leader.name.slice(0, 2).toUpperCase(),
    }
  }

  return [
    buildPodWinTile(4),
    buildPodWinTile(5),
    buildPodWinTile(3),
    buildPlacementRateTile('second-place', 'Most 2nd Place', (placement) => placement === 2),
    buildPlacementRateTile('last-place', 'Most Last Place', (placement, playerCount) => placement === playerCount),
  ].filter((tile): tile is SpotlightStatTile => tile !== null)
})

function r3(n: number): number { return Math.round(n * 1000) / 1000 }

function simulatedAverageCommanderMmr(row: { name: string, averageCommanderMmr: number }) {
  return simulatedAverageCommanderMmrs[row.name] ?? row.averageCommanderMmr
}

function simulatedWinRate(row: { name: string, winRate: number }) {
  return simulatedWinRates[row.name] ?? row.winRate
}

function setSimulatedAverageCommanderMmr(playerName: string, value: number) {
  if (Number.isFinite(value)) simulatedAverageCommanderMmrs[playerName] = value
}

function setSimulatedWinRate(playerName: string, value: number) {
  if (Number.isFinite(value)) simulatedWinRates[playerName] = Math.max(0, Math.min(100, value))
}

function resetSimulation() {
  for (const name of Object.keys(simulatedAverageCommanderMmrs)) delete simulatedAverageCommanderMmrs[name]
  for (const name of Object.keys(simulatedWinRates)) delete simulatedWinRates[name]
}

function applyRatingSimulation<T extends { name: string, averageCommanderMmr: number, winRate: number, gamesPlayed: number, totalScore: number, playerRating: number | null, ratingBreakdown: Record<string, RatingBreakdownEntry> | null }>(row: T) {
  const simulatedMmr = simulatedAverageCommanderMmr(row)
  const simulatedWinRateValue = simulatedWinRate(row)
  if ((simulatedMmr === row.averageCommanderMmr && simulatedWinRateValue === row.winRate) || !row.ratingBreakdown) return row

  const breakdown = structuredClone(row.ratingBreakdown) as Record<string, RatingBreakdownEntry>
  const factor = breakdown.averageCommanderMMR
  if (!factor) return row

  factor.rawValue = simulatedMmr
  factor.normalizedScore = Math.max(0, Math.min(100, ((simulatedMmr - 1000) / 1600) * 100))
  factor.weightedContribution = factor.normalizedScore * factor.weight
  const winRateFactor = breakdown.winRate
  if (winRateFactor) {
    winRateFactor.rawValue = simulatedWinRateValue / 100
    winRateFactor.normalizedScore = Math.max(0, Math.min(100, (winRateFactor.rawValue / 0.45) * 100))
    winRateFactor.weightedContribution = winRateFactor.normalizedScore * winRateFactor.weight
  }
  const totalWeight = Object.values(breakdown).reduce((sum, entry) => sum + entry.weight, 0) || 1
  const weightedScore = Object.values(breakdown).reduce((sum, entry) => sum + entry.weightedContribution, 0) / totalWeight
  const confidence = Math.max(0.45, Math.min(1, row.gamesPlayed / 12))
  const rating = settings.value.playerRating.minRating
    + (Math.max(0, Math.min(100, weightedScore * confidence)) / 100)
      * (settings.value.playerRating.maxRating - settings.value.playerRating.minRating)

  return {
    ...row,
    averageCommanderMmr: simulatedMmr,
    winRate: simulatedWinRateValue,
    totalScore: rating,
    playerRating: rating,
    ratingBreakdown: breakdown,
  }
}

// ── Performance timeline chart ────────────────────────────────────────────────

const PERF_CHART_LAMBDA = 0.1
const PERF_CHART_COLORS = [
  '#e3c47a', '#6fa3b8', '#34d399', '#d4533f',
  '#9c7bb0', '#d08a2e', '#5eead4', '#b5485e',
  '#c98a5a', '#8f9a5b',
]

function computeWeightedScore(records: PlayerGameRecord[]): number {
  if (records.length === 0) return 0
  let weightedSum = 0
  let totalWeight = 0
  for (let i = 0; i < records.length; i++) {
    const age = records.length - 1 - i
    const weight = Math.exp(-PERF_CHART_LAMBDA * age)
    weightedSum += weight * records[i].finalPoints
    totalWeight += weight
  }
  return totalWeight > 0 ? r3(weightedSum / totalWeight) : 0
}

type DashboardChart = 'performance' | 'total' | 'participation' | 'averageCommanderMmr'
const activeChart = ref<DashboardChart>('total')
const chartOptions = computed<Array<{ key: DashboardChart, label: string }>>(() => [
  { key: 'total', label: secondaryChartLabel.value },
  { key: 'performance', label: 'Performance' },
  { key: 'participation', label: 'Participation' },
  { key: 'averageCommanderMmr', label: 'Avg Commander MMR' }
])

// Called for every chart point; one shared formatter avoids building a new one per call.
const gameDateFormatter = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' })

function fmtGameDate(date: string | Date) {
  const timestamp = new Date(date).getTime()
  return Number.isNaN(timestamp) ? 'Invalid Date' : gameDateFormatter.format(timestamp)
}

function startOfWeekKey(date: string | Date) {
  const parsed = new Date(date)
  if (Number.isNaN(parsed.getTime())) return 'unknown'
  const normalized = new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()))
  const day = normalized.getUTCDay()
  const diff = day === 0 ? -6 : 1 - day
  normalized.setUTCDate(normalized.getUTCDate() + diff)
  return normalized.toISOString().slice(0, 10)
}

function fmtWeekLabel(weekKey: string) {
  const parsed = new Date(`${weekKey}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return weekKey
  return `Week of ${parsed.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' })}`
}

function getSelectedChartSeason() {
  if (selectedChartSeason.value === 'all') return null
  return chartSeasonOptions.value.find((season) => season.index === selectedChartSeason.value) ?? null
}

const seasonFilteredGames = computed(() => {
  const selectedSeason = getSelectedChartSeason()
  if (!selectedSeason) return chronologicalGames.value
  return chronologicalGames.value.filter((game) => {
    const gameMs = new Date(game.date).getTime()
    return Number.isFinite(gameMs) && gameMs >= selectedSeason.startMs && gameMs <= selectedSeason.endMs
  })
})

const seasonFilteredGameIds = computed(() => seasonFilteredGames.value.map((game) => game.gameId))
const chronologicalGameIds = computed(() => chronologicalGames.value.map((game) => game.gameId))

function buildPerformanceChartData(games: typeof chronologicalGames.value): { labels: string[], series: PerformancePlayerSeries[] } {
  if (games.length === 0) return { labels: [], series: [] }

  const labels = games.map((game) => fmtGameDate(game.date))
  const playerNames = standings.value.map((s) => s.name)

  const series: PerformancePlayerSeries[] = playerNames
    .map((playerName, index) => {
      const accumulated: PlayerGameRecord[] = []
      const data: (number | null)[] = []

      for (const game of games) {
        const record = gameRecords.value[playerName]?.[game.gameId]
        if (record) {
          accumulated.push(record)
          data.push(toDisplayPoints(computeWeightedScore(accumulated)))
        } else {
          data.push(null)
        }
      }

      return {
        name: playerName,
        color: PERF_CHART_COLORS[index % PERF_CHART_COLORS.length],
        data,
      }
    })
    .filter((s) => s.data.some((v) => v !== null))

  return { labels, series }
}

const fullPerformanceChartData = computed<{ labels: string[], series: PerformancePlayerSeries[] }>(() =>
  buildPerformanceChartData(chronologicalGames.value),
)

const activePerformanceChartData = computed<{ labels: string[], series: PerformancePlayerSeries[] }>(() =>
  buildPerformanceChartData(seasonFilteredGames.value),
)

const scoreChartData = computed<{ labels: string[], series: PerformancePlayerSeries[] }>(() => {
  const games = seasonFilteredGames.value
  if (games.length === 0) return { labels: [], series: [] }

  const labels = games.map((game) => fmtGameDate(game.date))
  const playerNames = standings.value.map((s) => s.name)

  {
    const partialRecordMap: Record<string, Record<string, PlayerGameRecord>> = Object.fromEntries(
      playerNames.map((playerName) => [playerName, {}]),
    )
    const partialGames: typeof games = []
    const dataByPlayer = Object.fromEntries(
      playerNames.map((playerName) => [playerName, [] as number[]]),
    ) as Record<string, number[]>

    for (const game of games) {
      partialGames.push(game)

      for (const playerName of playerNames) {
        const record = gameRecords.value[playerName]?.[game.gameId]
        if (record) partialRecordMap[playerName][game.gameId] = record
      }

      const partialPlayers = Object.fromEntries(
        playerNames.map((playerName) => {
          const records = Object.values(partialRecordMap[playerName] ?? {})
          return [playerName, {
            name: playerName,
            gamesPlayed: records.length,
            baseWins: records.filter((record) => record.placement === 1).length,
            totalPoints: r3(records.reduce((sum, record) => sum + record.finalPoints, 0)),
          }]
        }),
      )

      // One batched rating pass per game (shared lookups, rating value only).
      const ratings = calculatePlayerRatingValues(partialPlayers, partialRecordMap, partialGames, settings.value)
      for (const playerName of playerNames) {
        dataByPlayer[playerName].push(ratings[playerName] ?? 0)
      }
    }

    const series: PerformancePlayerSeries[] = playerNames
      .map((playerName, index) => ({
        name: playerName,
        color: PERF_CHART_COLORS[index % PERF_CHART_COLORS.length],
        data: dataByPlayer[playerName],
      }))
      .filter((entry) => entry.data.some((value) => value > 0))

    return { labels, series }
  }
})

const participationChartData = computed<{ labels: string[], series: PerformancePlayerSeries[] }>(() => {
  const games = seasonFilteredGames.value
  if (games.length === 0) return { labels: [], series: [] }

  const weekKeys = Array.from(new Set(games.map((game) => startOfWeekKey(game.date))))
  const labels = weekKeys.map((weekKey) => fmtWeekLabel(weekKey))
  const playerNames = standings.value.map((s) => s.name)

  const series: PerformancePlayerSeries[] = playerNames
    .map((playerName, index) => {
      const weeklyCounts = new Map<string, number>()
      for (const game of games) {
        const record = gameRecords.value[playerName]?.[game.gameId]
        if (!record) continue
        const weekKey = startOfWeekKey(game.date)
        weeklyCounts.set(weekKey, (weeklyCounts.get(weekKey) ?? 0) + 1)
      }

      const data = weekKeys.map((weekKey) => weeklyCounts.get(weekKey) ?? 0)
      return {
        name: playerName,
        color: PERF_CHART_COLORS[index % PERF_CHART_COLORS.length],
        data,
      }
    })
    .filter((entry) => entry.data.some((value) => value > 0))

  return { labels, series }
})

function averageGamesPerWeekSinceFirstGame(playerName: string): number | null {
  const playedGames = chronologicalGames.value.filter((game) => gameRecords.value[playerName]?.[game.gameId])
  if (playedGames.length === 0) return null

  const firstWeek = new Date(`${startOfWeekKey(playedGames[0].date)}T00:00:00Z`)
  const latestWeek = new Date(`${startOfWeekKey(chronologicalGames.value.at(-1)?.date ?? '')}T00:00:00Z`)
  const elapsedWeeks = Math.floor((latestWeek.getTime() - firstWeek.getTime()) / (7 * 24 * 60 * 60 * 1000)) + 1

  return elapsedWeeks > 0 ? playedGames.length / elapsedWeeks : null
}

const averageCommanderMmrChartData = computed<{ labels: string[], series: PerformancePlayerSeries[] }>(() => {
  const games = seasonFilteredGames.value
  if (games.length === 0) return { labels: [], series: [] }

  const initialCommanderMmr = getInitialCommanderMMR()
  const labels = games.map((game) => fmtGameDate(game.date))
  const playerNames = standings.value.map((s) => s.name)
  const partialRecordMap: Record<string, Record<string, PlayerGameRecord>> = Object.fromEntries(
    playerNames.map((playerName) => [playerName, {}]),
  )
  const dataByPlayer = Object.fromEntries(
    playerNames.map((playerName) => [playerName, [] as number[]]),
  ) as Record<string, number[]>

  for (const game of games) {
    for (const playerName of playerNames) {
      const record = gameRecords.value[playerName]?.[game.gameId]
      if (record) partialRecordMap[playerName][game.gameId] = record
    }

    for (const playerName of playerNames) {
      const records = Object.values(partialRecordMap[playerName] ?? {})
      const averageMmr = records.length > 0
        ? calculateAverageCommanderMMRScore(
            records,
            settings.value.playerRating.topCommandersForAverageMmr,
            settings.value.playerRating.minimumGamesForAverageCommanderMmr,
            settings.value.playerRating.missingCommanderMmr,
            settings.value.playerRating.usePeakCommanderMmrForAverage,
            calculateCommanderSlotReduction(records, games, settings.value),
          ).averageCommanderMMR
        : initialCommanderMmr
      dataByPlayer[playerName].push(averageMmr)
    }
  }

  const series: PerformancePlayerSeries[] = playerNames
    .map((playerName, index) => ({
      name: playerName,
      color: PERF_CHART_COLORS[index % PERF_CHART_COLORS.length],
      data: dataByPlayer[playerName],
    }))
    .filter((entry) => entry.data.some((value) => value > 0))

  return { labels, series }
})

const commanderMmrChartData = computed<{ labels: string[], series: PerformancePlayerSeries[] }>(() => {
  const games = chronologicalGames.value
  if (games.length === 0) return { labels: [], series: [] }

  const labels = games.map((game) => fmtGameDate(game.date))
  const latestCommanderMmr = new Map<string, number>()
  const lastPlayedGameIndexByCommander = new Map<string, number>()

  for (const [gameIndex, game] of games.entries()) {
    const aggregateMap = getCommanderMmrAggregateForGame(game.gameId)

    for (const [commanderName, aggregate] of aggregateMap.entries()) {
      latestCommanderMmr.set(commanderName, aggregate.before + aggregate.delta)
      lastPlayedGameIndexByCommander.set(commanderName, gameIndex)
    }
  }

  const commanderNames = [...latestCommanderMmr.entries()]
    .sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1]
      return a[0].localeCompare(b[0])
    })
    .map(([commanderName]) => commanderName)

  const currentMmrByCommander = new Map<string, number>()
  const seenCommanders = new Set<string>()
  const seriesData = new Map<string, (number | null)[]>(
    commanderNames.map((commanderName) => [commanderName, []]),
  )

  for (const [gameIndex, game] of games.entries()) {
    const aggregateMap = getCommanderMmrAggregateForGame(game.gameId)

    for (const [commanderName, aggregate] of aggregateMap.entries()) {
      currentMmrByCommander.set(commanderName, aggregate.before + aggregate.delta)
      seenCommanders.add(commanderName)
    }

    for (const commanderName of commanderNames) {
      const series = seriesData.get(commanderName)
      if (!series) continue
      const lastPlayedGameIndex = lastPlayedGameIndexByCommander.get(commanderName) ?? -1
      series.push(
        seenCommanders.has(commanderName) && gameIndex <= lastPlayedGameIndex
          ? currentMmrByCommander.get(commanderName) ?? null
          : null,
      )
    }
  }

  const series: PerformancePlayerSeries[] = commanderNames
    .map((commanderName, index) => ({
      name: commanderName,
      color: getCommanderChartColor(index, commanderNames.length),
      data: seriesData.get(commanderName) ?? [],
    }))
    .filter((entry) => entry.data.some((value) => typeof value === 'number'))

  return { labels, series }
})

const commanderHiddenPlayers = ref<Set<string>>(new Set())

const commandersByPlayer = computed(() => {
  const map = new Map<string, Set<string>>()
  for (const [playerName, records] of Object.entries(gameRecords.value)) {
    const commanders = new Set<string>()
    for (const record of Object.values(records)) {
      commanders.add(record.commander)
    }
    map.set(playerName, commanders)
  }
  return map
})

const filteredCommanderMmrSeries = computed(() => {
  const { series } = commanderMmrChartData.value
  if (commanderHiddenPlayers.value.size === 0) return series
  const visibleCommanders = new Set<string>()
  for (const [playerName, commanders] of commandersByPlayer.value.entries()) {
    if (!commanderHiddenPlayers.value.has(playerName)) {
      for (const commander of commanders) visibleCommanders.add(commander)
    }
  }
  return series.filter((s) => visibleCommanders.has(s.name))
})

function toggleCommanderPlayer(playerName: string) {
  const next = new Set(commanderHiddenPlayers.value)
  if (next.has(playerName)) next.delete(playerName)
  else next.add(playerName)
  commanderHiddenPlayers.value = next
}

const currentChartStandings = computed<ChartStandingRow[]>(() => {
  const chartData = activeChart.value === 'performance'
    ? activePerformanceChartData.value
    : activeChart.value === 'total'
      ? scoreChartData.value
      : activeChart.value === 'participation'
        ? participationChartData.value
        : averageCommanderMmrChartData.value

  const standingOrder = new Map(
    standings.value.map((player, index) => [player.name, index]),
  )

  return chartData.series
    .map((series) => {
      const points = activeChart.value === 'participation'
        ? averageGamesPerWeekSinceFirstGame(series.name)
        : [...series.data].reverse().find((value): value is number => typeof value === 'number')
      return points === null || points === undefined
        ? null
        : {
            name: series.name,
            points,
            pointsTitle: activeChart.value === 'participation'
              ? 'Average games per week, from the player’s first recorded game onward.'
              : undefined,
            imageUrl: getPlayerPortrait(series.name),
            initials: series.name.slice(0, 2).toUpperCase(),
          }
    })
    .filter((player): player is Omit<ChartStandingRow, 'rank'> => player !== null)
    .sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points
      const aStanding = standingOrder.get(a.name) ?? Number.MAX_SAFE_INTEGER
      const bStanding = standingOrder.get(b.name) ?? Number.MAX_SAFE_INTEGER
      if (aStanding !== bStanding) return aStanding - bStanding
      return a.name.localeCompare(b.name)
    })
    .map((player, index) => ({
      rank: index + 1,
      ...player,
    }))
})

function getPlayerPortrait(playerName: string) {
  return playerPortraits[playerName.toLowerCase()] ?? ''
}

function getCommanderMmrAggregateForGame(gameId: string) {
  const aggregateMap = new Map<string, { before: number, delta: number }>()

  for (const playerName of Object.keys(gameRecords.value)) {
    const record = gameRecords.value[playerName]?.[gameId]
    if (!record?.commander) continue

    const existing = aggregateMap.get(record.commander)
    if (existing) {
      existing.before = Math.min(existing.before, record.commanderMMRBefore)
      existing.delta += record.commanderMMRDelta
    } else {
      aggregateMap.set(record.commander, {
        before: record.commanderMMRBefore,
        delta: record.commanderMMRDelta,
      })
    }
  }

  return aggregateMap
}

function getCommanderChartColor(index: number, total: number) {
  const hue = Math.round((index / Math.max(total, 1)) * 360)
  return `hsl(${hue} 78% 64%)`
}

function toggleSort(key: SortKey) {
  if (sortKey.value === key) {
    sortDirection.value = sortDirection.value === 'desc' ? 'asc' : 'desc'
    return
  }

  sortKey.value = key
  sortDirection.value = 'desc'
}

function seasonSortKey(index: number): SortKey {
  return `season:${index}`
}

function getTableSortValue(row: { seasonScores?: Array<number | null>, [key: string]: any }, key: SortKey) {
  if (key.startsWith('season:')) {
    const seasonIndex = Number(key.slice('season:'.length))
    return row.seasonScores?.[seasonIndex] ?? Number.NEGATIVE_INFINITY
  }
  return row[key] ?? 0
}

function sortIndicator(key: SortKey) {
  if (sortKey.value !== key) return '↕'
  return sortDirection.value === 'desc' ? '↓' : '↑'
}

function commanderMmrTierLabel(tier: CommanderMMRTier) {
  return tier.charAt(0).toUpperCase() + tier.slice(1)
}


function rankTone(rank: number): 'gold' | 'silver' | 'bronze' | 'default' {
  return rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : 'default'
}

function fmt(n: number | null | undefined): string {
  if (typeof n !== 'number' || Number.isNaN(n)) return '0'
  if (n === 0) return '0'
  return n % 1 === 0 ? String(n) : n.toFixed(3).replace(/\.?0+$/, '')
}

function formatSeasonDate(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

function formatSeasonScoreCell(score: number | null, season: { startMs: number, startDate: string }) {
  if (season.startMs > Date.now()) return formatSeasonDate(season.startDate)
  return score === null ? '-' : formatAveragePoints(score)
}

function fmtLooster(n: number | null | undefined): string {
  return formatLoosterPoints(Math.round(typeof n === 'number' && !Number.isNaN(n) ? n : 0))
}

function fmtLoosterOneDecimal(n: number | null | undefined): string {
  return fmtLooster(n)
}

function placementLabel(placement: number): string {
  const suffix = placement === 1 ? 'st' : placement === 2 ? 'nd' : placement === 3 ? 'rd' : 'th'
  return `${placement}${suffix} place`
}

function placementOfPodLabel(placement: number, playerCount: number): string {
  const suffix = placement === 1 ? 'st' : placement === 2 ? 'nd' : placement === 3 ? 'rd' : 'th'
  return `${placement}${suffix} of ${playerCount}`
}

function pct(n: number): string {
  return `${(n * 100).toFixed(1).replace(/\.0$/, '')}%`
}

// ── Commander tooltip ─────────────────────────────────────────────────────────

const OFFSET_X = 16
const OFFSET_Y = 16

const hover = reactive({ visible: false, playerName: '', commanderName: '', x: 0, y: 0 })
const loosterHover = reactive({
  visible: false,
  playerName: '',
  title: '',
  totalLabel: '',
  totalValue: '',
  entries: [] as LoosterTooltipEntry[],
  x: 0,
  y: 0,
})

function calcPosition(e: MouseEvent) {
  let x = e.clientX + OFFSET_X
  let y = e.clientY + OFFSET_Y
  if (x + 240 > window.innerWidth) x = e.clientX - 240 - OFFSET_X
  if (y + 380 > window.innerHeight) y = e.clientY - 380 - OFFSET_Y
  return { x: x + window.scrollX, y: y + window.scrollY }
}

// ── Game point modal ─────────────────────────────────────────────────────────

const openGameModalId = ref<string | null>(null)

function openGameModal(gameId: string) {
  openGameModalId.value = gameId
}

function closeGameModal() {
  openGameModalId.value = null
}

function gameChipLabel(gameId: string) {
  const game = chronologicalGames.value.find((entry) => entry.gameId === gameId)
  return game ? fmtGameDate(game.date) : gameId
}

function onCommanderEnter(playerName: string, commanderName: string, e: MouseEvent) {
  hover.playerName = playerName
  hover.commanderName = commanderName
  hover.visible = true
  const pos = calcPosition(e)
  hover.x = pos.x
  hover.y = pos.y
}

function onMouseMove(e: MouseEvent) {
  if (catchupHover.visible) {
    const pos = calcCatchupPosition(e)
    catchupHover.x = pos.x
    catchupHover.y = pos.y
  }
  if (hover.visible) {
    const pos = calcPosition(e)
    hover.x = pos.x
    hover.y = pos.y
  }
  if (loosterHover.visible) {
    const pos = calcMultPosition(e)
    loosterHover.x = pos.x
    loosterHover.y = pos.y
  }
  if (ratingHover.visible) {
    const pos = calcRatingPosition(e)
    ratingHover.x = pos.x
    ratingHover.y = pos.y
  }
  if (participationHover.visible) {
    const pos = calcMultPosition(e)
    participationHover.x = pos.x
    participationHover.y = pos.y
  }
  if (averageCommanderMmrHover.visible) {
    const pos = calcMultPosition(e)
    averageCommanderMmrHover.x = pos.x
    averageCommanderMmrHover.y = pos.y
  }
  if (seasonGamesHover.visible) {
    const pos = calcMultPosition(e)
    seasonGamesHover.x = pos.x
    seasonGamesHover.y = pos.y
  }
}

function onCommanderLeave() {
  hover.visible = false
}

function onLoosterEnter(row: LoosterTableRow, mode: 'games' | 'missed', e: MouseEvent) {
  loosterHover.playerName = row.name
  loosterHover.title = mode === 'games' ? 'L-Points Over Games' : 'L-Points Over Missed Games'
  loosterHover.totalLabel = mode === 'games' ? 'earned in played games' : 'earned from missed games'
  loosterHover.totalValue = mode === 'games'
    ? fmtLooster(row.gameLoosterPoints)
    : fmtLooster(row.missedGameLoosterPoints)
  loosterHover.entries = mode === 'games'
    ? row.gameLoosterPointsEntries
    : row.missedGameLoosterPointsEntries
  loosterHover.visible = true
  const pos = calcMultPosition(e)
  loosterHover.x = pos.x
  loosterHover.y = pos.y
}

function onLoosterLeave() {
  loosterHover.visible = false
  loosterHover.entries = []
}

const ratingHover = reactive<{
  visible: boolean
  playerName: string
  provisional: boolean
  gamesPlayed: number
  breakdown: Record<PlayerRatingBreakdownKey, RatingBreakdownEntry> | null
  x: number
  y: number
}>({
  visible: false,
  playerName: '',
  provisional: false,
  gamesPlayed: 0,
  breakdown: null,
  x: 0,
  y: 0,
})

const ratingSidebarOpen = ref(false)
const ratingSidebarPlayer = ref('')
const ratingSidebarComparePlayer = ref('')
const detailSidebarMode = ref<'rating' | 'compare'>('rating')

function calcRatingPosition(e: MouseEvent) {
  let x = e.clientX + OFFSET_X
  let y = e.clientY + OFFSET_Y
  if (x + 420 > window.innerWidth) x = e.clientX - 420 - OFFSET_X
  if (y + 360 > window.innerHeight) y = e.clientY - 360 - OFFSET_Y
  return { x: x + window.scrollX, y: y + window.scrollY }
}

function onRatingEnter(row: { name: string, provisional?: boolean, gamesPlayed: number, ratingBreakdown?: any }, e: MouseEvent) {
  ratingHover.playerName = row.name
  ratingHover.provisional = Boolean(row.provisional)
  ratingHover.gamesPlayed = row.gamesPlayed
  ratingHover.breakdown = row.ratingBreakdown ?? null
  ratingHover.visible = true
  const pos = calcRatingPosition(e)
  ratingHover.x = pos.x
  ratingHover.y = pos.y
}

function onRatingLeave() {
  ratingHover.visible = false
}

function seasonGamesPlayed(
  row: { gamesPlayedBySeason?: Array<{ index: number, gamesPlayed: number }> },
  seasonIndex: number,
) {
  return row.gamesPlayedBySeason?.find((season) => season.index === seasonIndex)?.gamesPlayed ?? 0
}

function isPreJoinSeason(
  row: { firstGameTimestamp?: number | null },
  season: { endMs: number },
) {
  return typeof row.firstGameTimestamp === 'number'
    && Number.isFinite(row.firstGameTimestamp)
    && season.endMs < row.firstGameTimestamp
}

const seasonGamesHover = reactive({
  visible: false,
  playerName: '',
  seasonLabel: '',
  gamesPlayed: 0,
  preJoin: false,
  joinDate: '',
  x: 0,
  y: 0,
})

function onSeasonGamesEnter(
  row: { name: string, firstGameTimestamp?: number | null, firstGameDate?: string, gamesPlayedBySeason?: Array<{ index: number, gamesPlayed: number }> },
  season: { index: number, label: string, startMs: number, endMs: number },
  e: MouseEvent,
) {
  const gamesPlayed = seasonGamesPlayed(row, season.index)
  if (season.startMs > Date.now() || gamesPlayed >= 10) return
  seasonGamesHover.playerName = row.name
  seasonGamesHover.seasonLabel = season.label
  seasonGamesHover.gamesPlayed = gamesPlayed
  seasonGamesHover.preJoin = isPreJoinSeason(row, season)
  seasonGamesHover.joinDate = row.firstGameDate ?? ''
  seasonGamesHover.visible = true
  const pos = calcMultPosition(e)
  seasonGamesHover.x = pos.x
  seasonGamesHover.y = pos.y
}

function onSeasonGamesLeave() {
  seasonGamesHover.visible = false
}

type ParticipationSeasonHover = {
  index: number
  label: string
  dateRange: string
  gamesPlayed: number
  status: 'qualified' | 'active-insufficient' | 'missed'
}

const participationHover = reactive({
  visible: false,
  playerName: '',
  gamesPlayed: 0,
  seasons: [] as ParticipationSeasonHover[],
  x: 0,
  y: 0,
})

function onParticipationEnter(
  row: { name: string, gamesPlayed: number, gamesPlayedBySeason?: Array<{ index: number, gamesPlayed: number }> },
  e: MouseEvent,
) {
  const counts = new Map((row.gamesPlayedBySeason ?? []).map((season) => [season.index, season.gamesPlayed]))
  participationHover.playerName = row.name
  participationHover.gamesPlayed = row.gamesPlayed
  const now = Date.now()
  participationHover.seasons = chartSeasonOptions.value.map<ParticipationSeasonHover>((season) => ({
    index: season.index,
    label: season.label,
    dateRange: `${formatSeasonDate(season.startDate)} – ${formatSeasonDate(season.endDate)}`,
    gamesPlayed: counts.get(season.index) ?? 0,
    status: (counts.get(season.index) ?? 0) >= 10
      ? 'qualified'
      : season.endMs < now
        ? 'missed'
        : 'active-insufficient',
  }))
  participationHover.visible = true
  const pos = calcMultPosition(e)
  participationHover.x = pos.x
  participationHover.y = pos.y
}

function onParticipationLeave() {
  participationHover.visible = false
}

type AverageCommanderMmrHoverEntry = {
  key: string
  label: string
  mmr: number
  contribution: number
  fallback: boolean
}

const averageCommanderMmrHover = reactive({
  visible: false,
  playerName: '',
  average: 0,
  estimated: false,
  slotCount: 1,
  mmrSum: 0,
  entries: [] as AverageCommanderMmrHoverEntry[],
  x: 0,
  y: 0,
})

function onAverageCommanderMmrEnter(row: {
  name: string
  averageCommanderMmr: number
  averageCommanderMmrEstimated: boolean
  averageCommanderMmrSlotCount: number
  averageCommanderMmrSum: number
  averageCommanderMmrEntries: AverageCommanderMmrHoverEntry[]
}, e: MouseEvent) {
  averageCommanderMmrHover.playerName = row.name
  averageCommanderMmrHover.average = row.averageCommanderMmr
  averageCommanderMmrHover.estimated = row.averageCommanderMmrEstimated
  averageCommanderMmrHover.slotCount = row.averageCommanderMmrSlotCount
  averageCommanderMmrHover.mmrSum = row.averageCommanderMmrSum
  averageCommanderMmrHover.entries = row.averageCommanderMmrEntries
  averageCommanderMmrHover.visible = true
  const pos = calcMultPosition(e)
  averageCommanderMmrHover.x = pos.x
  averageCommanderMmrHover.y = pos.y
}

function onAverageCommanderMmrLeave() {
  averageCommanderMmrHover.visible = false
}

function openRatingSidebar(playerName: string) {
  detailSidebarMode.value = 'rating'
  ratingSidebarPlayer.value = playerName
  ratingSidebarComparePlayer.value = ''
  ratingSidebarOpen.value = true
}

function openCompareSidebar(targetPlayerName: string, comparePlayerName: string) {
  detailSidebarMode.value = 'compare'
  ratingSidebarPlayer.value = targetPlayerName
  ratingSidebarComparePlayer.value = comparePlayerName
  ratingSidebarOpen.value = true
}

type CatchupRow = {
  name: string
  totalScore: number
  gamesPlayed: number
  ratingBreakdown?: Record<PlayerRatingBreakdownKey, RatingBreakdownEntry> | null
}

type PlayerRatingComparisonEntry = {
  key: PlayerRatingBreakdownKey
  label: string
  delta: number
  note: string
}

const dashboardRatingFactorRows: Array<{
  key: PlayerRatingBreakdownKey
  label: string
}> = [
  { key: 'recentPerformance', label: 'Recent' },
  { key: 'allTimePerformance', label: 'All-time' },
  { key: 'seasonPoints', label: 'Season points' },
  { key: 'winRate', label: 'Win rate' },
  { key: 'commanderMMRContext', label: 'Finishes vs stronger commanders' },
  { key: 'averageCommanderMMR', label: 'Average commander MMR' },
  { key: 'activityPoints', label: 'Activity' },
  { key: 'clutch', label: 'Finishes vs stronger players' },
  { key: 'commanderDiversity', label: 'Diversity' },
]

const ratingFactorColors = RATING_FACTOR_COLORS

function dashboardRatingFactorWeight(key: PlayerRatingBreakdownKey) {
  return key === 'activityPoints'
    ? settings.value.playerRating.weights.commanderPoints ?? 0
    : settings.value.playerRating.weights[key] ?? 0
}

const enabledDashboardRatingFactorRows = computed(() =>
  dashboardRatingFactorRows.filter((entry) => dashboardRatingFactorWeight(entry.key) > 0),
)

const ratingHoverRows = computed(() => {
  const breakdown = ratingHover.breakdown
  if (!breakdown) return []

  const totalFactorWeight = Object.values(settings.value.playerRating.weights)
    .reduce((sum, weight) => sum + weight, 0) || 1
  const confidenceMultiplier = Math.min(1, Math.max(0.45, ratingHover.gamesPlayed / 12))
  const ratingSpan = Math.max(0, settings.value.playerRating.maxRating - settings.value.playerRating.minRating)

  return enabledDashboardRatingFactorRows.value
    .map((entry) => ({
      ...entry,
      color: ratingFactorColors[entry.key],
      value: r3(
        ((breakdown[entry.key]?.weightedContribution ?? 0) / totalFactorWeight)
        * confidenceMultiplier
        / 100
        * ratingSpan,
      ),
      maxValue: r3((dashboardRatingFactorWeight(entry.key) / totalFactorWeight) * ratingSpan),
    }))
    .sort((left, right) => right.maxValue - left.maxValue || left.label.localeCompare(right.label))
})

const ratingHoverTotal = computed(() => r3(
  ratingHoverRows.value.reduce((sum, entry) => sum + entry.value, 0),
))

const ratingHoverPieBackground = computed(() => {
  if (ratingHoverTotal.value <= 0) return 'rgba(255, 255, 255, 0.08)'

  let currentAngle = 0
  const segments = ratingHoverRows.value.map((entry) => {
    const startAngle = currentAngle
    const segmentAngle = (entry.value / ratingHoverTotal.value) * 360
    const gapAngle = Math.min(3.5, segmentAngle * 0.38)
    const endAngle = startAngle + Math.max(0, segmentAngle - gapAngle)
    currentAngle += segmentAngle
    return `${entry.color} ${startAngle}deg ${endAngle}deg, rgba(12, 10, 9, 0.98) ${endAngle}deg ${currentAngle}deg`
  })
  return `conic-gradient(${segments.join(', ')})`
})

type CatchupHoverData = {
  visible: boolean
  x: number
  y: number
  targetName: string
  viewerName: string
  targetRating: number
  viewerRating: number
  summary: string
  strongerFactors: PlayerRatingComparisonEntry[]
  weakerFactors: PlayerRatingComparisonEntry[]
  improvementIdeas: string[]
}

const catchupHover = reactive<CatchupHoverData>({
  visible: false,
  x: 0,
  y: 0,
  targetName: '',
  viewerName: '',
  targetRating: 0,
  viewerRating: 0,
  summary: '',
  strongerFactors: [],
  weakerFactors: [],
  improvementIdeas: [],
})

const PLAYER_RATING_FACTOR_META: Record<PlayerRatingBreakdownKey, {
  label: string
  note: string
  tip: string
}> = {
  recentPerformance: {
    label: 'Recent Form',
    note: 'better finishes in recent games',
    tip: 'Improve recent form by converting your next few pods into podiums instead of spreading results across the middle.',
  },
  allTimePerformance: {
    label: 'Long-Term Performance',
    note: 'deeper full-history scoring base',
    tip: 'Raise your long-term score by building a longer stretch of above-average finishes, not just one hot week.',
  },
  seasonPoints: {
    label: 'Season Points',
    note: 'stronger averages across the active league seasons',
    tip: 'This climbs when you keep your season-by-season average high instead of relying on one isolated streak.',
  },
  winRate: {
    label: 'Win Rate',
    note: 'more first places per game played',
    tip: 'Close the win-rate gap by turning top-table appearances into actual wins more often.',
  },
  commanderMMRContext: {
    label: 'Finishes Against Stronger Opponents',
    note: 'stronger results into stronger commander pods',
    tip: 'Push this factor by finishing well into stronger commander pools rather than farming only softer pods.',
  },
  averageCommanderMMR: {
    label: 'Average Commander MMR',
    note: 'bringing stronger commanders on average',
    tip: 'This rises when your regular commander pool carries stronger MMR over time.',
  },
  activityPoints: {
    label: 'Activity',
    note: 'more rewarded play volume',
    tip: 'This is the easiest lever: simply playing more league games will nudge your rating upward here.',
  },
  clutch: {
    label: 'Clutch',
    note: 'better conversion of strong spots into wins',
    tip: 'Your best gain here comes from closing games: wins from podium positions matter more than safe seconds.',
  },
  commanderDiversity: {
    label: 'Diversity',
    note: 'broader set of viable commanders',
    tip: 'Add another reliable commander to your rotation so your rating is less concentrated in one lane.',
  },
}

function calcMultPosition(e: MouseEvent) {
  let x = e.clientX + OFFSET_X
  let y = e.clientY + OFFSET_Y
  if (x + 240 > window.innerWidth) x = e.clientX - 240 - OFFSET_X
  if (y + 200 > window.innerHeight) y = e.clientY - 200 - OFFSET_Y
  return { x: x + window.scrollX, y: y + window.scrollY }
}

function calcCatchupPosition(e: MouseEvent) {
  let x = e.clientX + OFFSET_X
  let y = e.clientY + OFFSET_Y
  if (x + 320 > window.innerWidth) x = e.clientX - 320 - OFFSET_X
  if (y + 240 > window.innerHeight) y = e.clientY - 240 - OFFSET_Y
  return { x: x + window.scrollX, y: y + window.scrollY }
}

function buildPlayerRatingComparison(target: CatchupRow) {
  const viewerName = loggedInPlayerName.value
  if (!viewerName || target.name === viewerName) return null

  const viewer = table.value.find((row) => row.name === viewerName)
  if (!viewer) return null
  if (!target.ratingBreakdown || !viewer.ratingBreakdown) return null

  const factorEntries = enabledDashboardRatingFactorRows.value
    .map((entry) => entry.key)
    .map((key) => {
      const targetEntry = target.ratingBreakdown?.[key]
      const viewerEntry = viewer.ratingBreakdown?.[key]
      if (!targetEntry || !viewerEntry) return null

      return {
        key,
        label: PLAYER_RATING_FACTOR_META[key].label,
        delta: r3(targetEntry.weightedContribution - viewerEntry.weightedContribution),
        note: PLAYER_RATING_FACTOR_META[key].note,
        tip: PLAYER_RATING_FACTOR_META[key].tip,
      }
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    .sort((left, right) => Math.abs(right.delta) - Math.abs(left.delta))

  const strongerFactors = factorEntries
    .filter((entry) => entry.delta > 0.01)
    .slice(0, 3)
    .map(({ key, label, delta, note }) => ({ key, label, delta, note }))

  const weakerFactors = factorEntries
    .filter((entry) => entry.delta < -0.01)
    .slice(0, 2)
    .map(({ key, label, delta, note }) => ({ key, label, delta, note }))

  const improvementIdeas = factorEntries
    .filter((entry) => entry.delta > 0.01)
    .slice(0, 3)
    .map((entry) => PLAYER_RATING_FACTOR_META[entry.key].tip)

  const strongestLabels = strongerFactors.map((entry) => entry.label)
  const summary = strongestLabels.length > 0
    ? `${target.name} currently gains more rating than you from ${joinNaturalLanguage(strongestLabels)}.`
    : `You already match or exceed ${target.name} across the main Player Rating factors.`

  return {
    viewerName,
    viewerRating: viewer.totalScore,
    targetRating: target.totalScore,
    strongerFactors,
    weakerFactors,
    improvementIdeas,
    summary,
  }
}

function onPlayerEnter(row: CatchupRow, e: MouseEvent) {
  const ratingComparison = buildPlayerRatingComparison(row)
  if (!ratingComparison) return

  catchupHover.visible = true
  catchupHover.targetName = row.name
  catchupHover.viewerName = ratingComparison.viewerName
  catchupHover.targetRating = ratingComparison.targetRating
  catchupHover.viewerRating = ratingComparison.viewerRating
  catchupHover.summary = ratingComparison.summary
  catchupHover.strongerFactors = ratingComparison.strongerFactors
  catchupHover.weakerFactors = ratingComparison.weakerFactors
  catchupHover.improvementIdeas = ratingComparison.improvementIdeas
  const pos = calcCatchupPosition(e)
  catchupHover.x = pos.x
  catchupHover.y = pos.y
}

function onPlayerContextMenu(row: CatchupRow, event: MouseEvent) {
  const viewerName = loggedInPlayerName.value
  const shouldSkipSidebar =
    !viewerName ||
    row.name === viewerName

  if (shouldSkipSidebar) return
  openCompareSidebar(row.name, viewerName)
}

function onPlayerLeave() {
  catchupHover.visible = false
}
</script>

<style lang="scss" scoped>
// Shared row height for the standings and Looster Points tables so their rows
// line up visually. This is the standings table's natural (content-driven)
// row height; the Looster table pins to it explicitly since its cells alone
// don't produce the same height.
$table-row-height: 52px;

.dash-loader {
  position: fixed;
  inset: 0;
  z-index: 10;
  display: grid;
  place-items: center;

  &__inner {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: $spacing-3;
  }

  &__dots {
    display: flex;
    gap: 7px;

    span {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: $color-primary-light;
      animation: page-loader-dot 1.4s ease-in-out infinite;

      &:nth-child(2) { animation-delay: 0.15s; }
      &:nth-child(3) { animation-delay: 0.3s; }
    }
  }

  &__label {
    font-size: $font-size-xs;
    letter-spacing: 0.05em;
    color: $color-text-muted;
  }

  &__track {
    width: min(100%, 220px);
    height: 3px;
    border-radius: 2px;
    background: rgba($color-primary-light, 0.1);
    overflow: hidden;
  }

  &__fill {
    height: 100%;
    border-radius: inherit;
    background: linear-gradient(90deg, $color-primary, $color-primary-light);
    transition: width 0.25s ease;
  }
}

// ── Shared building blocks (mirrors /players and /players/[id]) ──────────────

// Gold metal strip along the top edge of a panel, like the podium cards.
@mixin gilt-top-edge {
  &::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 2px;
    z-index: 1;
    background: linear-gradient(90deg, transparent, rgba($color-accent, 0.75) 20%, $color-accent-light 50%, rgba($color-accent, 0.75) 80%, transparent);
    pointer-events: none;
  }
}

// Section header: gold condensed label, a fading hairline, controls on the right.
.dash-section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-3 $spacing-4;
  margin-bottom: $spacing-3;

  &__title {
    display: flex;
    flex: 1 1 auto;
    align-items: center;
    gap: $spacing-3;
    margin: 0;
    @include ui-label(0.78rem);
    letter-spacing: 0.22em;
    color: $color-accent;

    &::after {
      content: '';
      flex: 1;
      min-width: 2rem;
      height: 1px;
      background: linear-gradient(90deg, rgba($color-accent, 0.4), transparent);
    }
  }

  &__controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: $spacing-3;
  }
}

// Segmented toggle, same look as the roster sort on /players.
.dash-toggle {
  @include sort-toggle-group;

  &--wrap {
    flex-wrap: wrap;

    // The joining bar only reads well on a single row.
    &::after {
      display: none;
    }
  }

  &__option {
    @include sort-toggle;
    white-space: nowrap;

    &--active {
      @include sort-toggle-active;
    }
  }

  &--sm &__option {
    padding: 4px 10px;
    font-size: 0.62rem;
  }
}

.dashboard__title {
  margin: 0;
  font-family: $font-family-display;
  font-size: clamp(1.5rem, 2.4vw, 2.1rem);
  font-weight: $font-weight-semibold;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: $color-accent;
  text-shadow: 0 2px 12px rgba(0, 0, 0, 0.9);

  &::before {
    content: 'Season 2027';
    display: block;
    margin-bottom: 4px;
    @include ui-label(0.68rem);
    letter-spacing: 0.3em;
    color: $color-text-muted;
    text-shadow: none;
  }
}

.dashboard__prize-pool {
  position: relative;
  margin-top: $spacing-3;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: $spacing-4;
  padding: $spacing-3 $spacing-4;
  background: #050404;
  box-shadow: $shadow-md;

  &-label {
    @include ui-label(0.66rem);
    color: $color-text-muted;
  }

  &-link {
    padding: 0;
    border: 0;
    background: transparent;
    @include ui-label(0.66rem);
    color: $color-accent;
    text-decoration: underline dotted rgba($color-accent, 0.6);
    text-underline-offset: 0.3em;
    cursor: pointer;
    transition: color $transition-fast;

    &:hover { color: $color-accent-light; }
  }

  &-divider {
    align-self: stretch;
    width: 1px;
    background: $border-color;
  }

  &-value {
    font-family: $font-family-display;
    font-size: 1.25rem;
    font-weight: $font-weight-semibold;
    font-variant-numeric: tabular-nums;
    color: $color-accent;
  }
}

.dashboard__view-toggle-options {
  @include sort-toggle-group;
}

.dashboard__view-toggle-option {
  @include sort-toggle;
  white-space: nowrap;

  &--active {
    @include sort-toggle-active;
  }
}

.looster-table {
  width: 100%;
  border-collapse: collapse;

  &__th,
  &__td {
    // Keep rows aligned with the standings table.
    height: $table-row-height;
    padding: $spacing-2 $spacing-3;
    border-bottom: 1px solid rgba($border-color, 0.7);
    text-align: left;
    vertical-align: middle;
  }

  &__th {
    height: auto;
    padding-block: $spacing-2;
    @include ui-label(0.66rem);
    color: $color-text-muted;
    background: rgba(3, 3, 3, 0.7);
    white-space: nowrap;
  }

  &__row:last-child &__td {
    border-bottom: none;
  }

  &__row {
    transition: background $transition-fast;

    &:hover {
      background: linear-gradient(90deg, rgba($color-accent, 0.08), rgba($color-accent, 0.01));

      .looster-table__player-link {
        color: $color-accent-light;
      }
    }
  }

  &__td {
    color: $color-text;
    font-size: $font-size-sm;
  }

  &__td--hoverable {
    cursor: default;
    text-decoration: underline dotted rgba($color-accent, 0.45);
    text-underline-offset: 0.16em;
  }

  &__td--balance-positive {
    color: $color-info;
    font-weight: $font-weight-semibold;
  }

  &__td--balance-negative {
    color: $color-danger;
    font-weight: $font-weight-semibold;
  }

  &__th--num,
  &__td--num {
    text-align: center;
  }

  &__th--set,
  &__td--set {
    text-align: center;
  }

  &__td--num {
    white-space: nowrap;
  }

  &__th--name {
    @include table-sticky-cell(rgba(3, 3, 3, 0.7));
  }

  &__td--name {
    @include table-sticky-cell;
  }

  &__player {
    display: inline-flex;
    align-items: center;
    gap: $spacing-3;
    white-space: nowrap;
  }

  &__player-link {
    font-family: $font-family-display;
    font-size: 0.95rem;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: $color-text;
    text-decoration: none;
    transition: color $transition-fast;

    &:hover {
      color: $color-accent-light;
    }
  }

  &__set-link {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: $spacing-2;
    color: $color-text;
    text-decoration: none;
    font-weight: $font-weight-semibold;

    &:hover {
      color: $color-accent-light;
    }
  }

  &__set-icon {
    width: 18px;
    height: 18px;
    display: block;
    object-fit: contain;
    filter: brightness(0) invert(1) drop-shadow(0 4px 8px rgba(0, 0, 0, 0.35));
  }

  &__td--available {
    font-weight: $font-weight-bold;
  }

  &__td--available-yes {
    color: $color-success;
  }

  &__td--available-no {
    color: $color-danger;
  }

  &__available-link {
    color: inherit;
    text-decoration: underline dotted rgba($color-success, 0.72);
    text-underline-offset: 0.16em;

    &:hover {
      color: $color-success;
      text-decoration-style: solid;
    }
  }

  &__td--spent {
    color: #f08bb4;
    font-weight: $font-weight-semibold;
  }
}


.dashboard__spotlight {
  position: relative;
  display: grid;
  grid-template-columns: 200px minmax(0, 1fr);
  margin: $spacing-8 0;
  overflow: hidden;
  background: #050404;
  box-shadow: 0 20px 40px -18px rgba(0, 0, 0, 0.95);
  @include gilt-top-edge;

  &--no-art {
    grid-template-columns: 1fr;
  }

  &-art {
    position: relative;
    display: flex;
    align-items: stretch;
    justify-content: center;
    overflow: hidden;
  }

  &-art-img {
    width: 100%;
    height: 100%;
    display: block;
    object-fit: cover;
    object-position: center top;
    filter: saturate(0.9) contrast(1.05);
  }

  &-art-placeholder {
    width: 100%;
    min-height: 200px;
    display: grid;
    place-items: center;
    font-family: $font-family-display;
    font-size: 3rem;
    color: $color-accent;
    background: linear-gradient(160deg, #1a1714, #080707);
  }

  // Portrait fades into the card body, like the podium portraits.
  &-art-overlay {
    position: absolute;
    inset: 0;
    background:
      linear-gradient(90deg, transparent 55%, #050404 100%),
      linear-gradient(180deg, transparent 60%, rgba(5, 4, 4, 0.7) 100%);
  }

  &-body {
    padding: $spacing-6;
    display: flex;
    flex-direction: row;
    gap: $spacing-6;
    align-items: flex-start;
  }

  &-player {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: $spacing-2;
  }

  &-eyebrow {
    @include ui-label(0.66rem);
    letter-spacing: 0.24em;
    color: $color-accent;
  }

  &-name {
    font-family: $font-family-display;
    font-size: 1.7rem;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    line-height: 1;
    color: #f6eddc;
    text-decoration: none;
    transition: color $transition-fast;

    &:hover {
      color: $color-accent-light;
    }
  }

  &-player-title {
    font-size: $font-size-xs;
    color: $color-primary-light;
  }

  &-summary {
    margin: 0;
    max-width: 60ch;
    color: $color-text-muted;
    font-size: $font-size-sm;
  }

  &-reasons {
    margin: $spacing-1 0 0;
    padding: 0;
    list-style: none;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1px;
    background: $border-color;
  }

  &-reason {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: $spacing-3;
    background: #070606;
    font-size: $font-size-sm;
    color: $color-text;
    line-height: 1.4;
  }

  &-games {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 2px;
  }

  &-game-chip {
    appearance: none;
    border: 1px solid $border-color;
    background: $color-bg-sunken;
    color: $color-text-muted;
    @include ui-label(0.62rem);
    padding: 4px 10px;
    cursor: pointer;
    transition: color $transition-fast, border-color $transition-fast;

    &:hover {
      color: $color-accent-light;
      border-color: $color-accent-dark;
    }

    &--sm {
      font-size: 0.58rem;
      padding: 2px 8px;
    }
  }

  &-honorable {
    flex: 0 1 320px;
    min-width: 260px;
    display: flex;
    flex-direction: column;
    gap: $spacing-2;
  }

  &-honorable-label,
  &-aside-label {
    @include ui-label(0.66rem);
    letter-spacing: 0.24em;
    color: $color-text-muted;
  }

  &-honorable-list {
    display: flex;
    flex-direction: column;
    gap: $spacing-2;
  }

  &-mention {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: $spacing-3;
    border-left: 2px solid $color-accent-dark;
    background: rgba(255, 255, 255, 0.02);
    color: inherit;
    text-decoration: none;
    transition: background $transition-fast, border-color $transition-fast;

    &:hover {
      border-left-color: $color-accent;
      background: linear-gradient(90deg, rgba($color-accent, 0.08), rgba($color-accent, 0.01));

      .dashboard__spotlight-mention-name {
        color: $color-accent-light;
      }
    }
  }

  &-mention-rank {
    position: absolute;
    top: $spacing-3;
    right: $spacing-3;
    font-family: $font-family-display;
    font-size: 0.95rem;
    font-weight: $font-weight-semibold;
    line-height: 1;
    color: $color-accent;
  }

  &-mention-header {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding-right: 2.5rem;
  }

  &-mention-name {
    font-family: $font-family-display;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    line-height: 1.1;
    color: $color-text;
    transition: color $transition-fast;
  }

  &-mention-title {
    font-size: $font-size-xs;
    color: $color-primary-light;
  }

  &-mention-summary {
    margin: 0;
    color: $color-text-muted;
    font-size: $font-size-xs;
    line-height: 1.45;
  }

  &-mention-stats {
    display: flex;
    flex-wrap: wrap;
    gap: 1px;
    align-self: flex-start;
    background: $border-color;

    span {
      padding: 3px 8px;
      background: #070606;
      @include ui-label(0.58rem);
      color: rgba($color-text, 0.86);
      white-space: nowrap;
    }
  }

  &-aside {
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: $spacing-2;
  }

  &-aside-label {
    color: rgba($color-danger, 0.8);
  }

  :deep(.arch-enemy-card) {
    background: rgba(255, 255, 255, 0.02);
    align-items: flex-end;
  }

  &-stats {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: $spacing-3;
  }

  &-stat {
    position: relative;
    min-height: 180px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: $spacing-3;
    padding: $spacing-4;
    background: #050404;
    box-shadow: 0 20px 40px -18px rgba(0, 0, 0, 0.95);
    color: inherit;
    text-decoration: none;
    transition: transform $transition-base;

    &::before {
      content: '';
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      height: 2px;
      background: linear-gradient(90deg, $color-accent-dark, $color-accent 50%, $color-accent-dark);
      opacity: 0.45;
      transition: opacity $transition-base;
    }

    &:hover {
      transform: translateY(-3px);

      &::before {
        opacity: 1;
      }

      .dashboard__spotlight-stat-name {
        color: $color-accent-light;
      }
    }
  }

  &-stat-label {
    @include ui-label(0.62rem);
    color: $color-text-muted;
    line-height: 1.4;
  }

  &-stat-player {
    display: flex;
    align-items: center;
    gap: $spacing-2;
    min-width: 0;
  }

  &-stat-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: $font-family-display;
    font-size: 0.95rem;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    line-height: 1.2;
    color: $color-text;
    transition: color $transition-fast;
  }

  &-stat-value {
    font-family: $font-family-display;
    font-size: clamp(1.5rem, 2vw, 1.9rem);
    font-weight: $font-weight-semibold;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    color: $color-accent;
  }

  &-stat-detail {
    font-size: $font-size-xs;
    line-height: 1.4;
    color: $color-text-muted;
  }
}

.dashboard__perf-section {
  margin: $spacing-12 0;
}

.dashboard__spotlight-stats-section {
  margin: 0 0 $spacing-8;
}

// Chart panel: a single dark plate with a gilt top edge holding the filters,
// the chart and the ranking strip, like the "Form" block on player pages.
.dashboard__perf-panel {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: $spacing-4;
  padding: $spacing-6;
  background:
    radial-gradient(120% 60% at 50% 0%, rgba($color-accent, 0.05), transparent 60%),
    #050404;
  box-shadow: 0 20px 40px -18px rgba(0, 0, 0, 0.95);
  @include gilt-top-edge;

  :deep(.perf-chart) {
    padding: 0;
    background: transparent;
    border-radius: 0;
  }

  :deep(.perf-chart__frame) {
    height: 340px;
  }
}

.dashboard__perf-season-switcher,
.dashboard__mmr-filter {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-2 $spacing-3;
  padding-bottom: $spacing-4;
  border-bottom: 1px solid rgba($border-color, 0.7);
}

.dashboard__perf-season-label {
  @include ui-label(0.62rem);
  color: $color-text-muted;
}

// ── Ranking strip ─────────────────────────────────────────────────────────────
// Compact player cards under the chart. Same language as the podium on
// /players: dark plate, portrait with a gilt hairline, a metal strip for the
// top three.
.dashboard__perf-ranking {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 1px;
  padding-top: $spacing-4;
  border-top: 1px solid rgba($border-color, 0.7);
}

.dashboard__perf-player {
  --metal: transparent;
  --metal-dark: transparent;

  position: relative;
  display: grid;
  grid-template-columns: 1.6rem 36px minmax(0, 1fr) auto;
  align-items: center;
  gap: $spacing-2;
  padding: $spacing-2 $spacing-3;
  background: rgba(255, 255, 255, 0.015);
  color: $color-text;
  text-decoration: none;
  transition: background $transition-fast;

  &::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 2px;
    background: linear-gradient(90deg, var(--metal-dark), var(--metal) 50%, var(--metal-dark));
  }

  &:hover {
    background: linear-gradient(90deg, rgba($color-accent, 0.1), rgba($color-accent, 0.02));

    .dashboard__perf-player-name {
      color: $color-accent-light;
    }
  }

  &--rank-1 {
    --metal: #f3cd8a;
    --metal-dark: #8a6a28;
  }

  &--rank-2 {
    --metal: #e6e8ec;
    --metal-dark: #6d7076;
  }

  &--rank-3 {
    --metal: #e9a774;
    --metal-dark: #6b3c1d;
  }

  &-rank {
    font-family: $font-family-display;
    font-size: 0.9rem;
    font-weight: $font-weight-semibold;
    line-height: 1;
    color: $color-text-muted;
    text-align: center;
  }

  &--rank-1 &-rank,
  &--rank-2 &-rank,
  &--rank-3 &-rank {
    color: var(--metal);
  }

  &-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: $font-family-display;
    font-size: 0.88rem;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    transition: color $transition-fast;
  }

  &-points {
    font-family: $font-family-display;
    font-size: 1rem;
    font-weight: $font-weight-semibold;
    font-variant-numeric: tabular-nums;
    color: $color-accent;
  }
}

.dashboard__heading {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: $spacing-3 $spacing-4;
  margin-bottom: $spacing-4;
}

.dashboard__simulation-actions { display: inline-flex; align-items: center; flex-wrap: wrap; justify-content: flex-end; gap: $spacing-3; }
.dashboard__simulation-button {
  padding: 6px $spacing-3;
  border: 1px solid $border-color-strong;
  background: $color-bg-sunken;
  color: $color-text-muted;
  @include ui-label(0.66rem);
  cursor: pointer;
  transition: color $transition-fast, border-color $transition-fast, background $transition-fast;

  &:hover:not(:disabled) {
    color: $color-accent-light;
    border-color: $color-accent;
  }

  &:disabled {
    opacity: 0.55;
    cursor: progress;
  }
}
.dashboard__new-game-status { color: $color-text-muted; font-size: $font-size-xs; }
.standings__simulation-input {
  width: 74px;
  padding: 3px 5px;
  border: 1px solid rgba($color-primary-light, .65);
  border-radius: $border-radius-sm;
  background: rgba($color-primary, .12);
  color: $color-text;
  font: inherit;
  font-size: $font-size-xs;
  text-align: center;
}

.standings {
  width: 100%;
  border-collapse: collapse;
  font-size: $font-size-sm;

  &__th {
    text-align: center;
    padding: $spacing-2 $spacing-3;
    color: $color-text-muted;
    @include ui-label(0.66rem);
    background: rgba(3, 3, 3, 0.7);
    white-space: nowrap;

    &--num  { text-align: center; }
    &--rank { width: 2.5rem; text-align: center; }
    &--name { text-align: left; @include table-sticky-cell(rgba(3, 3, 3, 0.7)); }
    &--commander {
      text-align: left;
      white-space: nowrap;
      width: 1%;
    }
  }

  &__sort-button {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    letter-spacing: inherit;
    text-transform: inherit;
    cursor: pointer;

    &:hover {
      color: $color-text;
    }

    &--num {
      width: 100%;
      justify-content: center;
    }
  }

  &__sort-indicator {
    min-width: 10px;
    color: $color-accent;
    text-align: center;
  }

  &__row {
    border-bottom: 1px solid rgba($border-color, 0.7);
    transition: background $transition-fast;

    &:last-child {
      border-bottom: 0;
    }

    &:hover {
      background: linear-gradient(90deg, rgba($color-accent, 0.08), rgba($color-accent, 0.01));

      .standings__player-link {
        color: $color-accent-light;
      }
    }

    &--self {
      background: linear-gradient(90deg, rgba($color-accent, 0.12), rgba($color-accent, 0.02));
    }
  }

  &__td {
    height: $table-row-height;
    padding: $spacing-2 $spacing-3;
    color: $color-text;
    vertical-align: middle;
    text-align: center;

    &--num { text-align: center; font-variant-numeric: tabular-nums; }
    &--rank { text-align: center; }
    &--name { text-align: left; @include table-sticky-cell; }
    &--commander { text-align: left; }
    &--total { font-weight: $font-weight-bold; color: $color-accent; }
    &--avg-mmr { white-space: nowrap; }
    &--hoverable { cursor: default; text-decoration: underline dotted $color-accent; }
    &--lp    { color: $color-danger; }
  }

  // Your own row: a gilt bar on the left instead of a full outline.
  &__row--self &__td:first-child {
    box-shadow: inset 3px 0 0 $color-accent;
  }

  &__row--self &__td--name {
    @include table-sticky-cell(rgba($color-accent, 0.12));
  }

  &__avg-mmr {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: $color-mmr;
    font-weight: $font-weight-semibold;
    font-size: $font-size-xs;
    white-space: nowrap;
  }

  &__rank {
    font-family: $font-family-display;
    font-size: 1.05rem;
    font-weight: $font-weight-semibold;
    font-variant-numeric: tabular-nums;
    color: $color-text-muted;

    &--1 { color: #f3cd8a; }
    &--2 { color: #e6e8ec; }
    &--3 { color: #e9a774; }
  }

  &__commander-name {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    cursor: default;
    flex-wrap: nowrap;
    white-space: nowrap;

    &:hover {
      cursor:pointer;
      color: $color-accent-light;
      text-decoration: underline dotted;
    }
  }

  &__commander-mmr {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-size: 10px;
    font-weight: $font-weight-semibold;
    color: $color-mmr;
    letter-spacing: 0.04em;
    width: 100%;
    text-align: center;
    margin-left: 0;
  }

  &__muted {
    color: $color-text-muted;
  }

  &__pairing-name {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  &__pairing-separator {
    color: $color-text-muted;
  }

  &__player {
    display: inline-flex;
    align-items: center;
    gap: $spacing-3;
    white-space: nowrap;
  }

  &__player-link {
    font-family: $font-family-display;
    font-size: 0.95rem;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: $color-text;
    text-decoration: none;
    transition: color $transition-fast;

    &:hover {
      color: $color-accent-light;
    }
  }
}

@media (max-width: $breakpoint-table) {
  .standings,
  .looster-table {
    &__th,
    &__td {
      padding-inline: $spacing-2;
    }
  }

  .standings__sort-button {
    gap: 3px;
  }
}

@media (max-width: $breakpoint-md) {
  .standings__player,
  .looster-table__player {
    gap: $spacing-2;
  }

  // Buttons share the width and wrap onto as many rows as they need.
  .dash-section-head__controls {
    flex: 1 1 100%;
  }

  .dash-toggle {
    display: flex;
    flex: 1 1 100%;
    flex-wrap: wrap;

    // The joining bar only reads well on a single row.
    &::after {
      display: none;
    }

    &__option {
      flex: 1 1 auto;
    }
  }

  .dashboard__spotlight {
    grid-template-columns: 1fr;

    &-art {
      max-height: 180px;
    }

    &-art-overlay {
      background: linear-gradient(180deg, transparent 40%, #050404 100%);
    }

    &-body {
      flex-direction: column;
      padding: $spacing-4;
    }

    &-honorable {
      min-width: 0;
    }

    &-aside {
      align-items: flex-start;
    }

    &-stats {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .dashboard__perf-panel {
    padding: $spacing-4;

    :deep(.perf-chart__frame) {
      height: 240px;
    }
  }
}

@media (max-width: $breakpoint-sm) {
  .dashboard__title {
    font-size: $font-size-xl;
  }

  .dashboard__subtitle {
    font-size: $font-size-base;
  }

  // Two columns, each with its label above the amount.
  .dashboard__prize-pool {
    display: grid;
    grid-auto-flow: column;
    grid-template: auto auto / 1fr 1fr;
    justify-items: start;
    gap: 2px $spacing-4;

    &-divider {
      display: none;
    }
  }

  // Sized so all three fit one row down to 360px phones.
  .dashboard__view-toggle-options {
    gap: $spacing-1;
  }

  .dashboard__view-toggle-option {
    padding: 6px 8px;
    font-size: 0.58rem;
  }

  .dashboard__spotlight {
    &-art {
      max-height: 140px;
    }

    &-body {
      padding: $spacing-3;
    }

    &-reasons {
      grid-template-columns: 1fr;
    }

    &-name {
      font-size: $font-size-lg;
    }

    &-stats {
      grid-template-columns: 1fr;
    }

    &-stat {
      min-height: 150px;
    }
  }

  .dashboard__perf-panel :deep(.perf-chart__frame) {
    height: 180px;
  }
}

// Too narrow for the three table toggles side by side: stack them full width.
@media (max-width: 359px) {
  .dashboard__simulation-actions,
  .dashboard__view-toggle {
    width: 100%;
  }

  .dashboard__view-toggle-options {
    display: flex;
    flex-direction: column;

    // The joining bar runs behind a row, so it has no place in a column.
    &::after {
      display: none;
    }
  }

  .dashboard__view-toggle-option {
    padding-block: $spacing-2;
    font-size: 0.62rem;
  }
}

.prize-pool-modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 250;
  display: grid;
  place-items: center;
  padding: $spacing-4;
  background: rgba(0, 0, 0, 0.78);
  backdrop-filter: blur(8px);
}

.prize-pool-sidebar {
  position: fixed;
  inset: 0;
  z-index: 1200;

  &__scrim {
    position: absolute;
    inset: 0;
    border: 0;
    background: rgba(7, 6, 5, 0.7);
    backdrop-filter: blur(3px);
  }

  &__panel {
    position: absolute;
    top: 0;
    right: 0;
    width: min(820px, 100%);
    height: 100%;
    overflow-y: auto;
    border-left: 1px solid rgba($border-color, 0.85);
    background: linear-gradient(180deg, rgba(15, 14, 12, 0.99), rgba(13, 11, 10, 0.99));
    box-shadow: -22px 0 50px rgba(0, 0, 0, 0.38);
  }

  &__header {
    position: sticky;
    top: 0;
    z-index: 2;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: $spacing-4;
    padding: $spacing-4 $spacing-6;
    border-bottom: 1px solid rgba($border-color, 0.8);
    background: rgba(13, 11, 10, 0.96);
    backdrop-filter: blur(10px);

    h2 { margin: $spacing-1 0; color: $color-text; font-size: $font-size-2xl; }
    p { margin: 0; color: $color-text-muted; font-size: $font-size-sm; }
  }

  &__eyebrow {
    color: rgba($color-primary-light, 0.8) !important;
    font-size: 11px !important;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  &__close {
    border: 1px solid rgba($border-color, 0.9);
    border-radius: $border-radius-md;
    padding: $spacing-2 $spacing-3;
    background: rgba($color-primary-light, 0.08);
    color: $color-text;
    cursor: pointer;
  }

  &__table-wrap { padding: $spacing-4 $spacing-6; overflow-x: auto; }

  &__table {
    width: 100%;
    border-collapse: collapse;

    th, td { padding: $spacing-3; border-bottom: 1px solid rgba($border-color, 0.55); text-align: left; }
    th { color: $color-text-muted; font-size: $font-size-xs; letter-spacing: 0.08em; text-transform: uppercase; }
    td { color: $color-text; font-size: $font-size-sm; }
    th:last-child, td:last-child { text-align: right; white-space: nowrap; }
    td:nth-child(1), td:nth-child(2) { white-space: nowrap; }
  }

  &__empty { padding: $spacing-6 !important; color: $color-text-muted !important; text-align: center !important; }
}

@media (max-width: $breakpoint-sm) {
  .prize-pool-sidebar {
    &__header {
      padding: $spacing-4 $spacing-3;
    }

    &__table-wrap {
      padding: $spacing-2 $spacing-1;
    }

    &__table {
      th,
      td {
        padding: $spacing-2;
      }
    }
  }
}

.prize-pool-modal {
  position: relative;
  width: min(560px, 100%);
  max-height: 90vh;
  overflow-y: auto;
  padding: $spacing-6;
  border: 1px solid rgba($color-primary-light, 0.32);
  border-radius: $border-radius-xl;
  background: linear-gradient(180deg, rgba(26, 12, 10, 0.99), rgba(9, 7, 6, 0.99));
  box-shadow: 0 32px 80px rgba(0, 0, 0, 0.75);

  &__close {
    position: absolute;
    top: $spacing-4;
    right: $spacing-4;
    width: 28px;
    height: 28px;
    border: 1px solid rgba($color-primary-light, 0.2);
    border-radius: 50%;
    background: rgba($color-primary-light, 0.1);
    color: $color-text-muted;
    cursor: pointer;
  }

  &__eyebrow {
    margin: 0 0 $spacing-2;
    color: $color-accent;
    font-size: 10px;
    font-weight: $font-weight-semibold;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }

  &__title {
    margin: 0 0 $spacing-2;
    color: $color-text;
    font-size: $font-size-2xl;
  }

  &__subtitle {
    margin: 0 0 $spacing-4;
    color: $color-text-muted;
    font-size: $font-size-sm;
  }
}

.prize-pool-form {
  display: grid;
  gap: $spacing-4;

  &__error {
    margin: 0;
    color: $color-danger;
    font-size: $font-size-sm;
  }

  &__actions {
    display: flex;
    justify-content: flex-end;
    gap: $spacing-3;
  }
}

.prize-pool-items {
  display: grid;
  gap: $spacing-2;
  margin-top: $spacing-6;
  padding-top: $spacing-4;
  border-top: 1px solid rgba($color-primary-light, 0.14);

  h3 {
    margin: 0 0 $spacing-2;
    color: $color-text;
    font-size: $font-size-sm;
  }

  &__row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    gap: $spacing-3;
    padding: $spacing-2 $spacing-3;
    border-radius: $border-radius-md;
    background: rgba($color-primary-light, 0.06);
    color: $color-text;
    font-size: $font-size-sm;

    div { display: grid; min-width: 0; }
    span { overflow: hidden; color: $color-text-muted; text-overflow: ellipsis; white-space: nowrap; }
  }

  &__delete {
    border: 0;
    background: transparent;
    color: $color-danger;
    font-size: $font-size-lg;
    cursor: pointer;
  }
}
</style>

<style lang="scss">
.floating-panel {
  position: absolute;
  z-index: 9999;
  pointer-events: none;
}

.standings__rating-button {
  appearance: none;
  border: 0;
  padding: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  font-family: $font-family-display;
  font-size: 1.05rem;
  font-weight: $font-weight-semibold;
  text-decoration: underline dotted;
  text-decoration-color: rgba($color-accent, 0.35);
  text-underline-offset: 0.22em;
  transition: color $transition-fast, text-decoration-color $transition-fast;

  &:hover {
    color: $color-accent-light;
    text-decoration-color: rgba($color-accent-light, 0.8);
  }
}

.standings__season-score {
  display: inline-block;
  font-size: 12px;
  line-height: 1.45;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.standings__detail-button {
  appearance: none;
  border: 0;
  padding: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  text-decoration: underline;
  text-decoration-color: rgba($color-accent, 0.3);
  text-underline-offset: 0.16em;

  &:hover {
    color: $color-accent-light;
    text-decoration-color: rgba($color-accent-light, 0.75);
  }
}

.rating-hover {
  display: flex;
  align-items: center;
  gap: $spacing-4;
}

.rating-hover__pie {
  position: relative;
  display: grid;
  place-content: center;
  flex: 0 0 112px;
  width: 112px;
  aspect-ratio: 1;
  border-radius: 50%;
  text-align: center;

  &::after {
    content: '';
    position: absolute;
    inset: 24px;
    border-radius: 50%;
    background: rgba(12, 10, 9, 0.98);
  }
}

.rating-hover__pie-value {
  position: relative;
  z-index: 1;
}

.rating-hover__pie-value {
  font-size: $font-size-sm;
  font-weight: $font-weight-bold;
  color: $color-text;
  font-variant-numeric: tabular-nums;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.9);
}

.rating-hover__legend {
  display: grid;
  gap: 4px;
  min-width: 170px;
}

.rating-hover__legend-row {
  display: grid;
  grid-template-columns: 8px minmax(0, 1fr) auto;
  align-items: center;
  gap: 6px;
  font-size: 11px;
}

.rating-hover__swatch {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.rating-hover__label {
  overflow: hidden;
  color: $color-text-muted;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rating-hover__value {
  display: grid;
  grid-template-columns: 4ch 1ch 4ch;
  column-gap: 5px;
  align-items: center;
  color: $color-text;
  font-variant-numeric: tabular-nums;

  span:first-child { text-align: right; }
  span:last-child { text-align: left; }
}

.standings__avg-mmr--estimated,
.player__estimated-mmr {
  color: $color-alert;
}

.standings__avg-mmr-warning {
  display: inline-grid;
  place-items: center;
  width: 12px;
  height: 12px;
  margin-right: 2px;
  font-size: 10px;
  line-height: 1;
  color: $color-alert;
}

.standings__td--insufficient {
  color: $color-alert;

  .standings__season-score,
  .standings__avg-mmr,
  .standings__simulation-input {
    color: $color-alert;
  }
}

.standings__td--prejoin {
  opacity: 0.75;
  color: $color-text-muted;

  .standings__season-score {
    color: $color-text-muted;
  }
}

.rating-hover__value-separator {
  text-align: center;
}

.rating-hover__status {
  margin-top: $spacing-3;
  padding-top: $spacing-2;
  border-top: 1px solid rgba($color-accent, 0.18);
  color: $color-text-muted;
  font-size: 10px;
  text-align: center;
  text-transform: uppercase;
  letter-spacing: 0.1em;
}

.participation-tooltip__row--qualified td {
  color: $color-info;
}

.participation-tooltip__row--active-insufficient td {
  color: $color-alert;
}

.participation-tooltip__row--missed {
  opacity: 0.75;

  td {
    color: $color-text-muted;
  }
}

.average-mmr-tooltip__fallback {
  opacity: 0.85;

  td {
    color: $color-alert;
  }
}

.season-games-tooltip__value {
  margin-bottom: 0;
  color: $color-alert;
  font-weight: $font-weight-bold;
  font-variant-numeric: tabular-nums;
}

.season-games-tooltip__value--prejoin {
  color: $color-text-muted;
}

// Frosted-glass tooltip, same treatment as the commander hover card.
.mult-tooltip {
  position: relative;
  overflow: hidden;
  background: linear-gradient(180deg, rgba(14, 12, 10, 0.62), rgba(5, 4, 4, 0.78));
  backdrop-filter: blur(14px) saturate(1.2);
  -webkit-backdrop-filter: blur(14px) saturate(1.2);
  padding: $spacing-4;
  min-width: 260px;
  max-width: 500px;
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
    background: linear-gradient(90deg, $color-accent-dark, $color-accent-light 50%, $color-accent-dark);
  }

  &__title {
    @include ui-label(0.66rem);
    letter-spacing: 0.2em;
    color: $color-accent;
    margin-bottom: $spacing-3;
    padding-bottom: $spacing-2;
    border-bottom: 1px solid rgba($color-accent, 0.18);
  }

  &__summary {
    max-width: 440px;
    margin-bottom: $spacing-3;
    font-size: $font-size-xs;
    line-height: 1.55;
    color: rgba($color-text, 0.9);
  }

  &__table {
    width: 100%;
    border-collapse: collapse;
    font-size: $font-size-xs;
  }

  &__label {
    color: rgba($color-text-muted, 0.85);
    padding: 3px 0;
    white-space: nowrap;
    font-weight: $font-weight-medium;
  }

  &__op {
    color: rgba($color-accent, 0.6);
    text-align: center;
    padding: 0 $spacing-1;
  }

  &__detail {
    color: rgba($color-text-muted, 0.65);
    padding: 0 $spacing-2;
    font-variant-numeric: tabular-nums;
    line-height: 1.4;
  }

  &__value {
    text-align: right;
    color: $color-text;
    font-variant-numeric: tabular-nums;
    font-weight: $font-weight-semibold;
    padding-left: $spacing-3;
    white-space: nowrap;
  }

  &__inline-note {
    color: rgba($color-text-muted, 0.7);
  }

  &__row--sep td {
    border-top: 1px solid rgba($color-accent, 0.18);
    padding-top: $spacing-2;
    color: $color-info;
    font-weight: $font-weight-bold;
  }

  &__row--stronger td {
    color: rgba($color-alert, 0.88);
  }

  &__row--stronger .mult-tooltip__value {
    color: $color-alert;
    font-weight: $font-weight-bold;
  }

  &__row--weaker td {
    color: rgba($color-info, 0.85);
  }

  &__row--weaker .mult-tooltip__value {
    color: $color-info;
    font-weight: $font-weight-bold;
  }

  &__ideas {
    margin-top: $spacing-3;
    max-width: 440px;
    border-top: 1px solid rgba($color-accent, 0.18);
    padding-top: $spacing-2;
  }

  &__ideas-title {
    @include ui-label(0.6rem);
    color: rgba($color-accent, 0.8);
    margin-bottom: $spacing-1;
  }

  &__ideas-list {
    margin: 0;
    padding-left: 16px;
    display: grid;
    gap: 4px;
  }

  &__ideas-item {
    color: rgba($color-text, 0.88);
    line-height: 1.45;
  }

  &__label--clamped {
    color: $color-accent;
  }
}

.looster-tooltip {
  min-width: 320px;

  .mult-tooltip__summary {
    margin-bottom: $spacing-2;
    color: $color-text-muted;
    font-size: $font-size-xs;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }
}
</style>
