export default defineNuxtRouteMiddleware(async (to) => {
  if (to.path.startsWith('/admin')) return

  if (to.path === '/login') {
    return
  }

  const { ensureSession, mustChangePassword, isAdmin } = useAuth()
  const user = await ensureSession()

  // Pages with `definePageMeta({ public: true })` (the rules) open for everyone: signed out,
  // with a temporary password, or while the starting display is not complete.
  const isPublic = to.meta.public === true

  if (!user) return isPublic ? undefined : navigateTo('/login')

  await Promise.all([usePlayerNames().ensureLoaded(), usePlayerIcons().ensureLoaded()])

  // A temporary password from an admin has to be replaced before anything else.
  if (mustChangePassword.value && !isPublic && to.path !== '/account') return navigateTo('/account')

  // Pages with `definePageMeta({ admin: true })` (the prize pool) are for admins only. Like the
  // pages under /admin they stay open while the league is being started.
  if (to.meta.admin === true) return isAdmin.value ? undefined : navigateTo('/dashboard')

  // While an admin starts the league, a player whose starting display is not complete
  // sees only their account, the rules and the starting display page (admin pages stay open above).
  const starter = useStarterStatus()
  if (isStarterLocked(await starter.ensure(user)) && !isPublic && !isOpenWhileStarting(to.path)) {
    return navigateTo(STARTING_DISPLAY_PATH)
  }
})
