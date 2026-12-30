import type { LeagueTopic } from '~/utils/realtime'

// How long to wait for more changes before loading again: an admin often enters several games in a row.
const SETTLE_MS = 800

/**
 * Keeps the league that is already loaded in this tab current: when games or the league's
 * settings change on the server (league.changed, see useRealtimeNotifications), the games,
 * standings and settings load again. Nothing loads that this tab has not loaded already.
 * Pages with lists of their own (game nights, pending games) watch `leagueRevision` themselves.
 * Called once, from app.vue.
 */
export function startLiveLeagueData() {
  const { leagueRevision } = useRealtimeNotifications()
  const league = useLeagueState()
  const leagueSettings = useLeagueSettings()

  let timer: ReturnType<typeof setTimeout> | undefined
  const due = new Set<LeagueTopic>()

  function reload() {
    timer = undefined
    const topics = new Set(due)
    due.clear()
    // The league's computation includes the settings, so one reload covers both.
    if (league.loaded.value) void league.refresh().catch(() => {})
    else if (topics.has('settings') && leagueSettings.loaded.value) void leagueSettings.refresh().catch(() => {})
  }

  watch(
    () => [leagueRevision.value.games, leagueRevision.value.settings] as const,
    ([games, settings], [oldGames, oldSettings]) => {
      if (games !== oldGames) due.add('games')
      if (settings !== oldSettings) due.add('settings')
      if (!due.size) return
      clearTimeout(timer)
      timer = setTimeout(reload, SETTLE_MS)
    },
  )
}
