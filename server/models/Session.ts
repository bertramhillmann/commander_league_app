import mongoose, { Schema, type Model } from 'mongoose'

/**
 * A signed-in device. Only the SHA-256 hash of the session token is stored: the
 * raw token lives in the player's cookie (website) or app storage, never here.
 */
export interface ISession {
  tokenHash: string
  /** Internal player name (Player.name spelling at login). */
  user: string
  /** Player.nameKey, to end every session of one player. */
  userKey: string
  createdAt: Date
  lastUsedAt: Date
  expiresAt: Date
}

const SessionSchema = new Schema<ISession>({
  tokenHash: { type: String, required: true, unique: true },
  user: { type: String, required: true },
  userKey: { type: String, required: true, index: true },
  createdAt: { type: Date, required: true, default: Date.now },
  lastUsedAt: { type: Date, required: true, default: Date.now },
  expiresAt: { type: Date, required: true },
}, { collection: 'sessions', versionKey: false })

// MongoDB removes sessions on its own once they expire.
SessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

export const Session: Model<ISession> =
  mongoose.models.Session ?? mongoose.model<ISession>('Session', SessionSchema)
