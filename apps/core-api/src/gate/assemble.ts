// 묶음을 싣고, 선언대로 길을 걸고, 어긋나면 멈춘다. 빠뜨린 것은 열린 채가 아니라 API가 뜨지 않는 것으로 드러난다
import { lstatSync, realpathSync } from 'node:fs'
import { sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Context, Hono } from 'hono'
import { matchedRoutes } from 'hono/route'
import type { Door, OpenPart, Part, Road, Routes } from '@madeleine/gate'

export const BASE = '/api'
const REPO = new URL('../../../../', import.meta.url)
const SOCKET_PART = 'terminal' // WebSocket은 문지기를 지나지 않으므로 이 묶음만 연다
const INSIDE_ROUTES = ['GET /services/_card', 'POST /voice/cue', 'POST /key/enter', 'POST /key/login', 'POST /key/ticket'] // 문이 길 안에만 있는 길은 이 다섯뿐 (열쇠의 셋은 key-routes.ts)

const PART_NAME = /^[a-z][a-z0-9-]*$/
const PREFIX = /^(\/[a-z][a-z0-9-]*)+$/
const KINDS: Record<string, readonly Door['kind'][]> = { GET: ['read', 'opened', 'inside'], POST: ['write', 'pressed', 'switched', 'inside'], PATCH: ['write', 'pressed', 'switched', 'inside'], PUT: ['write', 'pressed', 'switched', 'inside'] }

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`)

// 이름이 목록에 있고 파일도 있으면 싣는다. 파일이 없으면 빠지고, 있는데 읽지 못하면 멈춘다. 목록에 없는 파일은 보지 않는다
// 파일 = dir/<이름>.ts, 앱 꾸러미의 묶음은 files에 적은 자리 (parts.ts PART_FILES)
// 고리를 다 따라간 실제 파일이 root(저장소) 밖이면 부르기 전에 멈춘다 — 앞 폴더가 고리인 것도. root도 고리를 따라가 견준다 (macOS의 /var → /private/var)
export async function loadParts(names: readonly string[], dir: URL, files: { readonly [name: string]: URL | undefined } = {}, root: URL = REPO): Promise<{ parts: Map<string, Part>; missing: string[] }> {
  const parts = new Map<string, Part>()
  const missing: string[] = []
  const inside = realpathSync(root).replace(/[\\/]$/, '') + sep
  for (const name of names) {
    if (!PART_NAME.test(name) || parts.has(name) || missing.includes(name)) throw new Error(`실을 목록의 이름이 틀렸거나 두 번 적혔다: 「${name}」`)
    const file = (Object.hasOwn(files, name) && files[name]) || new URL(`${name}.ts`, dir)
    if (!lstatSync(file, { throwIfNoEntry: false })) { // 가리키는 곳이 없는 링크는 없는 것이 아니다 — 아래에서 읽다가 멈춘다
      missing.push(name)
      continue
    }
    const stop = (cause: unknown): never => {
      throw new Error(`묶음 「${name}」의 파일이 있는데 읽다가 멈췄다: ${cause instanceof Error ? cause.message : String(cause)}`, { cause })
    }
    let real = ''
    try {
      real = realpathSync(file)
    } catch (cause) {
      stop(cause)
    }
    if (!real.startsWith(inside)) throw new Error(`묶음 「${name}」의 실제 파일이 저장소 밖이다: ${fileURLToPath(file)} → ${real}`)
    const part = await import(file.href).then((m: { default?: Part }) => m.default, stop)
    if (!part || !Array.isArray(part.prefixes) || !part.prefixes.length || !Array.isArray(part.env) || typeof part.open !== 'function') throw new Error(`묶음 「${name}」의 선언이 모자라다 (앞머리 · 환경 변수 · 여는 함수)`)
    parts.set(name, part)
  }
  return { parts, missing }
}

export function assembler(app: Hono<any, any, any>) {
  const doors = new Map<string, Door>() // 'POST /api/received/pull' → 문
  const owners: { name: string; prefix: string; noStore: boolean }[] = []

  function checkDoors(name: string, part: Part, routes: Routes) {
    for (const [route, door] of Object.entries(routes) as [string, Door][]) {
      const stop = (why: string): never => {
        throw new Error(`묶음 「${name}」의 「${route}」: ${why}`)
      }
      const [method, path = ''] = route.split(' ')
      if (!door || !KINDS[method]?.includes(door.kind)) stop('그 방법에 쓸 수 없는 문이다')
      if (!part.prefixes.some((p) => under(path, p))) stop(`앞머리(${part.prefixes.join(' · ')}) 밖의 길이다`)
      if (part.screenOnly && door.kind !== 'opened' && door.kind !== 'pressed') stop('이 묶음의 길은 이 화면에서 온 것만 받아야 하는데 문이 더 느슨하다')
      if (door.kind === 'inside' && !INSIDE_ROUTES.includes(route)) stop('문을 길 안에만 둘 수 있는 길이 아니다')
      if (door.kind === 'opened' || door.kind === 'pressed' || door.kind === 'switched') {
        if (typeof door.deny !== 'function' || typeof door.shape !== 'function') stop('판정이나 길의 꼴이 없다')
        if (door.team === 'always' && door.kind !== 'opened') stop('개발 사이트에서 늘 여는 것은 읽기뿐이다')
        if (door.team !== 'never' && door.team !== 'always' && ![...part.env, ...(part.teamEnv ?? [])].includes(door.team)) stop(`개발 사이트에서 여는 변수 ${door.team}을 묶음의 환경 변수에 적지 않았다`)
      }
    }
  }

  return {
    mount(name: string, part: Part, opened: OpenPart) {
      for (const prefix of part.prefixes) {
        if (!PREFIX.test(prefix)) throw new Error(`묶음 「${name}」의 앞머리가 틀렸다: 「${prefix}」`)
        const other = owners.find((o) => under(o.prefix, prefix) || under(prefix, o.prefix))
        if (other) throw new Error(`묶음 「${name}」의 앞머리 「${prefix}」가 「${other.name}」의 「${other.prefix}」와 겹친다`)
        owners.push({ name, prefix, noStore: part.noStore === true })
      }
      if (opened.socket && name !== SOCKET_PART) throw new Error(`묶음 「${name}」: WebSocket은 「${SOCKET_PART}」만 연다`)
      checkDoors(name, part, opened.routes)

      const left = new Set(Object.keys(opened.routes))
      let done = false
      const on = (method: string): Road['get'] => (path, body) => {
        const route = `${method} ${path}`
        if (done) throw new Error(`묶음 「${name}」의 「${route}」: 길은 켤 때만 건다`)
        if (!Object.hasOwn(opened.routes, route)) throw new Error(`묶음 「${name}」의 「${route}」: 문을 적지 않은 길이다`)
        if (!left.delete(route)) throw new Error(`묶음 「${name}」의 「${route}」: 같은 길을 두 번 걸었다`)
        doors.set(`${method} ${BASE}${path}`, opened.routes[route as keyof Routes])
        app.on(method, path, (c: Context) => body(c as never))
      }
      try {
        opened.mount(Object.freeze({ get: on('GET'), post: on('POST'), patch: on('PATCH'), put: on('PUT') }))
      } catch (cause) {
        throw new Error(`묶음 「${name}」을 걸다가 멈췄다: ${cause instanceof Error ? cause.message : String(cause)}`, { cause })
      }
      done = true
      if (left.size) throw new Error(`묶음 「${name}」의 「${[...left].join('」 · 「')}」: 문을 적었는데 걸리지 않은 길이다`)
    },

    // 다 건 뒤 한 번: 문지기가 맨 앞이고, 나머지는 모두 문을 적은 길인가
    // keyless = 열쇠 없이 받는 길 (gate/key.ts KEYLESS). 걸려 있고 문이 길 안에 있어야 한다 — 목록에만 있고 길이 없거나, 느슨한 문으로 걸린 것을 켤 때 잡는다
    seal(keyless: readonly string[] = []) {
      for (const route of keyless) if (doors.get(route)?.kind !== 'inside') throw new Error(`열쇠 없이 받는 길이 걸리지 않았거나 문이 길 안에 있지 않다: 「${route}」`)
      const [gate, ...routes] = app.routes
      if (gate?.method !== 'ALL' || gate.path !== `${BASE}/*`) throw new Error(`문지기보다 먼저 걸린 길이 있다: 「${gate?.method} ${gate?.path}」`)
      const seen = new Set<string>()
      for (const { method, path } of routes) {
        const key = `${method} ${path}`
        if (!doors.has(key) || seen.has(key)) throw new Error(`문을 적지 않았거나 두 번 걸린 길이 있다: 「${key}」`)
        seen.add(key)
      }
    },

    // 이 요청을 받을 길의 문. 걸린 길이 없거나 꼴이 어긋나면 null — 문지기는 null을 길의 몸에 보내지 않는다
    doorOf(c: Context): Door | null {
      const { method, path } = c.req
      const hit = matchedRoutes(c).find((r) => r.method !== 'ALL')
      const door = hit && doors.get(`${hit.method} ${hit.path}`)
      if (!door) return null
      if (hit.method !== method && !(method === 'HEAD' && door.kind === 'read' && door.head)) return null
      return 'shape' in door && !door.shape(method, path) ? null : door
    },

    // 이 요청이 걸린 길의 글 ('POST /api/data/:table'). 걸린 길이 없으면 null
    routeOf(c: Context): string | null {
      const hit = matchedRoutes(c).find((r) => r.method !== 'ALL')
      return hit ? `${hit.method} ${hit.path}` : null
    },

    noStore: (path: string) => owners.some((o) => o.noStore && under(path, BASE + o.prefix)),
  }
}
