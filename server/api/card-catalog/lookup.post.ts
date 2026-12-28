import { resolveCatalogCards } from '../../utils/cardCatalog'

export default defineEventHandler(async event => {
  const body = await readBody(event)
  if (!Array.isArray(body?.identifiers) || body.identifiers.length > 75) {
    throw createError({ statusCode: 400, statusMessage: 'Send up to 75 card identifiers' })
  }
  const identifiers = body.identifiers.map((item: { name?: unknown, setCode?: unknown, id?: unknown } | null) => {
    const name = typeof item?.name === 'string' ? item.name.trim() : ''
    const setCode = typeof item?.setCode === 'string' ? item.setCode.trim() : undefined
    const id = typeof item?.id === 'string' ? item.id.trim() : undefined
    if ((!name && !id) || name.length > 200 || (setCode && !/^[a-z0-9]{2,8}$/i.test(setCode))
      || (id && !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid card identifier' })
    }
    return { name, setCode, id }
  })
  return await resolveCatalogCards(identifiers, body.wait === true && identifiers.length <= 2)
})
