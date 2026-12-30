import { start } from '../../discord/account'
export default defineEventHandler(async e => {
  const body = await readBody(e)
  return start(e,body?.action).catch(() => { throw createError({ statusCode: 409, statusMessage: 'Discord action unavailable' }) })
})
