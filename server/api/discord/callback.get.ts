import { complete } from '../../discord/account'
export default defineEventHandler(async e => {
  setResponseHeader(e,'Referrer-Policy','no-referrer')
  const { state, code } = getQuery(e)
  const result = await complete(e,state,code).then(() => 'checked', () => 'failed')
  return sendRedirect(e,'/account?discord=' + result + '#discord',303)
})
