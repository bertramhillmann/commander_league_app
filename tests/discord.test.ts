import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { compile, createSSRApp, defineComponent, h } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'
import { configuration, runtimeConfiguration, snowflake } from '../server/discord/config'
import { adapter, Failure } from '../server/discord/api'
import { policy, transmit, type Channel } from '../server/discord/permissions'
import { audience, event, identity, type Room } from '../server/discord/store'
import { message, verifyLog } from '../server/discord/log'
import { occupied, provision, remove } from '../server/discord/rooms'
import { decision } from '../server/discord/roles'
import { consent, joinIfAbsent } from '../server/discord/consent'
import { statusDiagnostic } from '../server/discord/diagnostics'

const env = { discordGuildId: '1', discordApplicationId: '2', discordMemberRoleId: '3', discordJudgeRoleId: '4', discordTechnicalAdminRoleId: '5', discordArenaCategoryId: '6', discordLogChannelId: '7', discordBotToken: 'fixture' }
const c = configuration(env)
test('Nitro placeholder URL resolves the PM2 script and logs only safe configuration flags', () => {
  const root = resolve('fixture app')
  const pm = { pm_exec_path: resolve(root,'.output/server/index.mjs') }
  let log = ''
  const read = (file: URL) => {
    assert.equal(file.href,pathToFileURL(resolve(root,'.env')).href)
    return 'discordGuildId=1\ndiscordApplicationId=2\ndiscordBotToken=private-token'
  }
  const loaded = runtimeConfiguration(pm,'file:///_entry.js',read,line => { log = line })
  assert.equal(loaded.token,'private-token')
  assert.match(log,/loaded=true matchesFile=true/)
  assert.doesNotMatch(log,/private-token/)
  runtimeConfiguration({ ...pm,discordBotToken:'override' },'file:///_entry.js',read,line => { log = line })
  assert.match(log,/matchesFile=false/)
  assert.doesNotMatch(log,/override|private-token/)
})
test('PM2 startup resolves the project .env beside .output with process overrides', () => {
  const url = 'file:///srv/league%20app/.output/server/chunks/nitro/nitro.mjs'
  const loaded = runtimeConfiguration({ discordGuildId:'99' },url,file => {
    assert.equal(file.href,'file:///srv/league%20app/.env')
    return 'discordGuildId=1\ndiscordApplicationId="1234567890123456789"\ndiscordBotToken="fixture#test"\ndiscordClientSecret=demo\ndiscordRedirectUri=https://example.org/api/discord/callback\nOTHER=ignored'
  })
  assert.equal(loaded.guild,'99')
  assert.equal(loaded.app,'1234567890123456789')
  assert.equal(loaded.token,'fixture#test')
  assert.equal(loaded.secret,'demo')
  assert.equal(loaded.callback,'https://example.org/api/discord/callback')
  assert.equal('OTHER' in loaded,false)
  assert.deepEqual(runtimeConfiguration(env,url,() => { throw Object.assign(new Error(),{ code:'ENOENT' }) }),c)
  assert.deepEqual(runtimeConfiguration(env,'file:///srv/league/server/discord/config.ts',() => assert.fail()),c)
})
test('Discord panel distinguishes missing OAuth setup, failed checks and transport failures', async () => {
  const { descriptor } = parse(readFileSync('components/account/Discord.vue','utf8'))
  const render = compile(descriptor.template!.content)
  async function intro(info: object) {
    const app = createSSRApp({ render, data: () => ({ info, busy:false, error:'', act() {}, refresh() {} }) })
    app.component('AccountPanel', defineComponent({
      setup(_, { slots }) { return () => h('div', slots.intro?.() ?? []) },
    }))
    return renderToString(app)
  }
  assert.match(await intro({ state:'unlinked', action:null }),/OAuth settings/)
  assert.match(await intro({ state:'unavailable' }),/server logs/)
  assert.match(await intro({ state:'unknown' }),/server membership/)
  assert.match(await intro({}),/connection/)
  assert.match(await intro({ state:'unlinked', action:'both', guild:'League' }),/Approval joins League/)
})
test('status diagnostics isolate failures without exposing credentials or raw messages', () => {
  const missing = configuration({ ...env, discordGuildId: '2', discordBotToken: '' })
  assert.equal(statusDiagnostic('configuration', null, missing),
    '[Discord] status configuration missing, invalid or duplicate: discordApplicationId, discordGuildId, discordBotToken')
  assert.equal(statusDiagnostic('application', new Failure('private',401),c),'[Discord] status application Discord HTTP 401')
  assert.equal(statusDiagnostic('application', new Failure('Wrong application'),c),'[Discord] status application Wrong application')
  assert.equal(statusDiagnostic('indexes',{ code:13, message:'private' },c),'[Discord] status indexes error code 13')
  assert.equal(statusDiagnostic('player',new Error('private'),c),'[Discord] status player failed')
})
test('approval is bound to the operation, scope and linked identity',() => {
  assert.equal(consent('link','identify guilds.join'),false)
  assert.equal(consent('both','identify guilds.join'),true)
  assert.throws(() => consent('both','identify'))
  assert.throws(() => consent('join','identify guilds.join','11','12'))
  assert.throws(() => consent('both','identify guilds.join','11','11'))
  assert.equal(consent('join','identify guilds.join','11','11'),true)
})
test('confirmed absence requires a current account and joins once without roles',async () => {
  let writes = 0
  const client = adapter(c, async (url,opt) => {
    const path = String(url).split('/v10')[1]
    if (path === '/applications/@me') return Response.json({ id:'2' })
    if (path === '/guilds/1') return Response.json(g)
    if (path === '/guilds/1/members/2') return Response.json(bot)
    assert.equal(path,'/guilds/1/members/11')
    if (opt?.method === 'PUT') {
      writes++
      assert.deepEqual(JSON.parse(String(opt.body)),{ access_token:'fixture' })
      return new Response(null,{ status:204 })
    }
    return writes ? Response.json({ user:{ id:'11' },roles:[],pending:true }) : Response.json({ code:10007 },{ status:404 })
  })
  await assert.rejects(joinIfAbsent(client,'11','fixture',async () => false))
  assert.equal(writes,0)
  for (let i=0;i<2;i++) await joinIfAbsent(client,'11','fixture',async () => true)
  assert.equal(writes,1)
})
const role = (id: string, position: number, permissions = 0n) => ({ id,position,permissions: String(permissions), name: 'Admin' })
const g = { id: '1', roles: [role('1',0,1n),role('3',1),role('4',3),role('5',4),
  { ...role('8',2,1n<<28n), managed:true, tags:{ bot_id:'2' } },role('9',5,8n)] }
const bot = { roles: ['8'],user: { id: '2',bot: true } }
const p = policy(c,{ g,bot })
const ow = (id: string, allow: bigint, type = 0, deny = 0n) => ({ id,type,allow:String(allow),deny:String(deny) })
const arena: Channel = { id:'6', type:4, guild_id:'1', name:'Arena', permission_overwrites:[
  ow('1',1049600n,0,transmit),ow('4',transmit),ow('2',transmit | 16n,1),
] }
const log: Channel = { id:'7',type:0,guild_id:'1',name:'log',permission_overwrites:[ow('1',0n,0,1024n),ow('2',19456n,1),ow('5',66560n)] }
const room = (): Room => ({ _id:'example',target:identity(c),arena:'6',judge:'4',keys:[],names:[],started:0,due:0 })

test('canonical IDs remain exact and duplicates fail closed',() => {
  for (const id of ['9999999999999999999','18446744073709551615']) assert.equal(configuration({ ...env, discordGuildId:id }).guild,id)
  for (const id of [1,'','01','-1','1e9','18446744073709551616','<@1>','https://example.org']) assert.equal(snowflake(id),false)
  assert.equal(configuration({ ...env,discordMemberRoleId:'4' }).member,'')
  assert.equal(configuration({}).reader,null)
})

test('spectators, Judge, technical support and bot remain separate',() => {
  p.voice(arena)
  assert.equal(p.effective(['5'],arena) & transmit,0n)
  assert.equal(p.effective(['4'],arena) & transmit,transmit)
  assert.equal(p.effective(['9'],arena),-1n)
  assert.throws(() => p.voice({ ...arena,permission_overwrites:[...arena.permission_overwrites,ow('3',transmit)] }))
  // Discord usually grants the bot through its managed integration role, not its user.
  p.voice({ ...arena,permission_overwrites:[arena.permission_overwrites[0]!,arena.permission_overwrites[1]!,ow('8',transmit | 16n | 1049600n)] })
  assert.throws(() => p.badge([{ ...arena,permission_overwrites:[ow('3',1024n)] }]))
  assert.equal(p.badge([arena]).id,'3')
})
test('privacy blocks public, writable, unapproved and revoked access',() => {
  p.log(log)
  for (const extra of [ow('3',1024n),ow('4',2048n),ow('20',1024n,1),ow('1',1024n)]) {
    assert.throws(() => p.log({ ...log,permission_overwrites:[...log.permission_overwrites,extra] }))
  }
  const restricted = policy({ ...c,reader:null },{ g,bot })
  assert.throws(() => restricted.log(log))
  restricted.log({ ...log, permission_overwrites:log.permission_overwrites.slice(0,2) })
})
test('operator checks only read the configured application, guild, bot and log',async () => {
  const reads: string[] = []
  const client = adapter(c,async (url,options) => {
    assert.equal(options?.method,'GET')
    const path = String(url).split('/v10')[1]
    reads.push(path)
    if (path === '/applications/@me') return Response.json({ id:'2' })
    if (path === '/guilds/1') return Response.json(g)
    if (path === '/guilds/1/members/2') return Response.json(bot)
    return Response.json(log)
  })
  await verifyLog(client)
  assert.deepEqual(reads,['/applications/@me','/guilds/1','/guilds/1/members/2','/channels/7'])
  await assert.rejects(verifyLog(adapter(c,async () => Response.json({ id:'99' }))),/Wrong application/)
  assert.notEqual(audience(c),audience({ ...c,reader:null }))
  assert.notEqual(audience(c),audience({ ...c,log:'70' }))
  assert.notEqual(identity(c),identity({ ...c,guild:'100' }))
})
test('unknown channel and failed cleanup remain distinct',async () => {
  const r = { ...room(),channel:'30' }
  const api = (status: number,code: number) => adapter(c,async () => Response.json({ code },{ status }))
  assert.equal(await remove(api(404,10003),r),'Voice Channel Already Absent')
  await assert.rejects(remove(api(403,50013),r),/403/)
  await assert.rejects(remove(api(404,10004),r),/404/)
})
test('role changes affect only managed badges',() => {
  const ordinary = { roles:['4','5'] }
  const member = { roles:['3','4','5'] }
  assert.equal(decision(true,ordinary,'3',false),'PUT')
  assert.equal(decision(false,ordinary,'3',false),'Spectator')
  assert.equal(decision(false,member,'3',true),'DELETE')
  assert.equal(decision(false,member,'3',false),'Manual role requires review')
  assert.equal(decision(true,member,'3',true),'League Member')
  assert.equal(decision(true,null,'3',true),'Absent')
  assert.equal(decision(true,{ ...ordinary,pending:true },'3',false),'Screening')
})
test('only confirmed Unknown Member means absent',async () => {
  for (const [status,code] of [[403,0],[404,10007],[404,10003],[401,0],[429,0],[500,0]]) {
    const client = adapter(c,async () => Response.json({ code,retry_after:10 },{ status }))
    if (code === 10007) assert.equal(await client.member('11'),null)
    else await assert.rejects(client.member('11'),(e: Failure) => e.status === status && (status !== 429 || e.delay === 10000))
  }
  await assert.rejects(adapter(c,async () => { throw Error('private') }).member('11'),/unreachable/)
})
for (const count of [2,3,4,5]) test(count + ' seats, retry and exact deletion',async () => {
  const child: Channel = { ...structuredClone(arena),id:'30',parent_id:'6',type:2,user_limit:0 }
  const seats = ['11','12','13','14','15'].slice(0,count)
  let creates = 0, deletes = 0
  const client = adapter(c,async (url,options) => {
    const path = String(url).split('/v10')[1]!
    if (path === '/applications/@me') return Response.json({ id:'2' })
    if (path === '/guilds/1') return Response.json(g)
    if (path === '/channels/6') return Response.json(arena)
    if (path.includes('/members/')) {
      const id = path.split('/').pop()
      return Response.json(id === '2' ? bot : { user:{ id },roles:['5'] })
    }
    if (options?.method === 'POST') { creates++; return Response.json(child) }
    if (options?.method === 'DELETE') { deletes++; return Response.json(child) }
    if (options?.method === 'PUT') {
      child.permission_overwrites.push({ id:path.split('/').pop(), ...JSON.parse(String(options.body)) })
      return new Response(null,{ status:204 })
    }
    return Response.json(child)
  })
  const r = room()
  const run = () => provision(client,r,seats,async () => {},async () => {})
  await run()
  await run()
  assert.equal(creates,1)
  assert.equal(child.permission_overwrites.length,count+3)
  assert.equal(p.effective(['5'],child,'11') & transmit,transmit)
  assert.equal(p.effective(['5'],child,'19') & transmit,0n)
  await assert.rejects(remove(client,{ ...r,arena:'99' }))
  assert.equal(deletes,0)
  assert.equal(await remove(client,r),'Voice Channel Deleted')
  assert.equal(deletes,1)
})
test('a closed room stays while any seated player is in its channel',async () => {
  const r = { ...room(),channel:'30',seats:['11','12','13'] }
  // Each seat: where Discord says they are, or the error it answers with.
  const check = (voice: Record<string,{ channel_id?: string | null } | readonly [number,number]>) => {
    const asked: string[] = []
    return { asked, client: adapter(c,async (url) => {
      const id = String(url).split('/voice-states/')[1]!
      asked.push(id)
      const v = voice[id]!
      return Array.isArray(v) ? Response.json({ code:v[1] },{ status:v[0] }) : Response.json({ user_id:id,...v })
    }) }
  }
  const away = { 11:[404,10065],12:[400,40032],13:[404,10007] } as const
  const last = check({ ...away,13:{ channel_id:'30' } })
  assert.equal(await occupied(last.client,r),true)
  assert.deepEqual(last.asked,['11','12','13'])
  assert.equal(await occupied(check({ ...away }).client,r),false)
  assert.equal(await occupied(check({ ...away,11:{ channel_id:'99' },12:[403,50001] }).client,r),false)
  assert.equal(await occupied(check({ ...away,12:{ channel_id:null } }).client,r),false)
  await assert.rejects(occupied(check({ ...away,11:[500,0] }).client,r),/500/)
  await assert.rejects(occupied(check({ ...away,11:[404,10004] }).client,r),/404/)
  // A room whose channel was never made has nobody in it, and Discord is not asked.
  const none = check({})
  assert.equal(await occupied(none.client,{ ...r,channel:undefined }),false)
  assert.deepEqual(none.asked,[])
})
test('sanitized embeds',() => {
  const payload = message(event('Match Finished','@everyone **Max** https://discord.gg/example a@example.com'))
  assert.deepEqual(payload.allowed_mentions.parse,[])
  assert.doesNotMatch(payload.embeds[0]!.description,/[@*:]/)
})
test('voice controls show one destination and only render personal setup on request',async () => {
  const { descriptor } = parse(readFileSync('components/games/DiscordVoice.vue','utf8'))
  const render = compile(descriptor.template!.content)
  const show = (seated: boolean,voice: object,appUrl = '') => renderToString(createSSRApp({ render, data: () => ({ seated,voice,appUrl }) }))
  const url = 'https://discord.com/channels/1/30'
  assert.match(await show(true,{ url }),/channels\/1\/30.*Join voice/)
  assert.doesNotMatch(await show(true,{ url }),/discord:|in browser/)
  // Desktop: the button opens the app, the web client stays one click away.
  assert.match(await show(true,{ url },'discord://-/channels/1/30'),/href="discord:\/\/-\/channels\/1\/30"[^>]*>Join voice.*href="https:\/\/discord.com\/channels\/1\/30".*in browser/)
  assert.match(await show(false,{ url }),/channels\/1\/30.*Listen on Discord/)
  assert.match(await show(true,{ account:true }),/account#discord/)
  assert.doesNotMatch(await show(false,{ pending:true }),/href/)
  assert.doesNotMatch(await show(true,{}),/href/)
})
test('unknown creation is held for review, unrelated destinations cannot receive bot requests',async () => {
  let requests = 0
  const client = adapter(c,async url => {
    requests++
    const path = String(url).split('/v10')[1]
    if (path === '/applications/@me') return Response.json({ id:'2' })
    if (path === '/guilds/1') return Response.json(g)
    if (path === '/channels/6') return Response.json(arena)
    if (path === '/guilds/1/members/2') return Response.json(bot)
    return Response.json({ user:{ id:path.split('/').pop() },roles:[] })
  })
  await assert.rejects(client.request('https://example.org'))
  assert.equal(requests,0)
  await assert.rejects(provision(client,{ ...room(),creating:true },['11','12'],async () => {},async () => {}),/ambiguous/)
  await assert.rejects(remove(client,{ ...room(),creating:true }),/ambiguous/)
})
test('retired routes and cached notices',() => {
  for (const path of ['pages/admin/discord.vue','server/api/discord.get.ts','server/api/admin/discord.put.ts','server/api/players/[playerName]/discord-invite.post.ts']) assert.equal(existsSync(path),false)
  assert.doesNotMatch(readFileSync('components/UI/Notifications.vue','utf8'),/item\.link/)
  assert.match(readFileSync('components/UI/PlayersWidget.vue','utf8'),/openChat\(menu.player\)/)
})
