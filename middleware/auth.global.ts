export default defineNuxtRouteMiddleware(async (to) => {
  if (to.path.startsWith('/admin')) return

  if (to.path === '/login') {
    return
  }

  const { ensureSession, mustChangePassword } = useAuth()
  const user = await ensureSession()

  if (!user) return navigateTo('/login')

  await usePlayerNames().ensureLoaded()

  // A temporary password from an admin has to be replaced before anything else.
  if (mustChangePassword.value && to.path !== '/account') return navigateTo('/account')
})
