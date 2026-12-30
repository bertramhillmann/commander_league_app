/**
 * Pointer handlers for a foil card: they set --mx/--my (percent) on the hovered element, which
 * <UIFoilSheen> reads. With `tilt` the card also turns a little towards the mouse, a toned-down
 * version of the shop's tilt (pages/shop.vue) and the stat cards (components/statistics/TableStatCards.vue).
 *
 * Put the handlers on a steady frame; `target` is a selector for the element inside it that gets
 * the variables and the tilt (default: the frame itself), so the measured bounds do not move.
 * Mouse only, and nothing at all under prefers-reduced-motion.
 */
export function useFoilTilt(options: { tilt?: boolean, target?: string } = {}) {
  const { tilt = false, target } = options

  const targetOf = (event: PointerEvent) => {
    const frame = event.currentTarget as HTMLElement
    return { frame, element: target ? frame.querySelector<HTMLElement>(target) : frame }
  }

  function onPointerMove(event: PointerEvent) {
    if (event.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const { frame, element } = targetOf(event)
    if (!element) return
    const bounds = frame.getBoundingClientRect()
    if (!bounds.width || !bounds.height) return
    const x = event.clientX - bounds.left - bounds.width / 2
    const y = event.clientY - bounds.top - bounds.height / 2
    if (tilt) {
      // A third of the shop's angle (log(hypot) * 3deg) and a scale of 1.03.
      const angle = Math.log(Math.max(1, Math.hypot(x, y)))
      element.style.transform = `perspective(900px) scale3d(1.03, 1.03, 1.03) rotate3d(${y / 100}, ${-x / 100}, 0, ${angle}deg)`
    }
    element.style.setProperty('--mx', `${((event.clientX - bounds.left) / bounds.width) * 100}%`)
    element.style.setProperty('--my', `${((event.clientY - bounds.top) / bounds.height) * 100}%`)
  }

  function onPointerLeave(event: PointerEvent) {
    const { element } = targetOf(event)
    if (!element) return
    element.style.removeProperty('transform')
    element.style.removeProperty('--mx')
    element.style.removeProperty('--my')
  }

  return { onPointerMove, onPointerLeave }
}
