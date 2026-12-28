import { connectToDatabase } from '../utils/mongoose'
import { Rules } from '../models/Rules'
import { getPlayerSession, isAdminUser } from '../utils/playerAuth'

// Pictures are stored in the texts, and MongoDB takes documents up to 16 MB.
const MAX_TEXT_BYTES = 15 * 1024 * 1024

type RuleSection = { title?: string; body?: string }

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const session = getPlayerSession(event)
  if (!session || !isAdminUser(config.admins, session.user)) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }

  const body = await readBody<{ rules?: { title?: string; subtitle?: string; sections?: RuleSection[] } }>(event)
  const rules = body.rules
  const title = rules?.title?.trim()
  const subtitle = sanitizeRichText(rules?.subtitle ?? '')
  const sections = (rules?.sections ?? []).map((section) => ({
    title: section.title?.trim() ?? '',
    body: sanitizeRichText(section.body ?? ''),
  }))

  if (!title || !subtitle || sections.some((section) => !section.title)) {
    throw createError({ statusCode: 400, statusMessage: 'Every rule heading is required.' })
  }

  if (Buffer.byteLength(JSON.stringify({ title, subtitle, sections })) > MAX_TEXT_BYTES) {
    throw createError({ statusCode: 413, statusMessage: 'The rules are too large to save: remove some pictures.' })
  }

  await connectToDatabase()
  const updated = await Rules.findOneAndUpdate(
    { key: 'league' },
    { $set: { key: 'league', title, subtitle, sections } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean()

  return {
    ok: true,
    rules: {
      title: updated.title,
      subtitle: updated.subtitle,
      sections: updated.sections.map((section) => ({ title: section.title, body: section.body })),
    },
  }
})

const ALLOWED_TAGS = new Set(['p', 'br', 'strong', 'b', 'em', 'i', 'h3', 'ul', 'ol', 'li'])

/** Only pictures inside the text itself; an SVG or a link to another site is dropped. */
const IMAGE_SOURCE = /\bsrc\s*=\s*"(data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/]+={0,2})"/i

function sanitizeRichText(value: string) {
  const withoutDangerousBlocks = value
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')

  // Spans are kept only when they link a setting (utils/ruleVariables): `<span data-setting="key">`.
  // Other spans go, and so does the closing tag that belongs to them.
  const openSpans: boolean[] = []
  return withoutDangerousBlocks
    .replace(/<(\/?)([a-z][a-z0-9]*)\b([^>]*)>/gi, (_tag, closing: string, rawName: string, attributes: string) => {
      const name = rawName.toLowerCase()
      if (name === 'span') {
        if (closing) return openSpans.pop() ? '</span>' : ''
        const key = /\bdata-setting\s*=\s*"([\w.-]+)"/i.exec(attributes)?.[1]
        if (/\/\s*$/.test(attributes)) return ''
        openSpans.push(Boolean(key))
        return key ? `<span data-setting="${key}">` : ''
      }
      if (name === 'img') {
        const source = closing ? undefined : IMAGE_SOURCE.exec(attributes)?.[1]
        return source ? `<img src="${source}" alt="">` : ''
      }
      return ALLOWED_TAGS.has(name) ? `<${closing}${name}>` : ''
    })
    // Anything else in angle brackets (`<!-- -->`, `< /p>`, …).
    .replace(/<(?!(?:\/?(?:p|br|strong|b|em|i|h3|ul|ol|li)|\/span|span data-setting="[\w.-]+"|img src="data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/=]+" alt="")>)[^>]*>/gi, '')
    .trim()
}
