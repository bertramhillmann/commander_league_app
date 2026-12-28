/**
 * Pictures in rich texts are stored inside the HTML as base64 data URLs, so they
 * are shrunk to what a page shows before they go into the text.
 */
const MAX_SIDE = 1200
/** Files up to this size stay as they are when they fit (keeps small GIFs animated). */
const KEEP_BELOW_BYTES = 200 * 1024

export const RICH_TEXT_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']

export async function toRichTextImage(file: File): Promise<string> {
  const picture = await createImageBitmap(file)
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(picture.width, picture.height))
    if (scale === 1 && file.size <= KEEP_BELOW_BYTES && RICH_TEXT_IMAGE_TYPES.includes(file.type)) {
      return await readAsDataUrl(file)
    }

    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(picture.width * scale))
    canvas.height = Math.max(1, Math.round(picture.height * scale))
    const context = canvas.getContext('2d')!
    context.drawImage(picture, 0, 0, canvas.width, canvas.height)
    const webp = canvas.toDataURL('image/webp', 0.85)
    if (webp.startsWith('data:image/webp')) return webp

    // Safari cannot write WebP. JPEG has no transparency: see-through parts get the page's colour.
    context.globalCompositeOperation = 'destination-over'
    context.fillStyle = '#0a0908'
    context.fillRect(0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.85)
  } finally {
    picture.close()
  }
}

function readAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}
