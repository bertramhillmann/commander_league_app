import { voiceVisibility } from '../discord/visibility'
import { randomUUID } from 'node:crypto'
import type { Peer } from 'crossws'
import { normalizeDeckIdentityKey } from '../../utils/deckLinks'
import {
  MAX_RECORDED_PLAYERS, MIN_RECORDED_PLAYERS, OPEN_LOBBY_SIZE, normalizeCursor, normalizeEmote, normalizePlaymat, normalizeSleeve, normalizeTableChat,
  type LiveTable, type LobbyPod, type PlayEvent, type PlayPresence, type PodMember, type PodPick, type TableChatMessage,
} from '../../utils/play'
import { importPlayDecks } from '../utils/playDecks'
import { lookupTokenFace } from '../utils/playTokens'
import {
  applyTableAction, applyTablePrefs, createPlayTable, finishEndStep, isPlayTableRunning, notePlayActivity, openEndStep, proposeFinish,
  restartTurnClock, settleFinishVote, settleRestartVote, summarizePlayTable, syncTurnClock, updateEndStep, viewPlayTable, voteFinish, type PlayTable,
} from '../utils/playTable'
import { loadTablePrefs, saveManualLands, savePlaymat, saveSleeve, saveTapLeft, sleeveKey } from '../utils/playmats'
import { authenticateRealtimeMessage, authorizeRealtime, clearRealtimeAuthTimer, connectedPlayerKeys, hasRealtimeSession, isPlayerConnected, startRealtimeAuthTimer } from '../utils/realtime'
import { isAdminUser } from '../utils/playerAuth'
import { pushInvitation } from '../utils/push'
import { notifyOpenLobby } from '../utils/openLobbyAlerts'
import { noticeActivePlayer } from '../utils/tom'
import { noticeEarlyHour } from '../utils/earlyBird'
import { noticeLeagueOpening } from '../utils/illidan'
import { noteAloneAtTable } from '../utils/travolta'
import { forgetTableConnections, noteTableLeft, noteTableRejoined } from '../utils/noInternet'
import { forgetSpectators, noteSpectatorJoined, noteSpectatorLeft } from '../utils/jackson'
import { notePresenceTick } from '../utils/stillHere'
import { catchFblthp } from '../utils/fblthp'
import { noteTomatoThrown } from '../utils/joff'
import { forgetBloodyMary, noteBloodyMary } from '../utils/bloodyMary'
import { forgetBreaks, noteBackFromBreak, noteTableHidden } from '../utils/takingBreak'
import { forgetFieldSizes, noteFieldSize } from '../utils/wanderer'
import { forgetCommanderTrips } from '../utils/norin'
import { noteDuelStarted } from '../utils/yugi'
import { noteGameJoined } from '../utils/torment'
import { provideOnlinePlayers } from '../utils/onlinePlayers'
import { ringDueIn, settleRing } from '../utils/oneRing'
import { noticeKingPresence } from '../utils/forgottenKing'
import { COW_KING_TURN_MS, COW_LEAVE_MS, COW_LEVEL_ACTIONS, createCowLevel } from '../utils/cowLevel'
import { grantUnlock } from '../utils/unlocks'
import { Unlock } from '../models/Unlock'
import { COW_KING } from '../../utils/cowLevel'
import { checkFirstGameDeadline, firstGameDeadlineMessage } from '../utils/firstGameDeadline'
import {
  CheckpointConflictError, PlayStateError, deletePlayCheckpoint, findRecordedPlayGame, insertPlayCheckpoint,
  listPlayCheckpoints, loadPlayCheckpoint, recordFinishedPlayTable, savedPlaySummary, savePlayCheckpoint, validatePlacements,
} from '../utils/runningGameStates'

type PlayPeer = PlayPresence & { peer: Peer, active: boolean, seenAt: number, table?: string, spectator?: boolean, admin: boolean, cursorAt?: number, cursorCount?: number, cursorShown?: boolean, cursorDragging?: boolean, emotedAt?: number[], chattedAt?: number[], tableVisible?: boolean }
type Pod = {
  id: string
  host: string
  // In invitation order, the host first.
  members: Map<string, PodMember>
  ready: Map<string, PlayPeer>
  starting: boolean
  committing?: boolean
  pendingTable?: PlayTable
  updatedAt: number
  // An open lobby: opened without invitations, anyone may join, up to OPEN_LOBBY_SIZE players.
  openedAt?: number
}

const peers = new Map<string, PlayPeer>()
const pods = new Map<string, Pod>()
const tables = new Map<string, PlayTable>()
const recentTable = new Map<string, string>()
const checkpoints = new Map<string, LiveTable>()
const pendingWrites = new Set<string>()
const finishedIds = new Set<string>()
// THERE IS NO COW LEVEL (server/utils/cowLevel): its tables by id → the player visiting, with the
// timers that end it after they left and that pass the Cow King's turns. In memory only.
const cowLevels = new Map<string, { key: string, name: string }>()
const cowLeaving = new Map<string, ReturnType<typeof setTimeout>>()
const cowTurns = new Map<string, ReturnType<typeof setTimeout>>()
const PRESENCE_TTL = 35_000
const POD_TTL = 30 * 60_000
const MAX_POD = 5
const TABLE_TTL = 24 * 60 * 60_000
// A running game nobody has touched for this long drops off the public list; its
// players still see it, so they can always get back in.
const LISTED_IDLE = 3 * 60 * 60_000
// Browsers send a cursor at most 20 times a second; past twice that, the rest of the second is dropped.
const CURSOR_BUDGET = 40
// Emotes are for a word in passing, not a stream: past this many in the window the rest are dropped.
const EMOTE_BUDGET = 6
const EMOTE_WINDOW = 10_000
// The public chat of each table (utils/play TableChatMessage), the newest messages, and the tables
// whose spectators may write in it. In memory only: gone with the table, or when the server restarts.
const tableChats = new Map<string, TableChatMessage[]>()
const spectatorChats = new Set<string>()
const TABLE_CHAT_KEPT = 200
const CHAT_BUDGET = 8
const CHAT_WINDOW = 10_000
// Actions that change who is playing or reset the game: each is saved to MongoDB before anyone sees it.
const CHECKPOINTED = new Set(['pass', 'concede', 'unconcede', 'restart', 'restartVote'])
let lastPresence = ''

function send(peer: Peer, event: PlayEvent) {
  try {
    if (hasRealtimeSession(peer)) peer.send(JSON.stringify(event))
    else peer.close(1008, 'Session expired')
  } catch {
    peer.close()
  }
}

function isActive(state: PlayPeer) {
  return state.active && Date.now() - state.seenAt < PRESENCE_TTL && hasRealtimeSession(state.peer)
}

// Who has a table open: seated players by key, and how many people are watching.
function audienceOf(table: PlayTable) {
  const online = new Set<string>()
  let spectators = 0
  for (const state of peers.values()) {
    if (state.table !== table.id) continue
    if (state.spectator) spectators++
    else online.add(state.key)
  }
  return { online, spectators }
}

voiceVisibility.allowed = (id, key) => {
  const table = tables.get(id)
  return !!table && isPlayTableRunning(table) && (Date.now() - table.updatedAt < LISTED_IDLE ||
    audienceOf(table).online.size > 0 || [...peers.values()].some(p => p.table === id && p.key === key))
}

function liveTables() {
  const now = Date.now()
  const summaries = [...tables.values()].filter(table => !cowLevels.has(table.id)).map((table) => {
    const summary = summarizePlayTable(table, audienceOf(table))
    const listed = isPlayTableRunning(table) && (summary.players.some(player => player.online) || now - table.updatedAt < LISTED_IDLE)
    return { summary, listed }
  })
  for (const summary of checkpoints.values()) {
    if (!tables.has(summary.id)) summaries.push({ summary: { ...summary, paused: true }, listed: false })
  }
  return summaries.sort((a, b) => b.summary.savedAt - a.summary.savedAt)
}

// Still in a running game with its table open. Someone who conceded, or only watches, is free for a new pod.
function isPlaying(key: string) {
  return [...peers.values()].some((state) => {
    const table = state.key === key && state.table && !state.spectator ? tables.get(state.table) : undefined
    return Boolean(table && isPlayTableRunning(table) && table.players.some(player => player.key === key && !player.conceded))
  })
}

const capacityOf = (pod: Pod) => (pod.openedAt ? OPEN_LOBBY_SIZE : MAX_POD)
const fullMessage = (pod: Pod) => (pod.openedAt ? `An open lobby holds at most ${OPEN_LOBBY_SIZE} players.` : 'A pod holds at most five players.')
// What every view of a pod shows about it being open; openFor is sent fresh, the client anchors it.
const openFields = (pod: Pod, now: number) => (pod.openedAt ? { open: true, openFor: now - pod.openedAt } : {})

function publishPresence(joined?: PlayPeer) {
  const activePlayers = new Map<string, PlayPresence>()
  for (const state of peers.values()) {
    if (!state.table && isActive(state)) activePlayers.set(state.key, { key: state.key, name: state.name })
  }
  const active = [...activePlayers.values()].sort((a, b) => a.key.localeCompare(b.key))
  const playing = [...new Set([...peers.values()].map(state => state.key))].filter(isPlaying).sort()
  const readyByPod = new Map([...new Set(pods.values())].map(pod => [
    pod, [...pod.ready].filter(([, state]) => isActive(state)).map(([key]) => key),
  ]))
  // Everyone sees the other pods, to join one that is still choosing commanders.
  const now = Date.now()
  const lobbyPods: LobbyPod[] = [...readyByPod.keys()].map(pod => ({
    id: pod.id, host: pod.host,
    members: [...pod.members.values()].map(({ key, name, accepted }) => ({ key, name, accepted })),
    joinable: !pod.starting && pod.members.size < capacityOf(pod),
    capacity: capacityOf(pod),
    ...openFields(pod, now),
  }))
  const running = liveTables()
  const signature = JSON.stringify([
    active, playing, [...readyByPod].map(([pod, ready]) => [pod.id, pod.starting, ready, [...pod.members.values()]]), [...recentTable], running,
  ])
  if (!joined && signature === lastPresence) return
  const recipients = signature === lastPresence && joined ? [joined] : peers.values()
  lastPresence = signature
  for (const state of recipients) {
    if (state.table) continue
    const pod = pods.get(state.key)
    send(state.peer, {
      type: 'presence', active, playing,
      pod: pod
        ? {
            id: pod.id, host: pod.host, members: [...pod.members.values()], starting: pod.starting, ready: readyByPod.get(pod) ?? [],
            capacity: capacityOf(pod), ...openFields(pod, now),
          }
        : null,
      pods: lobbyPods.filter(entry => entry.id !== pod?.id),
      recent: recentTable.get(state.key),
      // Everyone sees the listed games; players also see their own unlisted ones.
      tables: running
        .filter(({ summary, listed }) => listed || state.admin || summary.players.some(player => player.key === state.key))
        .map(({ summary }) => summary),
    })
  }
}

function removePod(pod: Pod) {
  for (const key of pod.members.keys()) {
    if (pods.get(key) === pod) pods.delete(key)
  }
}

function openPod(host: PlayPeer, commander: string): Pod {
  const pod: Pod = {
    id: randomUUID(), host: host.key, ready: new Map(), starting: false, updatedAt: Date.now(),
    members: new Map([[host.key, { key: host.key, name: host.name, commander, accepted: true }]]),
  }
  pods.set(host.key, pod)
  return pod
}

// Take one player out. The pod lives on with the host, who can invite someone else.
function dropMember(pod: Pod, key: string) {
  pod.members.delete(key)
  pod.ready.delete(key)
  pod.pendingTable = undefined
  if (pods.get(key) === pod) pods.delete(key)
}

function podPicks(pod: Pod): PodPick[] {
  return [...pod.members.values()].map(({ name, commander }) => ({ name, commander }))
}

function commanderFrom(value: unknown) {
  const commander = typeof value === 'string' ? value.trim() : ''
  return commander.length <= 200 ? commander : ''
}

// Online means the app is open and visible somewhere, not only the Play page. A player who is
// connected but not online is away: they can be invited, and are told on their phone.
function isOnline(key: string) {
  return [...peers.values()].some(entry => !entry.table && entry.key === key && isActive(entry))
}

// Online as the players widget counts it, for other server code (server/utils/onlinePlayers).
provideOnlinePlayers(() => {
  const online = new Map<string, string>()
  for (const state of peers.values()) {
    if (!online.has(state.key) && (isOnline(state.key) || isPlaying(state.key))) online.set(state.key, state.name)
  }
  return [...online].map(([key, name]) => ({ key, name }))
})

// STILL HERE? (server/utils/stillHere): who is in the app, sampled once a minute.
let presenceTimer: ReturnType<typeof setInterval> | undefined
function samplePresence() {
  const keys = new Set([...connectedPlayerKeys(), ...[...peers.values()].map(state => state.key)])
  notePresenceTick(new Map([...keys].map(key => [key, isOnline(key) || isPlaying(key) ? 'online' as const : 'away' as const])))
  noticeKingPresence()
}

function prune() {
  const now = Date.now()
  for (const pod of new Set(pods.values())) {
    // An open lobby waits as long as its host keeps the app or the lobby window open.
    if (!pod.starting && now - pod.updatedAt > POD_TTL && !(pod.openedAt && isOnline(pod.host))) removePod(pod)
  }
  for (const [id, table] of tables) {
    if (now - table.updatedAt <= TABLE_TTL || pendingWrites.has(id) || audienceOf(table).online.size) continue
    tables.delete(id)
    forgetTableChat(id)
    for (const player of table.players) {
      if (recentTable.get(player.key) === id) recentTable.delete(player.key)
    }
  }
}

// Cursors are relayed as they come: never stored, saved or checked against the game.
function relayCursor(state: PlayPeer, table: PlayTable, payload: Record<string, unknown>) {
  if (state.spectator) return
  const cursor = normalizeCursor(payload, table.players.map(player => player.key))
  if (!cursor) return
  const now = Date.now()
  // Moving over the table counts as playing: it keeps the game's play time running.
  notePlayActivity(table, now)
  if (now - (state.cursorAt ?? 0) >= 1000) {
    state.cursorAt = now
    state.cursorCount = 0
  }
  // A cursor leaving the table, or picking up or letting go of a card, always goes through,
  // so no cursor or dragged card lingers on other screens.
  const changes = !cursor.spot || Boolean(cursor.drag) !== Boolean(state.cursorDragging)
  state.cursorCount = (state.cursorCount ?? 0) + 1
  if (!changes && state.cursorCount > CURSOR_BUDGET) return
  state.cursorShown = Boolean(cursor.spot)
  state.cursorDragging = Boolean(cursor.drag)
  // One frame for everyone: the message is the same for every viewer.
  const frame = JSON.stringify({ type: 'cursor', player: state.key, ...cursor } satisfies PlayEvent)
  for (const other of peers.values()) {
    if (other.table !== table.id || other === state) continue
    try {
      if (hasRealtimeSession(other.peer)) other.peer.send(frame)
    } catch {
      other.peer.close()
    }
  }
}

// Emotes go to everyone at the table, the sender too, and are gone after that: never stored or logged.
function relayEmote(state: PlayPeer, table: PlayTable, payload: Record<string, unknown>) {
  const request = normalizeEmote(payload, state.key, table.players.map(player => player.key), Boolean(state.spectator))
  if (!request) return
  const now = Date.now()
  const recent = (state.emotedAt ?? []).filter(at => now - at < EMOTE_WINDOW)
  state.emotedAt = recent
  if (recent.length >= EMOTE_BUDGET) return
  recent.push(now)
  // A tomato at another player: WHO THREW DAT POOP ON MAY?! (server/utils/joff).
  if (!state.spectator) noteTomatoThrown(table, state.key, request.emote)
  const frame = JSON.stringify({
    type: 'emote', id: randomUUID(), by: state.key, name: state.name, ...(state.spectator ? { spectator: true } : {}), ...request,
  } satisfies PlayEvent)
  for (const other of peers.values()) {
    if (other.table !== table.id) continue
    try {
      if (hasRealtimeSession(other.peer)) other.peer.send(frame)
    } catch {
      other.peer.close()
    }
  }
}

function sendToTable(id: string, event: PlayEvent) {
  for (const other of peers.values()) {
    if (other.table === id) send(other.peer, event)
  }
}

function postTableChat(id: string, message: TableChatMessage) {
  const kept = tableChats.get(id) ?? []
  kept.push(message)
  if (kept.length > TABLE_CHAT_KEPT) kept.splice(0, kept.length - TABLE_CHAT_KEPT)
  tableChats.set(id, kept)
  sendToTable(id, { type: 'tableChat', message })
  // "Bloody Mary" three times in a mirror match (BLOODY MARY!, server/utils/bloodyMary).
  noteBloodyMary(tables.get(id), message)
}

// A message in the public chat, from a player, or from a spectator while a player lets them.
function writeTableChat(state: PlayPeer, table: PlayTable, value: unknown) {
  if (state.spectator && !spectatorChats.has(table.id)) return send(state.peer, { type: 'error', message: 'Spectators cannot write in the public chat now.' })
  const text = normalizeTableChat(value)
  if (!text) return
  const now = Date.now()
  const recent = (state.chattedAt ?? []).filter(at => now - at < CHAT_WINDOW)
  state.chattedAt = recent
  if (recent.length >= CHAT_BUDGET) return send(state.peer, { type: 'error', message: 'Too many messages at once. Wait a moment.' })
  recent.push(now)
  postTableChat(table.id, { id: randomUUID(), at: now, by: state.key, name: state.name, text, ...(state.spectator ? { spectator: true as const } : {}) })
}

// Any player lets the spectators write in the public chat, or stops them; the chat says who.
function setSpectatorChat(state: PlayPeer, table: PlayTable, on: unknown) {
  if (state.spectator) return send(state.peer, { type: 'error', message: 'Only the players can let spectators write.' })
  if (typeof on !== 'boolean' || spectatorChats.has(table.id) === on) return
  if (on) spectatorChats.add(table.id)
  else spectatorChats.delete(table.id)
  sendToTable(table.id, { type: 'tableChatState', spectators: on })
  postTableChat(table.id, {
    id: randomUUID(), at: Date.now(), by: state.key, name: state.name, system: true,
    text: on ? 'let the spectators write here' : 'stopped the spectators writing here',
  })
}

function forgetTableChat(id: string) {
  tableChats.delete(id)
  spectatorChats.delete(id)
  forgetBloodyMary(id)
}

function hideCursor(state: PlayPeer) {
  if (!state.cursorShown || !state.table) return
  state.cursorShown = false
  for (const other of peers.values()) {
    if (other.table === state.table && other !== state) send(other.peer, { type: 'cursor', player: state.key, spot: null })
  }
}

function broadcastTable(table: PlayTable) {
  syncTurnClock(table)
  // THE ONE RING (server/utils/oneRing): kept past its time, it is taken now.
  settleRing(table)
  const audience = audienceOf(table)
  for (const state of peers.values()) {
    if (state.table === table.id) send(state.peer, { type: 'table', state: viewPlayTable(table, state.key, audience) })
  }
  scheduleRing(table)
}

// THE ONE RING: the table is shown again when its ring's time is up, and when the red board or
// the flames are over.
const ringTimers = new Map<string, ReturnType<typeof setTimeout>>()
function scheduleRing(table: PlayTable) {
  const due = ringDueIn(table)
  if (due === null || ringTimers.has(table.id)) return
  ringTimers.set(table.id, setTimeout(() => {
    ringTimers.delete(table.id)
    const current = tables.get(table.id)
    if (current) broadcastTable(current)
  }, due + 20))
}

// A table that ended, recorded or deleted, never comes back from memory or a stale list.
function closeTable(id: string, event: PlayEvent) {
  finishedIds.add(id)
  forgetTableConnections(id)
  forgetSpectators(id)
  forgetFieldSizes(id)
  forgetBreaks(id)
  forgetCommanderTrips(id)
  forgetTableChat(id)
  tables.delete(id)
  checkpoints.delete(id)
  for (const [key, recent] of recentTable) {
    if (recent === id) recentTable.delete(key)
  }
  for (const state of peers.values()) {
    if (state.table === id) send(state.peer, event)
  }
}

// THERE IS NO COW LEVEL: the visitor is taken to a table of their own (an existing one again).
async function enterCowLevel(state: PlayPeer) {
  const { key, name } = state
  for (const [id, visitor] of cowLevels) {
    if (visitor.key === key) return send(state.peer, { type: 'cow-level', table: id })
  }
  if (isPlaying(key)) return
  try {
    if (await Unlock.exists({ key: 'cowking', ownerKey: { $ne: null } })) return
  } catch (error) {
    return console.error('Could not look up THERE IS NO COW LEVEL', error)
  }
  if ([...cowLevels.values()].some(visitor => visitor.key === key)) return
  const table = createCowLevel({ key, name })
  tables.set(table.id, table)
  cowLevels.set(table.id, { key, name })
  send(state.peer, { type: 'cow-level', table: table.id })
}

// Nothing at the cow level is saved: what the visitor may do is applied in memory, and leaving
// the game in any way ends it.
function cowLevelMessage(state: PlayPeer, table: PlayTable, payload: Record<string, unknown>) {
  if (state.spectator) return
  if (payload.type === 'finish' || payload.type === 'discard' || payload.type === 'finishVote') return endCowLevel(table.id)
  const action = payload.action as Record<string, unknown> | undefined
  if (payload.type !== 'action' || typeof action?.type !== 'string') return
  if (action.type === 'concede') return endCowLevel(table.id)
  if (!COW_LEVEL_ACTIONS.has(action.type) || !applyTableAction(table, state.key, action, audienceOf(table).online)) {
    return send(state.peer, { type: 'error', message: 'There is no cow level.' })
  }
  table.updatedAt = Date.now()
  broadcastTable(table)
  cowKingTurn(table)
}

// The Cow King does nothing on his turn but give it back.
function cowKingTurn(table: PlayTable) {
  if (table.players[table.turnIndex]?.key !== COW_KING.key || cowTurns.has(table.id)) return
  cowTurns.set(table.id, setTimeout(() => {
    cowTurns.delete(table.id)
    const current = tables.get(table.id)
    if (!current || !cowLevels.has(current.id) || !applyTableAction(current, COW_KING.key, { type: 'pass' })) return
    current.updatedAt = Date.now()
    broadcastTable(current)
  }, COW_KING_TURN_MS))
}

// The table closes, and the visitor gets the unlock (if it is still free).
function endCowLevel(id: string) {
  const visitor = cowLevels.get(id)
  if (!visitor) return
  cowLevels.delete(id)
  clearTimeout(cowLeaving.get(id))
  cowLeaving.delete(id)
  clearTimeout(cowTurns.get(id))
  cowTurns.delete(id)
  closeTable(id, { type: 'finished' })
  publishPresence()
  grantUnlock('cowking', { name: visitor.name, nameKey: visitor.key }).catch((error) => {
    console.error('Could not hand out THERE IS NO COW LEVEL', error)
  })
}

function finishedTable(id: string, gameId?: string) {
  closeTable(id, gameId ? { type: 'finished', gameId } : { type: 'finished' })
}

async function deleteTable(state: PlayPeer, id: unknown) {
  const fail = (message: string) => send(state.peer, { type: 'error', message })
  if (!state.admin) return fail('Only a league admin can delete a running game.')
  if (typeof id !== 'string' || !/^[\da-f-]{36}$/i.test(id)) return fail('That game is unavailable.')
  if (pendingWrites.has(id)) return fail('The game is saving. Try deleting it again in a moment.')
  pendingWrites.add(id)
  try {
    await deletePlayCheckpoint(id)
  } catch (error) {
    console.error('Could not delete Commander game state', error)
    return fail('Could not delete the game. Try again.')
  } finally {
    pendingWrites.delete(id)
  }
  closeTable(id, { type: 'deleted' })
  publishPresence()
}

const TURN_UNSAVED = 'The turn could not be saved. Try the action again.'
const RESULT_UNSAVED = 'The result could not be saved. Try again.'

// change works on a copy of the table, given the seated players who have it open; false
// refuses the action. state is missing when the server itself settles something, such as a
// vote completing because a player left; errors then go nowhere.
async function checkpointAction(
  state: PlayPeer | undefined, table: PlayTable,
  change: (next: PlayTable, online: Set<string>) => boolean, failure = TURN_UNSAVED,
) {
  const reply = (event: PlayEvent) => state && send(state.peer, event)
  pendingWrites.add(table.id)
  try {
    // Publish the next turn only after its complete snapshot is safe in MongoDB.
    const next = structuredClone(table)
    const online = audienceOf(table).online
    if (!change(next, online)) {
      return reply({ type: 'error', message: 'That action is unavailable.' })
    }
    // A result every player at the table confirmed is recorded, and the table closes.
    const placements = settleFinishVote(next, online)
    if (placements) {
      failure = RESULT_UNSAVED
      return finishedTable(table.id, await recordFinishedPlayTable(next, placements))
    }
    next.updatedAt = next.savedAt = Date.now()
    next.revision++
    await savePlayCheckpoint(next)
    tables.set(next.id, next)
    checkpoints.set(next.id, savedPlaySummary(next))
    broadcastTable(next)
  } catch (error) {
    if (error instanceof CheckpointConflictError) {
      try {
        const latest = await loadPlayCheckpoint(table.id)
        if (latest) {
          tables.set(latest.id, latest)
          checkpoints.set(latest.id, savedPlaySummary(latest))
          broadcastTable(latest)
        } else {
          const gameId = await findRecordedPlayGame(table.id)
          if (gameId) return finishedTable(table.id, gameId)
        }
      } catch {
        return reply({ type: 'error', message: 'Could not restore the saved table. Try reopening it from Play.' })
      }
    }
    if (!(error instanceof PlayStateError)) console.error('Could not write Commander game state', error)
    reply({
      type: 'error',
      message: error instanceof PlayStateError ? error.message : failure,
    })
  } finally {
    pendingWrites.delete(table.id)
    publishPresence()
  }
}

// ── End step: the others may act before the turn passes ─────────────────────

const endStepTimers = new Map<string, ReturnType<typeof setTimeout>>()
// While another action is being saved, the end step looks again after this long.
const END_STEP_RETRY = 100

function scheduleEndStep(id: string, delay: number) {
  clearTimeout(endStepTimers.get(id))
  endStepTimers.set(id, setTimeout(() => void settleEndStep(id), delay))
}

// Moves an end step along after an answer, when its time is up, or when a player left: the
// turn passes once nobody wants to respond any more.
async function settleEndStep(id: string) {
  clearTimeout(endStepTimers.get(id))
  endStepTimers.delete(id)
  const table = tables.get(id)
  if (!table?.endStep) return
  if (pendingWrites.has(id)) return scheduleEndStep(id, END_STEP_RETRY)
  const phase = updateEndStep(table, audienceOf(table).online)
  if (phase !== 'over') {
    if (phase === 'asking') scheduleEndStep(id, Math.max(0, table.endStep.endsAt - Date.now()) + 10)
    return broadcastTable(table)
  }
  await checkpointAction(undefined, table, finishEndStep)
  // Not saved: the question is closed, so the player on turn can pass again themselves.
  const after = tables.get(id)
  if (after?.endStep) broadcastTable(after)
}

// Mats are cosmetic: a table still opens when they cannot be read.
async function refreshTablePrefs(table: PlayTable) {
  try {
    return applyTablePrefs(table, await loadTablePrefs(table.players))
  } catch (error) {
    console.error('Could not load table preferences', error)
    return false
  }
}

async function setPlaymat(state: PlayPeer, value: unknown) {
  const url = normalizePlaymat(value)
  if (url === null) return send(state.peer, { type: 'error', message: 'Use an http or https image link of at most 500 characters.' })
  try {
    await savePlaymat(state.name, url)
  } catch (error) {
    console.error('Could not save playing mat', error)
    return send(state.peer, { type: 'error', message: 'Could not save your playing mat. Try again.' })
  }
  // Every open table you sit at shows the new mat right away.
  for (const table of tables.values()) {
    const seat = table.players.find(player => player.key === state.key)
    if (!seat) continue
    seat.playmat = url || undefined
    broadcastTable(table)
  }
}

async function setTapLeft(state: PlayPeer, value: unknown) {
  if (typeof value !== 'boolean') return send(state.peer, { type: 'error', message: 'That action is unavailable.' })
  try {
    await saveTapLeft(state.name, value)
  } catch (error) {
    console.error('Could not save tap direction', error)
    return send(state.peer, { type: 'error', message: 'Could not save your tap direction. Try again.' })
  }
  // Every open table you sit at turns your tapped cards the new way right away.
  for (const table of tables.values()) {
    const seat = table.players.find(player => player.key === state.key)
    if (!seat) continue
    seat.tapLeft = value || undefined
    broadcastTable(table)
  }
}

// The sleeve goes with the commander you play at this table, not with every deck you own.
async function setSleeve(state: PlayPeer, table: PlayTable, value: unknown) {
  const sleeve = normalizeSleeve(value)
  if (sleeve === null) return send(state.peer, { type: 'error', message: 'Use an http or https image link of at most 500 characters.' })
  const commanderName = table.players.find(player => player.key === state.key)?.commanderName ?? ''
  const commander = sleeveKey(commanderName)
  if (!commander) return send(state.peer, { type: 'error', message: 'That action is unavailable.' })
  try {
    await saveSleeve(state.name, commanderName, sleeve)
  } catch (error) {
    console.error('Could not save card sleeve', error)
    return send(state.peer, { type: 'error', message: 'Could not save your card sleeve. Try again.' })
  }
  // Every open table where you play this commander shows the new sleeve right away.
  for (const room of tables.values()) {
    const seat = room.players.find(player => player.key === state.key)
    if (!seat || sleeveKey(seat.commanderName) !== commander) continue
    seat.sleeve = sleeve
    broadcastTable(room)
  }
}

async function setManualLands(state: PlayPeer, value: unknown) {
  if (typeof value !== 'boolean') return send(state.peer, { type: 'error', message: 'That action is unavailable.' })
  try {
    await saveManualLands(state.name, value)
  } catch (error) {
    console.error('Could not save land placement', error)
    return send(state.peer, { type: 'error', message: 'Could not save how your lands are placed. Try again.' })
  }
  // Every open table you sit at lines up, or frees, your lands right away.
  for (const table of tables.values()) {
    const seat = table.players.find(player => player.key === state.key)
    if (!seat) continue
    seat.manualLands = value || undefined
    broadcastTable(table)
  }
}

function readyToLaunch(pod: Pod) {
  return pod.members.size >= 2 && [...pod.members.values()].every((member) => {
    const state = pod.ready.get(member.key)
    return member.accepted && member.commander && state && isActive(state)
  })
}

function notifyPod(pod: Pod, message: string, except?: string) {
  for (const state of peers.values()) {
    if (!state.table && state.key !== except && pods.get(state.key) === pod) send(state.peer, { type: 'error', message })
  }
}

function notifyPlayer(key: string, message: string) {
  for (const state of peers.values()) {
    if (!state.table && state.key === key) send(state.peer, { type: 'notice', message })
  }
}

// A notice for everyone who accepted a place in the pod, but one player.
function noticePod(pod: Pod, message: string, except: string) {
  for (const member of pod.members.values()) {
    if (member.key !== except && member.accepted) notifyPlayer(member.key, message)
  }
}

// The host can take anyone out; other members only withdraw open invitations they sent.
function canRemove(pod: Pod, key: string, target: PodMember) {
  return key === pod.host || (!target.accepted && target.invitedBy === key)
}

async function handlePod(state: PlayPeer, payload: Record<string, unknown>) {
  const { peer, key } = state
  const fail = (message: string) => send(peer, { type: 'error', message })
  if (payload.type === 'presence') {
    state.active = payload.active === true
    // Looking at the app again: a break at a table is over (TAKING A BREAK, server/utils/takingBreak).
    if (state.active) noteBackFromBreak(key)
    // Looking at the app: maybe the first player online tonight (Myspace Tom, server/utils/tom).
    if (state.active) noticeActivePlayer(key, state.name)
    // Up in the middle of the night (THAT'S INTERESTING..., I AM THE NIGHT: server/utils/earlyBird).
    if (state.active) noticeEarlyHour(key, state.name)
    // Online on the league's first day (I AM PREPARED: server/utils/illidan).
    if (state.active) noticeLeagueOpening(key, state.name)
    publishPresence()
    // Gone AWAY: the app remembers the forgotten player (THE FORGOTTEN KING, server/utils/forgottenKing).
    noticeKingPresence()
    send(peer, { type: 'pong' })
    return
  }
  if (payload.type === 'delete-table') return await deleteTable(state, payload.id)
  if (payload.type === 'cow-level') return await enterCowLevel(state)
  const pod = pods.get(key)
  if (payload.type === 'invite') {
    // The pod is built one player at a time, by anyone in it; each invitee decides for themselves.
    const name = typeof payload.name === 'string' ? payload.name.trim() : ''
    const target = normalizeDeckIdentityKey(name)
    if (!target || name.length > 100 || target === key) return fail('Choose another player to invite.')
    if (pod && !pod.members.get(key)?.accepted) return fail('Accept the invitation before you invite others.')
    if (pod?.starting || pod?.committing) return
    if (pod?.members.has(target)) return publishPresence(state)
    if (pods.has(target)) return fail(`${name} is already in a pod.`)
    const online = isOnline(target)
    if (!online && isPlaying(target)) return fail(`${name} is in a game right now.`)
    if (!online && !isPlayerConnected(target)) return fail(`${name} is not online right now.`)
    if (pod && pod.members.size >= capacityOf(pod)) return fail(fullMessage(pod))
    const lobby = pod ?? openPod(state, commanderFrom(payload.commander))
    lobby.members.set(target, { key: target, name, commander: '', accepted: false, invitedBy: key })
    lobby.pendingTable = undefined
    lobby.updatedAt = Date.now()
    pods.set(target, lobby)
    publishPresence()
    if (!online) void pushInvitation(target, state.name).catch(error => console.warn('[Push] Could not send an invitation', (error as Error)?.message))
    return
  }
  if (payload.type === 'open-lobby') {
    // Opened without invitations: anyone can join until it is full or the game starts.
    if (pod) return fail(pod.members.get(key)?.accepted ? 'Leave your pod before you open a lobby.' : 'Answer the game invitation you have first.')
    if (isPlaying(key)) return fail('Finish your running game before you open a lobby.')
    const lobby = openPod(state, '')
    lobby.openedAt = lobby.updatedAt
    publishPresence()
    // Who is in a pod or at a table now has no use for the news.
    const busy = new Set([...pods.keys(), ...[...peers.values()].map(entry => entry.key).filter(isPlaying)])
    void notifyOpenLobby({ key, name: state.name }, lobby.id, busy)
    return
  }
  if (payload.type === 'join') {
    // An open pod takes anyone until its game starts: they join accepted and choose a commander.
    const target = [...new Set(pods.values())].find(entry => entry.id === payload.id)
    if (pod) return fail(pod === target ? 'You are already in this pod.' : 'Leave your pod before you join another.')
    if (!target || target.starting || target.committing) return fail('That pod is no longer open.')
    if (target.members.size >= capacityOf(target)) return fail(target.openedAt ? 'That lobby is full.' : 'That pod is full.')
    target.members.set(key, { key, name: state.name, commander: '', accepted: true })
    target.pendingTable = undefined
    target.updatedAt = Date.now()
    pods.set(key, target)
    noticePod(target, `${state.name} joined the pod.`, key)
    publishPresence()
    return
  }
  if (!pod || payload.id !== pod.id) return fail('This invitation has ended.')
  if (pod.committing || (pod.starting && !['unready', 'leave', 'decline'].includes(payload.type as string))) return
  const member = pod.members.get(key)!
  pod.updatedAt = Date.now()
  if (payload.type === 'uninvite') {
    const target = normalizeDeckIdentityKey(typeof payload.name === 'string' ? payload.name : '')
    const removed = pod.members.get(target)
    if (target === key || !removed || !canRemove(pod, key, removed)) return publishPresence(state)
    notifyPlayer(target, removed.accepted ? 'You were taken out of the pod.' : 'The invitation was withdrawn.')
    dropMember(pod, target)
  } else if (payload.type === 'leave' || payload.type === 'decline') {
    if (key === pod.host) {
      notifyPod(pod, 'The host cancelled the pod.', key)
      removePod(pod)
    } else {
      // Everyone left in the pod hears it, as any of them can invite someone in their place.
      noticePod(pod, `${member.name} ${member.accepted ? 'left the pod' : 'declined the invitation'}.`, key)
      dropMember(pod, key)
    }
  } else if (payload.type === 'accept') {
    member.accepted = true
  } else if (payload.type === 'pick') {
    const commander = commanderFrom(payload.commander)
    if (!member.accepted || !commander) return fail('Accept the invitation, then choose a commander.')
    // A different commander means a different deck: ready up again with it.
    member.commander = commander
    pod.ready.delete(key)
    pod.pendingTable = undefined
  } else if (payload.type === 'ready') {
    // Readying up answers the invitation too, so it works from any tab, not only the notification.
    member.accepted = true
    const commander = commanderFrom(payload.commander)
    if (commander && commander !== member.commander) {
      member.commander = commander
      pod.pendingTable = undefined
    }
    if (!member.commander) {
      publishPresence()
      return fail('Choose your commander before you ready up.')
    }
    if (!isActive(state)) return fail('Keep the app or its waiting window visible to ready up.')
    pod.ready.set(key, state)
  } else if (payload.type === 'unready') {
    if (pod.ready.get(key) === state) pod.ready.delete(key)
  } else if (payload.type === 'launch') {
    if (!readyToLaunch(pod)) return fail('Everyone needs to accept, choose a commander and be ready.')
    pod.starting = true
    publishPresence()
    const picks = podPicks(pod)
    try {
      // After "First Game Until", a table that will be recorded only seats players who joined by then.
      if (picks.length >= MIN_RECORDED_PLAYERS && picks.length <= MAX_RECORDED_PLAYERS) {
        const refusal = firstGameDeadlineMessage(await checkFirstGameDeadline(picks.map(pick => pick.name), Date.now()))
        if (refusal) {
          if (pods.get(key) === pod) notifyPod(pod, refusal)
          return
        }
      }
      let table = pod.pendingTable
      if (!table) {
        table = createPlayTable(await importPlayDecks(picks))
        await refreshTablePrefs(table)
      }
      if (pods.get(key) !== pod) return
      if (!readyToLaunch(pod)) return notifyPod(pod, 'A player became unavailable while the decks were loading.')
      pod.committing = true
      const ready = [...pod.ready]
      pod.pendingTable = table
      await insertPlayCheckpoint(table)
      tables.set(table.id, table)
      checkpoints.set(table.id, savedPlaySummary(table))
      for (const [player, entry] of ready) {
        recentTable.set(player, table.id)
        send(entry.peer, { type: 'launched', table: table.id })
      }
      // IT'S TIME TO D-D-DUEL! (server/utils/yugi): whoever invited someone to this game.
      noteDuelStarted([...pod.members.values()])
      // Back for more after eight last places in a row (WHAT ARE WE IF NOT SLAVES TO THIS TORMENT?, server/utils/torment).
      noteGameJoined([...pod.members.values()])
      removePod(pod)
    } catch (error) {
      const expected = error instanceof Error && picks.some(pick => error.message.startsWith(pick.name + ' '))
      if (!expected) console.error('Unable to load table decks', error)
      notifyPod(pod, expected ? (error as Error).message : pod.committing
        ? 'Could not save the starting table. Try creating the table again.'
        : 'Could not load the cardpool decks. Try creating the table again.')
    } finally {
      pod.starting = false
      pod.committing = false
      publishPresence()
    }
    return
  }
  publishPresence()
}

// Which table the socket opens, once the player is known. A Response is the refusal.
async function prepareTable(context: Record<string, unknown>, url: string): Promise<Response | undefined> {
  const admin = isAdminUser(useRuntimeConfig().admins, context.playerName as string)
  context.playAdmin = admin
  prune()
  const tableId = new URL(url).searchParams.get('table')
  if (!tableId) return
  if (!/^[\da-f-]{36}$/i.test(tableId)) return new Response('Table unavailable', { status: 404 })
  let table = tables.get(tableId)
  if (!table) {
    try {
      const saved = await loadPlayCheckpoint(tableId)
      table = finishedIds.has(tableId) ? undefined : tables.get(tableId) ?? saved
      if (!table) {
        const gameId = await findRecordedPlayGame(tableId)
        if (!gameId) return new Response('Table unavailable', { status: 404 })
        context.recordedGame = gameId
        return
      }
      if (!admin && !table.players.some(player => player.key === context.playerKey)) {
        return new Response('Table unavailable', { status: 404 })
      }
      await refreshTablePrefs(table)
      tables.set(tableId, tables.get(tableId) ?? table)
      table = tables.get(tableId)!
      checkpoints.set(tableId, savedPlaySummary(table))
    } catch {
      return new Response('Could not load the saved table', { status: 503 })
    }
  }
  // Players reconnect to their seat; anyone else may watch a running game.
  const seated = table.players.some(player => player.key === context.playerKey)
  if (!seated && !admin && !isPlayTableRunning(table)) return new Response('Table unavailable', { status: 404 })
  context.table = tableId
  context.spectator = !seated
}

async function admit(peer: Peer) {
  const recorded = peer.context.recordedGame
  if (typeof recorded === 'string') {
    send(peer, { type: 'finished', gameId: recorded })
    return peer.close(1000)
  }
  const key = peer.context.playerKey as string
  const name = peer.context.playerName as string
  const table = peer.context.table as string | undefined
  const spectator = peer.context.spectator === true
  const admin = peer.context.playAdmin === true
  const state: PlayPeer = { peer, key, name, table, spectator, admin, active: false, seenAt: Date.now() }
  peers.set(peer.id, state)
  if (table) {
    const room = tables.get(table)
    if (!room) return peer.close(1008, 'Table unavailable')
    room.updatedAt = Date.now()
    // Back at the cow level before it ended (a reload).
    if (!spectator && cowLeaving.has(room.id)) {
      clearTimeout(cowLeaving.get(room.id))
      cowLeaving.delete(room.id)
    }
    if (!spectator) recentTable.set(key, room.id)
    // Back at a table nobody had open: the time it stood empty is not part of anyone's turn.
    if (!spectator && ![...audienceOf(room).online].some(other => other !== key)) restartTurnClock(room)
    // Back after dropping out of the running game (NO INTERNET, server/utils/noInternet).
    if (!spectator) noteTableRejoined(room, key)
    // Watching it (I'M JUST HERE FOR THE DRAMA, server/utils/jackson).
    if (spectator) noteSpectatorJoined(room.id, key, name)
    // Everyone at the table sees who came back or who is watching now.
    broadcastTable(room)
    send(peer, { type: 'tableChatState', spectators: spectatorChats.has(room.id), messages: tableChats.get(room.id) ?? [] })
    publishPresence()
  } else {
    publishPresence(state)
    try {
      for (const summary of await listPlayCheckpoints(key, admin)) {
        if (!finishedIds.has(summary.id) && !checkpoints.has(summary.id)) checkpoints.set(summary.id, summary)
      }
      publishPresence()
    } catch {
      send(peer, { type: 'error', message: 'Could not load saved games. Reload Play to try again.' })
    }
  }
}

export default defineWebSocketHandler({
  async upgrade(request) {
    const rejection = await authorizeRealtime(request)
    if (rejection) return rejection
    // An app that authenticates with its first message gets its table checked then.
    request.context.upgradeUrl = request.url
    if (request.context.awaitingAuth) return
    return await prepareTable(request.context, request.url)
  },
  async open(peer) {
    presenceTimer ??= setInterval(samplePresence, 60_000)
    if (peer.context.awaitingAuth) return startRealtimeAuthTimer(peer)
    await admit(peer)
  },
  async message(peer, message) {
    if (peer.context.awaitingAuth) {
      if (!await authenticateRealtimeMessage(peer, message)) return
      const rejection = await prepareTable(peer.context, String(peer.context.upgradeUrl ?? peer.request.url))
      if (rejection) return peer.close(1008, await rejection.text())
      return await admit(peer)
    }
    const state = peers.get(peer.id)
    if (!state || !hasRealtimeSession(peer)) return peer.close(1008, 'Session expired')
    if (message.uint8Array().length > 4096) return peer.close(1009, 'Message too large')
    let payload: Record<string, unknown>
    try {
      payload = message.json()
      if (!payload || typeof payload !== 'object') return peer.close(1008, 'Invalid message')
    } catch {
      return peer.close(1008, 'Invalid message')
    }
    state.seenAt = Date.now()
    // The hot path: up to 20 a second per player, so it skips pruning and every table check.
    if (payload.type === 'cursor') {
      const room = state.table ? tables.get(state.table) : undefined
      if (room) relayCursor(state, room, payload)
      return
    }
    if (payload.type === 'emote') {
      const room = state.table ? tables.get(state.table) : undefined
      if (room) relayEmote(state, room, payload)
      return
    }
    // The public chat: spectators write in it too, once a player lets them.
    if (payload.type === 'tableChat' || payload.type === 'tableChatSpectators') {
      const room = state.table ? tables.get(state.table) : undefined
      if (!room) return
      return payload.type === 'tableChat' ? writeTableChat(state, room, payload.text) : setSpectatorChat(state, room, payload.on)
    }
    prune()
    if (!state.table) return await handlePod(state, payload)
    // A token a card makes: whether it is a planeswalker, and its loyalty, are asked of Scryfall
    // first. Before the table is taken up, which may change or close meanwhile.
    const tokenAction = payload.type === 'action' ? payload.action as Record<string, unknown> | undefined : undefined
    if (tokenAction?.type === 'token') await lookupTokenFace(tokenAction.scryfallId)
    const table = tables.get(state.table)
    if (!table) return peer.close(1008, 'Table unavailable')
    if (payload.type === 'ping') {
      table.updatedAt = Date.now()
      // A table keeps its own connection, without the lobby's presence (Myspace Tom, server/utils/tom).
      if (!state.spectator) noticeActivePlayer(state.key, state.name)
      // Their own play area's size on screen, and a card's on it, for THE DARK WANDERER (server/utils/wanderer) and GODO (server/utils/godo).
      if (!state.spectator) noteFieldSize(table.id, state.key, payload.field, payload.card)
      noticeEarlyHour(state.key, state.name)
      // AWAY while seated, or back (TAKING A BREAK, server/utils/takingBreak). Pages from before send nothing.
      if (typeof payload.visible === 'boolean') state.tableVisible = payload.visible
      if (!state.spectator && payload.visible === true) noteBackFromBreak(state.key)
      if (!state.spectator && payload.visible === false && isPlayTableRunning(table)) {
        const elsewhere = [...peers.values()].some(other => other !== state && other.key === state.key
          && (other.table ? other.tableVisible === true : isActive(other)))
        noteTableHidden(table, state.key, elsewhere)
      }
      return send(peer, { type: 'pong' })
    }
    if (cowLevels.has(table.id)) return cowLevelMessage(state, table, payload)
    // Fblthp clicked on a card's back (ARE YOU LOST TOO?, server/utils/fblthp); spectators may too.
    if (payload.type === 'fblthp') {
      const card = typeof payload.id === 'string' ? table.cards.get(payload.id) : undefined
      if (!catchFblthp(card, { name: state.name, nameKey: state.key })) return
      table.updatedAt = Date.now()
      return broadcastTable(table)
    }
    if (pendingWrites.has(table.id)) return send(peer, { type: 'error', message: 'The table is saving. Try the action again in a moment.' })
    // Any player proposes the result and everyone else at the table confirms it; an admin
    // watching records it directly.
    if (payload.type === 'finish') {
      if (state.spectator && !state.admin) return send(peer, { type: 'error', message: 'Only the players at the table can finish the game.' })
      if (table.finishVote) return send(peer, { type: 'error', message: 'A result is already waiting for the table to confirm it.' })
      if (table.restartVote) return send(peer, { type: 'error', message: 'Settle the restart vote before finishing the game.' })
      return await checkpointAction(state, table, (next, online) =>
        proposeFinish(next, state.key, validatePlacements(next, payload.placements), online, state.name, payload.comment), RESULT_UNSAVED)
    }
    // Ends the game for everyone without writing a result.
    if (payload.type === 'discard') return await deleteTable(state, table.id)
    if (state.spectator) return send(peer, { type: 'error', message: 'Spectators cannot change the table.' })
    if (payload.type === 'finishVote') {
      return await checkpointAction(state, table, next => voteFinish(next, state.key, payload.accept, payload.comment), RESULT_UNSAVED)
    }
    if (payload.type === 'playmat') return await setPlaymat(state, payload.url)
    if (payload.type === 'tap') return await setTapLeft(state, payload.left)
    if (payload.type === 'lands') return await setManualLands(state, payload.manual)
    if (payload.type === 'sleeve') return await setSleeve(state, table, payload.sleeve)
    const action = payload.action as Record<string, unknown> | undefined
    // Before the turn passes, the others are asked whether they act in the end step.
    if (payload.type === 'action' && action?.type === 'pass' && openEndStep(table, state.key, audienceOf(table).online)) {
      table.updatedAt = Date.now()
      return await settleEndStep(table.id)
    }
    if (payload.type === 'action' && typeof action?.type === 'string' && CHECKPOINTED.has(action.type)) {
      await checkpointAction(state, table, (next, online) => applyTableAction(next, state.key, action, online))
      // Someone the end step waited for may have conceded.
      return await settleEndStep(table.id)
    }
    if (payload.type !== 'action' || !applyTableAction(table, state.key, action, audienceOf(table).online)) {
      return send(peer, { type: 'error', message: 'That action is unavailable.' })
    }
    table.updatedAt = Date.now()
    if (action?.type === 'endStep') return await settleEndStep(table.id)
    broadcastTable(table)
    publishPresence()
  },
  close(peer) {
    clearRealtimeAuthTimer(peer)
    const state = peers.get(peer.id)
    if (!state) return
    peers.delete(peer.id)
    hideCursor(state)
    const pod = pods.get(state.key)
    if (pod?.ready.get(state.key) === state) pod.ready.delete(state.key)
    const room = state.table ? tables.get(state.table) : undefined
    // The visitor left the cow level: unless they are back soon (a reload), it is over.
    if (room && cowLevels.has(room.id)) {
      if (!state.spectator && !audienceOf(room).online.has(state.key) && !cowLeaving.has(room.id)) {
        cowLeaving.set(room.id, setTimeout(() => {
          cowLeaving.delete(room.id)
          if (!audienceOf(room).online.has(state.key)) endCowLevel(room.id)
        }, COW_LEAVE_MS))
      }
      broadcastTable(room)
      publishPresence()
      return noticeKingPresence()
    }
    if (room) {
      if (state.spectator) noteSpectatorLeft(room.id, state.key)
      // Their last connection to the table: they dropped out (NO INTERNET, server/utils/noInternet).
      if (!state.spectator && ![...peers.values()].some(other => other.table === room.id && other.key === state.key && !other.spectator)) {
        noteTableLeft(room, state.key)
      }
      // Maybe one player is left alone at the table now (WHERE IS EVERYBODY?, server/utils/travolta).
      noteAloneAtTable(room, audienceOf(room).online)
      broadcastTable(room)
      // A restart or a result waiting on a player who just left goes on without them: it goes
      // through if they were the last one, and otherwise waits on fewer players.
      const waitsOn = (vote?: { required: string[], accepted: string[] }) =>
        Boolean(vote?.required.includes(state.key) && !vote.accepted.includes(state.key))
      const settles = !pendingWrites.has(room.id) && !audienceOf(room).online.has(state.key) &&
        (waitsOn(room.restartVote) || waitsOn(room.finishVote))
      if (settles) {
        void checkpointAction(undefined, room, (next, online) => {
          settleRestartVote(next, online)
          return true
        })
      }
      void settleEndStep(room.id)
    }
    publishPresence()
    // Left: the app remembers the forgotten player (THE FORGOTTEN KING, server/utils/forgottenKing).
    noticeKingPresence()
  },
})
