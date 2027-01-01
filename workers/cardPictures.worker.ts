import { createPictureEngine, type PictureEngine, type PictureReply, type PictureRequest } from '~/utils/scanner/pictureLook'

// The card scanner's picture recognition, off the page's thread (see
// utils/scanner/setRecognizer.ts, which starts this worker and talks to it).

export type CardPicturesRequest =
  /** The set's index: its stored descriptions and, per picture, which card it shows by name. */
  | { type: 'load', id: number, bytes: ArrayBuffer, groups: Int32Array }
  | { type: 'look', id: number, request: PictureRequest }

export type CardPicturesResponse =
  | { type: 'loaded', id: number }
  | { type: 'looked', id: number, reply: PictureReply | null }
  | { type: 'error', id: number, message: string }

let engine: PictureEngine | null = null

self.onmessage = (event: MessageEvent<CardPicturesRequest>) => {
  const message = event.data
  const answer = (response: CardPicturesResponse) => (self as unknown as Worker).postMessage(response)
  try {
    if (message.type === 'load') {
      engine = createPictureEngine(new Int8Array(message.bytes), message.groups)
      answer({ type: 'loaded', id: message.id })
    } else if (message.type === 'look') {
      if (!engine) throw new Error('No set is loaded')
      answer({ type: 'looked', id: message.id, reply: engine.look(message.request) })
    }
  } catch (error) {
    answer({ type: 'error', id: message.id, message: String((error as Error)?.message ?? error) })
  }
}
