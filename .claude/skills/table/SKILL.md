---
name: table
description: Context for changing the online game table at /play/table/[id]: the shared fixed table where a pod plays Commander live over a WebSocket (cards, zones, life, mana, attacks, log, emotes, cursors, turn passing, keyboard shortcuts). Use when the user types /table, or asks for a change to the play table, a table action, a seat, a zone, a table shortcut or the table's toolbar, settings or log.
---

# The play table (/play/table/[id])

The user wants to change the live game table. Assume every request in this session is about the table unless they say otherwise. "The table", "my seat", "the log", "the HUD", "the scry zone" and so on all mean this feature.

## First, every time: which folder?

Table work has lived in two folders, and other agents edit them at the same time:

- **Main folder** `c:\Users\bertr\Desktop\Work\cmd_app`, branch `2027` (pushed and deployed from here).
- **Worktree** `c:\Users\bertr\Desktop\Work\cmd_app-table-change`, local branch `demo-2027`. It serves **localhost:3004** against the demo database (docker `cmd-demo-mongo`, port 27027) with seeded running tables. Logins use password `demo`; the user plays there as Birt, so test as another player (Lars, Robert, Moritz…).

Before editing, run `git status` and `git log --oneline -3` in both folders. The folders drift: copy a file from one to the other only if its sole difference is your own change; otherwise hand-edit. Re-read a file right before editing it, and never stash, reset or check out someone else's work. If it is unclear which folder the user wants the change in, ask.

## How it is wired

| Part | File | What to know |
|---|---|---|
| Page | [pages/play/table/[id].vue](../../../pages/play/table/[id].vue) | ~8000 lines. `act(action)` sends a table action; the socket's `receive` handler replaces `state` wholesale on each `table` event; `onKey` is the keyboard handler and `CONTROL_GROUPS` is the in-app list of controls (keep both in step); `TABLE` holds the layout (field 1200×660 table px). |
| Socket client | [composables/usePlaySocket.ts](../../../composables/usePlaySocket.ts) | `/api/play-socket?table=<id>`, heartbeat, reconnect. |
| Shared types | [utils/play.ts](../../../utils/play.ts) | `PLAY_ZONES`, `TableAction` union, `PlayEvent`, emotes, cursors, felts, snap grids, `attackDamage`. |
| Colours | [utils/playSpot.ts](../../../utils/playSpot.ts) | `PLAYER_COLORS` by seat index, `playerColor()`: used for pointers, turn frame and turn wash. |
| Socket server | [server/api/play-socket.ts](../../../server/api/play-socket.ts) | Live tables in memory (`tables` Map). `message()` routes `{type}` messages; `action` goes to the engine; `broadcastTable` sends each peer its own view. `CHECKPOINTED` actions are saved to Mongo before broadcast. |
| Engine | [server/utils/playTable.ts](../../../server/utils/playTable.ts) | `PlayTable` type, `createPlayTable`, `applyTableAction` → `applyAction` switch, `viewPlayTable` (what each player may see: hides hands, library, scry zone), `finalPlayStats`. |
| Persistence | [server/utils/runningGameStates.ts](../../../server/utils/runningGameStates.ts) | Mongo `runningGameStates`, revision-checked checkpoints; finished games become a `Game` with `sourceTableId`. |
| Stats | [server/utils/playTally.ts](../../../server/utils/playTally.ts) | Per-player counts taken during play (feed the "At the Table" stat cards). |
| Components | `components/games/Play*.vue` | PlaySeat (a player's area), PlayCard, PlayLifeTile, PlayAttackLayer (attack arrows), PlayCursors, PlayEmotes/PlayEmoteTray, PlayTableTools, PlayTableSettings, PlayTurnClock, PlayFinishDialog, PlayIntro, PlaySleeve. |
| Getting in | /play ([pages/mmr-pod-finder.vue](../../../pages/mmr-pod-finder.vue), [components/games/gameMatchMaking.vue](../../../components/games/gameMatchMaking.vue), [composables/useReadyPod.ts](../../../composables/useReadyPod.ts)) | Pod → pick commander → ready → host launches → `launched` → navigate to /play/table/<id>. |

Zones (`PLAY_ZONES`): battlefield, hand, library (`library-top`), graveyard, exile, command, stack, look (the **scry zone**, private to its owner), highlight (public, large, over the owner's battlefield).

### Adding a new table action

1. Add its shape to `TableAction` in utils/play.ts.
2. Handle it in `applyAction` in server/utils/playTable.ts (validate the payload: it comes from the client; check the actor owns what they touch). If it should count in stats, tally it in playTally.ts.
3. If hidden information is involved, make sure `viewPlayTable` does not leak it to other players.
4. Add it to `CHECKPOINTED` in play-socket.ts only if it changes who is playing or resets the game (pass, concede, restart…).
5. Send it from the page with `act({ type: … })`. If it belongs in the log, add the log entry too.
6. If it has a key, add it to `onKey` and to `CONTROL_GROUPS`. Keys already taken: Alt, Esc, Ctrl+A/C/V, arrows, A, Shift+A, C, D, E, F, Shift+F, G, H, P, Shift+S, T, U, 0, Delete/Backspace. Check `onKey` for newer ones.

A message that is not a game action (like `playmat`, `sleeve`, `emote`) gets its own branch in `message()` instead.

## Decisions the user has made (keep them)

- **One fixed table for everyone** (tabletop-sim-like, not 3D), so mixed screens and tablets see the same layout. Players only zoom and drag; never lay things out relative to the viewer's screen size.
- Piles in one column. Portraits centred on the table corners, life row wedged into the table edge, rims red with danger. 3 players: the lone seat's felt spans its row with a dashed outline.
- HUD rests after 3 s idle (hand sinks, fades 3 s later). Turn panel on the right: Pass turn only on your turn, turn time always shown. Top bar: portraits with life on hover, chips under their owners, Ping all (blood drop; locked if any life is locked).
- Drop zones (highlight zone, wide-screen scry box) only appear when a dragged card comes **near** them, never at drag start. Highlight zone: square corners, middling size on screen whatever the zoom.
- Turn colours come from the seat's player colour (frame, flame, banner, a 1 s wash at 10%; on your own turn a flame runs once round the viewport).
- Add-mana buttons (W U B R G C) only on your own seat; click spends, right-click removes; cleared on pass and restart. Attack arrows are shared state and clear on pass.
- The word "modal" or "popup" on the table follows the `ui` skill.

## Testing

- No automated tests cover the table. Check changes in a real browser: :3004 (worktree) or an isolated copy; never point anything at the main folder's `.env` (the live DB), and never print it.
- Multi-player checks: open two or more Playwright contexts with different logins on the same demo table.
- Playwright drags on the table: `dragover` lags one move behind, so move the mouse once more before dropping.
- Navigate to `about:blank` before closing a Playwright browser, and let test WebSockets close cleanly before the process exits, or the :3004 dev server dies (ECONNRESET). If the port is dead, kill the node processes whose command line contains `--port 3004`; the restart loop brings it back.
- After engine changes, play the action through on a demo table with at least two players and check what each one sees.

## Working here

Follow CLAUDE.md's delegation rules: the page is huge, so send `scout` to find where something lives in it, and `implementer` for well-specified styling or small component changes. Engine rules, hidden information, checkpointing and anything touching saved games stay in the main session. Tell the user which folder you changed and whether :3004 shows it.
