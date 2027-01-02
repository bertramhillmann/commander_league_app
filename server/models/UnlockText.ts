import mongoose, { Schema, type Model } from 'mongoose'
import type { UnlockId } from '~/utils/unlocks'

/**
 * The editor's changes to one unlock's texts (/admin/unlocks, server/utils/unlockTexts): only the
 * fields changed from the registry (utils/unlocks) and the test checklist (server/utils/unlockTestNotes)
 * are set; a field left out uses the default. Kept apart from the Unlock documents, which only
 * grantUnlock and the mechanics write.
 */
export interface IUnlockText {
  key: UnlockId
  label?: string
  how?: string
  missiveTitle?: string
  missiveMessage?: string
  testNote?: string
  /** Ticked as tested on /admin/unlocks. */
  tested?: boolean
  updatedAt?: Date
}

const UnlockTextSchema = new Schema<IUnlockText>({
  key: { type: String, required: true, unique: true },
  label: String,
  how: String,
  missiveTitle: String,
  missiveMessage: String,
  testNote: String,
  tested: Boolean,
  updatedAt: Date,
}, { collection: 'unlocktexts', versionKey: false })

export const UnlockText: Model<IUnlockText> =
  mongoose.models.UnlockText ?? mongoose.model<IUnlockText>('UnlockText', UnlockTextSchema)
