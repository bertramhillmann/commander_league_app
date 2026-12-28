import mongoose, { Schema, type Model } from 'mongoose'

/** The standings players were last told about (see server/utils/placementChanges). One document: key 'league'. */
export interface IStandingsSnapshot {
  key: string
  /** Hash of what else decides the ranks (settings, dormant players, app build). */
  basis: string
  ranks: Array<{ playerKey: string, rank: number }>
  /** Goes up with every write, so only one app instance announces a change. */
  revision: number
}

const StandingsSnapshotSchema = new Schema<IStandingsSnapshot>({
  key: { type: String, required: true, unique: true },
  basis: { type: String, required: true },
  ranks: { type: [new Schema({ playerKey: { type: String, required: true }, rank: { type: Number, required: true } }, { _id: false })], default: [] },
  revision: { type: Number, required: true },
}, { collection: 'standingssnapshots', versionKey: false })

export const StandingsSnapshot: Model<IStandingsSnapshot> =
  mongoose.models.StandingsSnapshot ?? mongoose.model<IStandingsSnapshot>('StandingsSnapshot', StandingsSnapshotSchema)
