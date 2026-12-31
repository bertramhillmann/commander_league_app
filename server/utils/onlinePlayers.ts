/**
 * Who is online right now, as the players widget counts it: the app visible somewhere, or seated
 * at a running game. Kept by the play socket (server/api/play-socket.ts), which knows the presence;
 * other server code reads it here without importing the socket handler.
 */
export type OnlinePlayer = { key: string, name: string }

let source: () => OnlinePlayer[] = () => []

/** Called once by the play socket. */
export function provideOnlinePlayers(list: () => OnlinePlayer[]) {
  source = list
}

/** Everyone online now, once each, by nameKey. */
export function onlinePlayers(): OnlinePlayer[] {
  return source()
}
