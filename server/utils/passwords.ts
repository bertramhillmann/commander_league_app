import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto'

// scrypt cost: about 32 MiB and a few dozen milliseconds per hash.
const COST = { N: 32768, r: 8, p: 1 }
const KEY_LENGTH = 32
const SALT_BYTES = 16

export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_LENGTH = 200

function derive(password: string, salt: Buffer, options: { N: number, r: number, p: number }) {
  const scryptOptions: ScryptOptions = { ...options, maxmem: 256 * options.N * options.r + 1024 * 1024 }
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, scryptOptions, (error, key) => (error ? reject(error) : resolve(key)))
  })
}

/** Why a new password is not acceptable, or null. */
export function passwordProblem(password: unknown): string | null {
  if (typeof password !== 'string') return 'Enter a password.'
  if (password.length < PASSWORD_MIN_LENGTH) return `Use at least ${PASSWORD_MIN_LENGTH} characters.`
  if (password.length > PASSWORD_MAX_LENGTH) return `Use at most ${PASSWORD_MAX_LENGTH} characters.`
  return null
}

export async function hashPassword(password: string) {
  const salt = randomBytes(SALT_BYTES)
  const key = await derive(password, salt, COST)
  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64url'), key.toString('base64url')].join('$')
}

export async function verifyPassword(password: string, stored: string | undefined | null) {
  if (typeof password !== 'string' || password.length > PASSWORD_MAX_LENGTH) return false
  const parts = (stored ?? '').split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false
  const [N, r, p] = parts.slice(1, 4).map(Number)
  // Refuse parameters no hash of ours has, so a damaged record cannot stall the server.
  if (!N || !r || !p || N > 2 ** 20 || (N & (N - 1)) !== 0 || r > 32 || p > 16) return false
  const salt = Buffer.from(parts[4]!, 'base64url')
  const expected = Buffer.from(parts[5]!, 'base64url')
  if (!salt.length || expected.length !== KEY_LENGTH) return false
  const actual = await derive(password, salt, { N, r, p })
  return timingSafeEqual(actual, expected)
}

let dummyHash: Promise<string> | undefined

/** Spends the same time as a real check, so a missing account does not answer faster. */
export async function verifyAgainstNothing(password: string) {
  dummyHash ??= hashPassword(randomBytes(16).toString('hex'))
  await verifyPassword(password, await dummyHash)
  return false
}

/** Constant-time comparison of two plain strings of any length. */
export function safeStringEqual(left: string, right: string) {
  const a = createHash('sha256').update(left, 'utf8').digest()
  const b = createHash('sha256').update(right, 'utf8').digest()
  return timingSafeEqual(a, b)
}

// No 0/O, 1/l/I: easy to read out or type from a note.
const READABLE = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/** 12 random readable characters in groups of four, e.g. "k7Pm-wQ3r-Zt9x". */
export function generateTemporaryPassword() {
  const groups: string[] = []
  for (let group = 0; group < 3; group++) {
    let text = ''
    for (let index = 0; index < 4; index++) text += READABLE[randomInt(READABLE.length)]
    groups.push(text)
  }
  return groups.join('-')
}
