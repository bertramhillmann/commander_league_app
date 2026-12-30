import { status } from '../../discord/account'
export default defineEventHandler(e => status(e).catch(() => ({ state: 'unavailable' })))
