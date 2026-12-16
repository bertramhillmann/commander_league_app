import type { OcrWord } from './ocr'

// Text recognition by the phone itself (Google ML Kit), in the Android app. It is made
// for camera pictures: faster and surer than tesseract.js, and it reads a whole frame
// at once. The plugin only takes a file, so each picture is written to the app's cache
// folder first. On the website, and in an app built before the plugins were added,
// loadNativeText() says no and tesseract.js reads instead (see ocr.ts).

const FOLDER = 'scanner'
/** File names in turn: more than are ever read at the same time. */
const FILES = 16
const JPEG_QUALITY = 0.9
/** ML Kit's word boxes leave room above and below the letters: capitals are about this share of the box. */
const LETTER_OF_BOX = 0.78

async function loadPlugins() {
  const { Capacitor } = await import('@capacitor/core')
  if (!Capacitor.isNativePlatform()) return null
  if (!Capacitor.isPluginAvailable('TextRecognition') || !Capacitor.isPluginAvailable('Filesystem')) return null
  const [{ TextRecognition }, { Filesystem, Directory }] = await Promise.all([
    import('@capacitor-mlkit/text-recognition'),
    import('@capacitor/filesystem'),
  ])
  // In an object: a plugin returned by itself from an async function would be asked for a then().
  return { TextRecognition, Filesystem, directory: Directory.Cache }
}

type Plugins = NonNullable<Awaited<ReturnType<typeof loadPlugins>>>
let plugins: Plugins | null = null
let nextFile = 0
/** The clearing up of the last scanner, which a new one has to wait for: both use the same folder. */
let disposing: Promise<unknown> = Promise.resolve()

/** Whether the phone can read text itself. Reads a blank picture once, so the first card does not wait for ML Kit to start. */
export async function loadNativeText(): Promise<boolean> {
  try {
    await disposing
    plugins = await loadPlugins()
    if (!plugins) return false
    const blank = document.createElement('canvas')
    blank.width = blank.height = 64
    const context = blank.getContext('2d')!
    context.fillStyle = '#fff'
    context.fillRect(0, 0, 64, 64)
    await readNativeLines(blank)
    return true
  } catch (error) {
    console.warn('[Scanner] The phone\'s text recognition does not work, using tesseract.js', error)
    plugins = null
    return false
  }
}

async function toBase64(canvas: HTMLCanvasElement): Promise<string> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY))
  if (!blob) throw new Error('The picture could not be encoded')
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve((reader.result as string).split(',')[1] ?? '')
    reader.onerror = () => reject(reader.error ?? new Error('The picture could not be encoded'))
    reader.readAsDataURL(blob)
  })
}

/** The lines of text in a picture, each as its words from left to right; boxes in the picture's pixels. */
export async function readNativeLines(canvas: HTMLCanvasElement): Promise<OcrWord[][]> {
  if (!plugins) throw new Error('The phone\'s text recognition is not loaded')
  const { TextRecognition, Filesystem, directory } = plugins
  const path = `${FOLDER}/read-${nextFile++ % FILES}.jpg`
  const { uri } = await Filesystem.writeFile({ path, data: await toBase64(canvas), directory, recursive: true })
  const { blocks } = await TextRecognition.processImage({ path: uri })
  return blocks.flatMap((block) => block.lines).map((line) => line.elements.flatMap((element): OcrWord[] => {
    const box = element.boundingBox
    if (!box) return []
    const [topLeft, , , bottomLeft] = element.cornerPoints ?? []
    // Along the letters, not straight up: a tilted word's box is taller than its letters.
    const height = topLeft && bottomLeft ? Math.hypot(bottomLeft.x - topLeft.x, bottomLeft.y - topLeft.y) : box.bottom - box.top
    return [{
      text: element.text,
      confidence: 100,
      bbox: { x0: box.left, y0: box.top, x1: box.right, y1: box.bottom },
      letterHeight: height * LETTER_OF_BOX,
    }]
  })).filter((line) => line.length)
}

/** Deletes the pictures written for reading (the scanner closed). */
export async function disposeNativeText() {
  if (!plugins) return
  const { Filesystem, directory } = plugins
  plugins = null
  disposing = Filesystem.rmdir({ path: FOLDER, directory, recursive: true }).catch(() => {})
  await disposing
}
