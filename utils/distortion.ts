/**
 * THE GREAT DISTORTION (components/UI/KozilekDistortion): takes letters out of every text on the page
 * (text nodes and placeholders), and keeps taking them out of whatever Vue writes later, until
 * `stop` puts every text back. Elements matching `skip` (and scripts, styles) are left alone.
 */
export function distortPage(root: HTMLElement, skip: string) {
  let pattern: RegExp | null = null
  /** The text as the app wrote it, and as shown now. */
  const originals = new WeakMap<Node, string>()
  const shown = new WeakMap<Node, string>()
  const touched = new Set<Node>()

  const left = (element: Element | null) => !element || element.closest(`script, style, textarea, ${skip}`) !== null

  function apply(node: Text) {
    if (left(node.parentElement)) return
    const current = node.nodeValue ?? ''
    // The app wrote something new since.
    if (shown.get(node) !== current) originals.set(node, current)
    const original = originals.get(node) ?? current
    const next = pattern ? original.replace(pattern, '') : original
    if (next !== current) node.nodeValue = next
    shown.set(node, next)
    touched.add(node)
  }

  function applyPlaceholder(element: Element) {
    if (left(element)) return
    const current = element.getAttribute('placeholder') ?? ''
    if (shown.get(element) !== current) originals.set(element, current)
    const original = originals.get(element) ?? current
    const next = pattern ? original.replace(pattern, '') : original
    if (next !== current) element.setAttribute('placeholder', next)
    shown.set(element, next)
    touched.add(element)
  }

  function walk(from: Node) {
    if (from.nodeType === Node.TEXT_NODE) return apply(from as Text)
    if (!(from instanceof Element)) return
    if (from.hasAttribute('placeholder')) applyPlaceholder(from)
    const texts = document.createTreeWalker(from, NodeFilter.SHOW_TEXT)
    for (let node = texts.nextNode(); node; node = texts.nextNode()) {
      if ((node.nodeValue ?? '').trim()) apply(node as Text)
    }
    for (const element of from.querySelectorAll('[placeholder]')) applyPlaceholder(element)
  }

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'characterData') apply(record.target as Text)
      else if (record.type === 'attributes') applyPlaceholder(record.target as Element)
      else record.addedNodes.forEach(walk)
    }
  })

  return {
    /** Takes out what `next` matches (null: nothing), everywhere. */
    set(next: RegExp | null) {
      pattern = next
      for (const node of touched) {
        if (!node.isConnected) touched.delete(node)
      }
      walk(root)
    },
    start(next: RegExp | null) {
      pattern = next
      walk(root)
      observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['placeholder'] })
    },
    /** Every text as the app wrote it. */
    stop() {
      observer.disconnect()
      pattern = null
      for (const node of touched) {
        if (!node.isConnected) continue
        if (node.nodeType === Node.TEXT_NODE) apply(node as Text)
        else applyPlaceholder(node as Element)
      }
      touched.clear()
    },
  }
}
