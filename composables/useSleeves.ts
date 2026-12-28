import type { InjectionKey, Ref } from 'vue'
import type { SleeveBorder, TablePlayer, TableSleeve } from '~/utils/play'

// The table hands every card back the sleeve of the card's owner.
const SLEEVES: InjectionKey<(owner: string | undefined) => TableSleeve | undefined> = Symbol('sleeves')

// Sleeve images that did not load: cards in them show the plain Magic back instead.
const failedSleeves = reactive(new Set<string>())

export function markSleeveFailed(image: string) {
  failedSleeves.add(image)
}

export function provideSleeves(players: Ref<TablePlayer[]>) {
  const byKey = computed(() => new Map(players.value.flatMap(player => player.sleeve ? [[player.key, player.sleeve] as const] : [])))
  const sleeveOf = (owner: string | undefined) => {
    const sleeve = owner ? byKey.value.get(owner) : undefined
    return sleeve && !failedSleeves.has(sleeve.image) ? sleeve : undefined
  }
  provide(SLEEVES, sleeveOf)
  return sleeveOf
}

export function useSleeveOf() {
  return inject(SLEEVES, () => undefined)
}

// Sleeve borders match the art: a dark picture gets a black border, a bright one a white
// border. Only the outer band of the art is measured, since that is where it meets the border.
// Undefined when the image cannot be read, which happens for hosts that do not allow it (CORS).
export function detectSleeveBorder(url: string): Promise<SleeveBorder | undefined> {
  return new Promise((resolve) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.referrerPolicy = 'no-referrer'
    image.onerror = () => resolve(undefined)
    image.onload = () => {
      try {
        const width = 50
        const height = 70
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext('2d', { willReadFrequently: true })
        if (!context || !image.naturalWidth || !image.naturalHeight) return resolve(undefined)
        // Cropped like the sleeve shows it: the art covers the card.
        const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight)
        const drawnWidth = image.naturalWidth * scale
        const drawnHeight = image.naturalHeight * scale
        context.drawImage(image, (width - drawnWidth) / 2, (height - drawnHeight) / 2, drawnWidth, drawnHeight)
        const { data } = context.getImageData(0, 0, width, height)
        const band = 0.15
        let sum = 0
        let count = 0
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const inner = x >= width * band && x < width * (1 - band) && y >= height * band && y < height * (1 - band)
            if (inner) continue
            const index = (y * width + x) * 4
            sum += 0.2126 * data[index]! + 0.7152 * data[index + 1]! + 0.0722 * data[index + 2]!
            count++
          }
        }
        resolve(count && sum / count / 255 >= 0.5 ? 'white' : 'black')
      } catch {
        resolve(undefined)
      }
    }
    image.src = url
  })
}
