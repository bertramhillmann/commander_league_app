import mongoose from 'mongoose'

let connecting: Promise<typeof mongoose> | undefined

export async function connectToDatabase(): Promise<void> {
  if (mongoose.connection.readyState === 1) return
  if (!connecting) {
    const uri = useRuntimeConfig().mongodbUri
    if (!uri) throw new Error('MONGODB_URI is not set in environment variables')
    connecting = mongoose.connect(uri).finally(() => {
      connecting = undefined
    })
  }
  await connecting
}
