import { EventArtwork } from '../../../models/EventArtwork'
import { connectToDatabase } from '../../../utils/mongoose'

/** The picture of a draft event. A new picture gets a new id, so browsers may keep it. */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id') ?? ''
  if (!/^[a-f0-9]{24}$/i.test(id)) throw createError({ statusCode: 404, statusMessage: 'Picture not found' })

  await connectToDatabase()
  const artwork = await EventArtwork.findById(id)
  if (!artwork) throw createError({ statusCode: 404, statusMessage: 'Picture not found' })
  setResponseHeaders(event, {
    'Content-Type': artwork.type,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
  })
  return artwork.data
})
