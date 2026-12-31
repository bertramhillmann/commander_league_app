import mongoose, { Schema, type Model } from 'mongoose'
import type { UnlockId } from '~/utils/unlocks'

/**
 * One document per unlock (utils/unlocks), made the first time its mechanic is touched.
 * `ownerKey` is set once, by grantUnlock in server/utils/unlocks: the unique `key` and the
 * `ownerKey: null` condition make sure only one player can ever own it.
 */
export interface IUnlock {
  key: UnlockId
  /** nameKey of the player who found it; null while nobody has. */
  ownerKey: string | null
  ownerName?: string
  unlockedAt?: Date
  /** The mechanic's own progress, e.g. Tom's host for tonight (server/utils/tom). */
  state?: Record<string, unknown>
}

const UnlockSchema = new Schema<IUnlock>({
  key: { type: String, required: true, unique: true },
  ownerKey: { type: String, default: null },
  ownerName: String,
  unlockedAt: Date,
  state: { type: Schema.Types.Mixed, default: undefined },
}, { collection: 'unlocks', versionKey: false, minimize: false })

UnlockSchema.index({ ownerKey: 1 })

export const Unlock: Model<IUnlock> =
  mongoose.models.Unlock ?? mongoose.model<IUnlock>('Unlock', UnlockSchema)
