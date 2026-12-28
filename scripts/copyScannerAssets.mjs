// Copies the files the card scanner loads at runtime into public/, so it never
// fetches them from a CDN. That keeps it working in the packaged Android/iOS app
// and offline. Runs on every npm install.
//   public/ocr     text recognition (tesseract.js)
//   public/opencv  card detection for sweep scanning (OpenCV.js)
import { copyFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const modules = join(root, 'node_modules')
const publicDir = join(root, 'public')

// The scanner only runs tesseract's LSTM engine: the worker picks one of these three
// cores by the device's WebAssembly features (relaxed SIMD, SIMD, plain). Each has
// its wasm embedded, so a device downloads one ~4 MB file.
const files = [
  ['tesseract.js/dist/worker.min.js', 'ocr/worker.min.js'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'ocr/core/tesseract-core-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'ocr/core/tesseract-core-simd-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'ocr/core/tesseract-core-relaxedsimd-lstm.wasm.js'],
  ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'ocr/lang/eng.traineddata.gz'],
  // One file with its wasm embedded (11 MB, about 3 MB compressed); loaded only for sweep scanning.
  ['@techstark/opencv-js/dist/opencv.js', 'opencv/opencv.js'],
]

let copied = 0
for (const [from, to] of files) {
  const source = join(modules, from)
  if (!existsSync(source)) {
    console.warn(`[scanner] Missing ${from}: the card scanner needs it.`)
    continue
  }
  mkdirSync(dirname(join(publicDir, to)), { recursive: true })
  copyFileSync(source, join(publicDir, to))
  copied++
}
console.log(`[scanner] Copied ${copied}/${files.length} scanner files to public/`)
