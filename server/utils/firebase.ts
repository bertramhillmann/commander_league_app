import { createSign } from 'node:crypto'

// Firebase Cloud Messaging (HTTP v1), which carries push notifications to Android phones.
// The env setting `firebaseServiceAccount` holds the service account's key file: its JSON
// on one line, or that JSON as base64. Without it nothing is pushed.

type ServiceAccount = { project_id: string, client_email: string, private_key: string, token_uri: string }

export type FirebaseMessage = {
  token: string
  notification: { title: string, body: string }
  data?: Record<string, string>
  android?: Record<string, unknown>
}

let parsed: { source: unknown, account: ServiceAccount | null } | undefined
let access: { token: string, expiresAt: number } | undefined

function readAccount(source: unknown): ServiceAccount | null {
  if (!source) return null
  try {
    // Nuxt may hand over JSON from the environment as an object already.
    const text = typeof source === 'string' ? source.trim() : ''
    const value = typeof source === 'object'
      ? source
      : JSON.parse(text.startsWith('{') ? text : Buffer.from(text, 'base64').toString('utf8'))
    const { project_id, client_email, private_key, token_uri } = value as Partial<ServiceAccount>
    if (!project_id || !client_email || !private_key) throw new Error('fields are missing')
    return { project_id, client_email, private_key, token_uri: token_uri || 'https://oauth2.googleapis.com/token' }
  } catch {
    // Not the error itself: it could quote the key.
    console.warn('[Push] firebaseServiceAccount is not a valid service account key')
    return null
  }
}

function getAccount() {
  const source = useRuntimeConfig().firebaseServiceAccount as unknown
  if (!parsed || parsed.source !== source) parsed = { source, account: readAccount(source) }
  return parsed.account
}

export function isPushConfigured() {
  return Boolean(getAccount())
}

async function accessToken(account: ServiceAccount) {
  if (access && access.expiresAt > Date.now()) return access.token
  const now = Math.floor(Date.now() / 1000)
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: account.token_uri,
    iat: now,
    exp: now + 3600,
  })}`
  const signature = createSign('RSA-SHA256').update(unsigned).sign(account.private_key, 'base64url')
  const answer = await $fetch<{ access_token: string, expires_in: number }>(account.token_uri, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
    timeout: 10_000,
  })
  access = { token: answer.access_token, expiresAt: Date.now() + (answer.expires_in - 60) * 1000 }
  return access.token
}

/** Sends one message. 'gone': the app was uninstalled or its token replaced. Throws on any other failure. */
export async function sendFirebaseMessage(message: FirebaseMessage): Promise<'sent' | 'gone'> {
  const account = getAccount()
  if (!account) throw new Error('Push notifications are not configured')
  const response = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
    method: 'POST',
    headers: { authorization: `Bearer ${await accessToken(account)}`, 'content-type': 'application/json' },
    body: JSON.stringify({ message }),
    signal: AbortSignal.timeout(10_000),
  })
  if (response.ok) return 'sent'
  const { error } = await response.json().catch(() => ({})) as {
    error?: { message?: string, details?: Array<{ errorCode?: string }> }
  }
  if (error?.details?.some((detail) => detail.errorCode === 'UNREGISTERED')) return 'gone'
  if (response.status === 401) access = undefined
  throw new Error(`Firebase answered ${response.status}: ${error?.message ?? 'unknown error'}`)
}
