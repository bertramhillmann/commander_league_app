import type { CursorSpot } from '~/utils/play'

// One colour per player, by their place in the player list: pointers, pings and bubbles agree.
export const PLAYER_COLORS = ['#4fc3f7', '#ff8a65', '#9ccc65', '#ba68c8', '#ffd54f', '#f06292']
export function playerColor(players: readonly { key: string }[], key: string | undefined) {
  const index = players.findIndex(player => player.key === key)
  return PLAYER_COLORS[Math.max(0, index) % PLAYER_COLORS.length]!
}

// A card's size on a battlefield (its `.seat__area`) in percent of it, from the seat's probe card.
export function cardPercentIn(area: HTMLElement | null | undefined) {
  const probe = area?.querySelector<HTMLElement>('.seat__probe')
  return probe && area!.offsetWidth && area!.offsetHeight
    ? { w: probe.offsetWidth / area!.offsetWidth * 100, h: probe.offsetHeight / area!.offsetHeight * 100 }
    : undefined
}

// Where a spot is on your screen right now, with your zoom, and how big a card is drawn there.
export function locateSpot(viewport: HTMLElement | undefined, spot: CursorSpot) {
  if (!viewport) return undefined
  const seat = spot.seat ? viewport.querySelector(`[data-seat="${CSS.escape(spot.seat)}"]`) : undefined
  if ('zone' in spot) {
    const target = spot.zone === 'stack'
      ? document.querySelector('.stack-rail') ?? document.querySelector('[data-cursor-stack]')
      : seat?.querySelector(`[data-zone="${spot.zone}"]`)
    const bounds = target?.getBoundingClientRect()
    if (!bounds?.width) return undefined
    const probe = (seat ?? viewport).querySelector('.seat__probe')?.getBoundingClientRect()
    const width = (probe?.width || 63) * 0.8
    return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2, width, height: width * 1.397, flip: false }
  }
  const area = seat?.querySelector<HTMLElement>('.seat__area')
  const bounds = area?.getBoundingClientRect()
  if (!area || !bounds?.width) return undefined
  const flip = area.classList.contains('seat__area--mirrored')
  const probe = area.querySelector('.seat__probe')?.getBoundingClientRect()
  const width = probe?.width || 63
  return {
    x: bounds.left + spot.x / 100 * bounds.width,
    y: flip ? bounds.bottom - spot.y / 100 * bounds.height : bounds.top + spot.y / 100 * bounds.height,
    width,
    height: probe?.height || width * 1.397,
    flip,
  }
}
