/**
 * CORS for the future mobile app, whose bundled pages call /api from another
 * origin (e.g. capacitor://localhost) with `Authorization: Bearer`. Off unless
 * the env setting `appOrigins` lists origins. No credentials are allowed
 * cross-origin, so the website's cookie never works from another origin.
 */
let cached: { raw: string, origins: Set<string> } | undefined

function allowedOrigins(raw: string) {
  if (cached?.raw !== raw) {
    cached = { raw, origins: new Set(raw.split(/[,\s]+/).map(origin => origin.trim()).filter(Boolean)) }
  }
  return cached.origins
}

export default defineEventHandler((event) => {
  if (!event.path.startsWith('/api/')) return
  const origin = getRequestHeader(event, 'origin')
  if (!origin || !allowedOrigins(String(useRuntimeConfig(event).appOrigins ?? '')).has(origin)) return

  setResponseHeaders(event, {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '600',
    'Vary': 'Origin',
  })
  if (event.method === 'OPTIONS') {
    setResponseStatus(event, 204)
    return ''
  }
})
