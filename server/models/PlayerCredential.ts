import mongoose, { Schema, type Model } from 'mongoose'

/**
 * A player's database password. Kept apart from Player so no endpoint that
 * returns player documents can ever include the hash.
 */
export interface IPlayerCredential {
  nameKey: string
  /** scrypt$N$r$p$salt$hash, see server/utils/passwords.ts */
  passwordHash: string
  mustChangePassword: boolean
  passwordChangedAt?: Date
}

const PlayerCredentialSchema = new Schema<IPlayerCredential>({
  nameKey: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true },
  mustChangePassword: { type: Boolean, required: true, default: false },
  passwordChangedAt: Date,
}, { collection: 'playerCredentials', versionKey: false, timestamps: true })

export const PlayerCredential: Model<IPlayerCredential> =
  mongoose.models.PlayerCredential ?? mongoose.model<IPlayerCredential>('PlayerCredential', PlayerCredentialSchema)
