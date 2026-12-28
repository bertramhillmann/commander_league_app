import { EventArtwork } from '../../../models/EventArtwork'
import { connectToDatabase } from '../../../utils/mongoose'
import { noStore, requireAdminSession } from '../../../utils/playerAuth'

const MAX_BYTES = 8 * 1024 * 1024

/** What the file is by its first bytes, whatever its name or the request says. */
function imageType(data: Buffer) {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg'
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return 'image/webp'
  return null
}

/**
 * Takes a picture for a draft event (the raw file as the body) and answers its id.
 * It belongs to an event once the dates are saved with it; others are cleaned up then.
 */
export default defineEventHandler(async (event) => {
  noStore(event)
  requireAdminSession(event)
  const tooLarge = () => createError({ statusCode: 413, statusMessage: 'The picture is too large: 8 MB at most.' })
  if (Number(getRequestHeader(event, 'content-length')) > MAX_BYTES) throw tooLarge()

  const data = await readRawBody(event, false)
  if (!data?.length) throw createError({ statusCode: 400, statusMessage: 'Choose a picture.' })
  if (data.length > MAX_BYTES) throw tooLarge()
  const type = imageType(data)
  if (!type) throw createError({ statusCode: 400, statusMessage: 'Only JPEG, PNG and WebP pictures can be used.' })

  await connectToDatabase()
  const saved = await EventArtwork.create({ type, data, createdAt: new Date() })
  return { id: saved._id.toString() }
})
