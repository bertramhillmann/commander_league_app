import mongoose from 'mongoose'
import { randomUUID } from 'node:crypto'
import { config, type Config } from './config'
import { adapter, check, Failure } from './api'

export const api = adapter(config)
export const now = () => Date.now()
export const identity = (c: Config) => [c.app,c.guild,c.member].join('/')
export const audience = (c: Config) => [c.app,c.guild,c.log,c.reader].join('/')
export function clean(text: string) {
  return text.replace(/https?:\S+|\S+@\S+|\d{16,}/gi,'…').replace(/[^\p{L}\p{N} .·()-]/gu,' ').slice(0,200)
}
export function event(title: string, text: string, color = 0x55ad77, at = now()) {
  return { nonce: randomUUID().replaceAll('-','').slice(0,24), audience: audience(config), title, text: clean(text), color, at }
}
export type Entry = ReturnType<typeof event>
export interface Job {
  _id: string
  target: string
  due: number
  lease?: string
  until?: number
  attempts?: number
  error?: string
  events?: Entry[]
  sending?: string
  sendAfter?: number
  delivery?: string
  delivered?: number
  retries?: number
}
export interface Link extends Job {
  key?: string
  name: string
  username: string
  version: string
  status?: string
  checked?: number
  managed?: boolean
  granting?: boolean
  rooms?: string[]
}
export interface Room extends Job {
  arena: string
  judge: string
  keys: string[]
  names: string[]
  started: number
  seats?: string[]
  channel?: string
  creating?: boolean
  ready?: boolean
  published?: boolean
  closed?: number
  cleanup?: number
  done?: boolean
  rehearsal?: boolean
}
interface Attempt {
  _id: string
  expires: Date
  key: string
  session: string
  target: string
  callback: string
  verifier: string
  action: 'link' | 'join' | 'both'
  version?: string
}
export function db() {
  const mongo = mongoose.connection.db!
  return {
    links: mongo.collection<Link>('discordLinks'),
    rooms: mongo.collection<Room>('discordRooms'),
    attempts: mongo.collection<Attempt>('discordAttempts'),
    states: mongo.collection<{ _id: string, discord?: { target: string, arena: string, judge: string, names: string[], keys: string[], started: number }, terminal?: { at: number, discard: boolean, result: string } }>('runningGameStates'),
  }
}
let indexes: Promise<unknown> | undefined
export function prepare() {
  const { links, attempts, rooms } = db()
  return indexes ??= Promise.all([
    links.createIndex({ key: 1 }, { unique: true, partialFilterExpression: { key: { $type: 'string' } } }),
    attempts.createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
    links.createIndex({ due: 1 }), rooms.createIndex({ due: 1 }),
    rooms.createIndex({ channel: 1 }, { unique: true, sparse: true }),
  ]).catch(e => { indexes = undefined; throw e })
}
export const free = () => ({ $or: [{ until: { $exists: false } }, { until: { $lte: now() } }] })
export const release = { until: '', lease: '' } as const
export const lease = () => ({ lease: randomUUID(), until: now() + 120000 })
export function failure(e: unknown, attempts: number) {
  const message = e instanceof Failure ? e.message : 'Service unavailable'
  const delay = Math.max(e instanceof Failure ? e.delay : 0, Math.min(600000, 5000 * 2 ** Math.min(7,attempts)))
  return { error: message, attempts: attempts + 1, due: now() + delay }
}
export function assertTarget(job: Job) {
  check(job.target === identity(config), 'Installation changed. Review original target')
}
