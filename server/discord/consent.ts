import { check, type Api } from './api'
import { policy } from './permissions'

export type Intent = 'both' | 'join' | 'link'

export function consent(action: Intent, scopes: string, previous?: string, verified?: string) {
  const granted = scopes.split(' ')
  const join = action === 'join' || action === 'both'
  check(granted.includes('identify') && (!join || granted.includes('guilds.join')), 'Missing scope')
  if (action === 'join') check(previous && previous === verified, 'Wrong Discord account')
  else check(!previous, 'Already linked')
  return join
}

export async function joinIfAbsent(api: Api, id: string, token: string, current: () => Promise<boolean>) {
  if (await api.member(id)) return
  check(policy(api.c,await api.server()).join, 'Check Create Invite')
  check(await current(), 'Account changed')
  await api.request(api.guild + '/members/' + id,'PUT',{ access_token: token })
  check(await api.member(id),'Join unconfirmed')
}
