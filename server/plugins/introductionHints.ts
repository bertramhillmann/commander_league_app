/**
 * Nuxt hints the browser to prefetch every picture the app's entry refers to (portraits,
 * rank badges), about 1 MB. Visitors of the introduction never see them, so it goes without.
 */
export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('render:html', (html, { event }) => {
    if (event.path.split(/[?#]/)[0] !== '/introduction') return
    html.head = html.head.map(part => part.replace(/<link rel="prefetch" as="image"[^>]*>\s*/g, ''))
  })
})
