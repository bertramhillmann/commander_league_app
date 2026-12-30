import { Failure } from './api'
import type { Config } from './config'

export type StatusStep = 'session' | 'configuration' | 'player' | 'session-store' | 'indexes' | 'link' | 'application' | 'guild' | 'permissions' | 'membership' | 'sync'

// No request data, player identifiers, raw errors or Discord responses in PM2.
export function statusDiagnostic(step: StatusStep, error: unknown, c: Config) {
  const prefix = '[Discord] status ' + step
  if (step === 'configuration') {
    const invalid = [
      !c.app && 'discordApplicationId',
      !c.guild && 'discordGuildId',
      !c.token && 'discordBotToken',
    ].filter(Boolean)
    return prefix + ' missing, invalid or duplicate: ' + invalid.join(', ')
  }
  if (error instanceof Failure) {
    if (error.status) return prefix + ' Discord HTTP ' + error.status
    if (['Wrong application', 'Discord unreachable', 'Wrong guild', 'Bot missing', 'Bot must not have Administrator',
      'Installation changed. Review original target'].includes(error.message)) return prefix + ' ' + error.message
    return prefix + ' validation failed'
  }
  const code = (error as { code?: unknown } | null)?.code
  return prefix + (typeof code === 'number' && Number.isSafeInteger(code) ? ' error code ' + code : ' failed')
}
