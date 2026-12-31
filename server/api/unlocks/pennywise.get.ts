import { noStore, requirePlayerSession } from '../../utils/playerAuth'
import { balloonFloats } from '../../utils/pennywise'

/** WE ALL FLOAT DOWN HERE: whether the balloon floats at the end of the game list (server/utils/pennywise). */
export default defineEventHandler(async (event) => {
  noStore(event)
  requirePlayerSession(event)
  return { free: await balloonFloats() }
})
