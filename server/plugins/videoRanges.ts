import type { H3Event } from 'h3'
import { getRequestHeader, getResponseHeader, getResponseStatus, setResponseHeaders, setResponseStatus } from 'h3'

/**
 * Nitro sends static files whole, whatever part was asked for. Safari (every browser on an
 * iPhone) plays no video from a server that ignores ranges, so the clips are cut here.
 */
export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('beforeResponse', async (event, response) => {
    if (!event.path.startsWith('/tour/') || getResponseHeader(event, 'content-type') !== 'video/mp4') return
    // A HEAD request, a 304 and an error have nothing to cut.
    if (event.method !== 'GET' || getResponseStatus(event) !== 200) return
    const video = await response.body
    if (Buffer.isBuffer(video)) response.body = cutVideo(event, video)
  })
})

function cutVideo(event: H3Event, video: Buffer) {
  setResponseHeaders(event, { 'Accept-Ranges': 'bytes' })
  const range = /^bytes=(\d*)-(\d*)$/.exec(getRequestHeader(event, 'range') ?? '')
  const ifRange = getRequestHeader(event, 'if-range')
  // Several ranges at once, or a range of an older file: the whole file is a valid answer.
  if (!range || (!range[1] && !range[2]) || (ifRange && ifRange !== getResponseHeader(event, 'etag'))) return video

  const last = video.length - 1
  // "-500" is the last 500 bytes.
  const start = range[1] ? Number(range[1]) : Math.max(0, video.length - Number(range[2]))
  const end = range[1] && range[2] ? Math.min(Number(range[2]), last) : last
  if (start > end) {
    setResponseStatus(event, 416)
    setResponseHeaders(event, { 'Content-Range': `bytes */${video.length}`, 'Content-Length': 0 })
    return ''
  }
  setResponseStatus(event, 206)
  setResponseHeaders(event, { 'Content-Range': `bytes ${start}-${end}/${video.length}`, 'Content-Length': end - start + 1 })
  return video.subarray(start, end + 1)
}
