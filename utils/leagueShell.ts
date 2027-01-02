/**
 * Whether a page shows the league's top menu and computes the league (app.vue): not full-screen
 * pages (`definePageMeta({ standalone: true })`), admin pages, the login or a game table. The chat
 * unlocks (Quiet, Stanley, Vlad) only start on these pages.
 */
export function usesLeagueShell(route: { path: string, meta: Record<string, unknown> }) {
  return route.meta.standalone !== true && !route.path.startsWith('/admin') && route.path !== '/login' && !route.path.startsWith('/play/table/')
}
