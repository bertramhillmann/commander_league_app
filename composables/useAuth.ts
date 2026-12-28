type SessionResponse = {
  authenticated: boolean
  user: string | null
  displayName: string | null
  isAdmin: boolean
  mustChangePassword: boolean
}

export function useAuth() {
  // The internal name: the key for URLs, API params and admin checks.
  const user = useState<string | null>('auth:user', () => null)
  // What people see; the internal name when the player has not chosen one.
  const displayName = useState<string | null>('auth:displayName', () => null)
  const isAdmin = useState<boolean>('auth:isAdmin', () => false)
  const mustChangePassword = useState<boolean>('auth:mustChangePassword', () => false)
  const ready = useState<boolean>('auth:ready', () => false)
  const playerNames = usePlayerNames()

  function clear() {
    user.value = null
    displayName.value = null
    isAdmin.value = false
    mustChangePassword.value = false
  }

  async function refreshSession() {
    const requestFetch = import.meta.server ? useRequestFetch() : $fetch

    try {
      const session = await requestFetch<SessionResponse>('/api/auth/session')
      user.value = session.user
      displayName.value = session.displayName ?? session.user
      isAdmin.value = session.isAdmin ?? false
      mustChangePassword.value = session.mustChangePassword ?? false
    } catch {
      clear()
    } finally {
      ready.value = true
    }

    return user.value
  }

  async function ensureSession() {
    if (ready.value) return user.value
    return await refreshSession()
  }

  async function login(username: string, password: string) {
    // The website signs in with the httpOnly cookie the answer sets; the token
    // in the answer is for the app and is not kept here.
    const result = await $fetch<{ ok: boolean; user: string }>('/api/auth/login', {
      method: 'POST',
      body: { username, password },
    })

    user.value = result.user
    ready.value = true
    await refreshSession()
    return result.user
  }

  async function logout() {
    try {
      await $fetch('/api/auth/logout', { method: 'POST' })
    } finally {
      clear()
      playerNames.clear()
      ready.value = true
    }
  }

  return {
    user,
    displayName,
    isAdmin,
    mustChangePassword,
    ready,
    refreshSession,
    ensureSession,
    login,
    logout,
  }
}
