// API가 지은 화면보다 뒤처졌나 (이슈 #251, docs/spec/spec-api-behind.md): 화면만 새로 짓고 API는 옛 코드로 도는 때를 안다.
// 견주는 것은 둘 — API가 켜질 때 읽은 코드의 지문과, 화면을 지을 때 같은 자리의 지문(짓는 쪽이 내주는 폴더 옆에 적어 둔다: scripts/site.mjs · start/screen.ts).
// git은 쓰지 않는다: 압축으로 받은 사람에게는 없다. 지문 · 경로 · 때는 답에 싣지 않는다.
// 모르면 말하지 않는다: 표시가 없다 · 그 화면의 표시가 아니다 · 켜는 동안 파일이 바뀌었다 · 화면을 짓기 시작한 뒤에 켠 API다 → 뒤처지지 않은 것으로 답한다
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, lstatSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULT_DB } from '../../../packages/db/src/db-kind.ts'
import { PART_FILES, PARTS } from './parts.ts'

export const BEHIND_HEADER = 'x-madeleine-behind' // 화면의 shared/api-behind와 같은 이름
const ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const DIST = 'apps/core/dist'

// ── API가 읽는 파일 ── server.ts와 묶음의 선언에서 import를 따라간다. 폴더째 보면 화면만 쓰는 파일 · 시험 · 켜는 명령까지 걸려 틀린 안내가 뜬다.
// 요청마다 읽는 것(schemas/pages · schemas/personas)과 쓸 때마다 새로 뜨는 것(붙들이 · 찾기의 일꾼 · vault_index.py)은 다시 켜지 않아도 새것이라 넣지 않는다
const READ_ONCE = ['schemas/home-cards.schema.json'] // import가 아니라 켤 때 한 번 읽는 파일 (packages/db home-confirm.ts)
const EMBEDDED = ['packages/db/src/embedded.ts'] // 늦게 부르는 하나: 내장 DB. 기본이 내장인 판에서만 따라간다
const MIGRATIONS = 'packages/db/migrations' // 내장 DB가 켤 때 읽는다

// import 하나: 형만 부르는 줄은 실행 때 없어지므로 뺀다. 늦은 import(…)도 뺀다 (위의 EMBEDDED). 진짜로 읽은 파일과 같은지는 assembly-api.test.ts가 본다
const IMPORT = /^(?:import|export)\s+(?!type\b)(?:[\w*{][^'";]*?\sfrom\s*)?'([^'\n]+)'/gm

const isFile = (p: string) => statSync(p, { throwIfNoEntry: false })?.isFile() === true

type Package = { file: string; version?: string; exports?: Record<string, string> }
// 꾸러미 이름 → 그 package.json (부르는 폴더에서 위로 node_modules를 찾는다)
function packageAt(from: string, name: string, known: Map<string, Package>): Package {
  const key = `${from}\0${name}`
  const had = known.get(key)
  if (had) return had
  const file = join(from, 'node_modules', name, 'package.json')
  if (!isFile(file) && dirname(from) === from) throw new Error(`꾸러미를 찾지 못했다: ${name}`)
  const found = isFile(file) ? { ...(JSON.parse(readFileSync(file, 'utf8')) as Omit<Package, 'file'>), file } : packageAt(dirname(from), name, known)
  known.set(key, found)
  return found
}

// files = 우리 파일(root에서의 경로) · packages = 깔린 꾸러미의 `이름@버전` → 그 package.json
export function apiFiles(root = ROOT, embedded = DEFAULT_DB === 'embedded'): { files: string[]; packages: Map<string, string> } {
  const files = new Set<string>()
  const packages = new Map<string, string>()
  const known = new Map<string, Package>()
  const visit = (file: string) => {
    if (files.has(file)) return
    files.add(file)
    for (const [, spec] of readFileSync(file, 'utf8').matchAll(IMPORT)) {
      if (spec.startsWith('node:')) continue
      if (spec.startsWith('.')) {
        visit(resolve(dirname(file), spec))
        continue
      }
      const name = spec.split('/').slice(0, spec.startsWith('@') ? 2 : 1).join('/')
      const pkg = packageAt(dirname(file), name, known)
      if (!name.startsWith('@madeleine/')) packages.set(`${name}@${pkg.version}`, pkg.file)
      else {
        const to = pkg.exports?.[`.${spec.slice(name.length)}`]
        if (typeof to !== 'string') throw new Error(`내보내지 않는 자리다: ${spec}`)
        visit(resolve(root, 'packages', name.slice('@madeleine/'.length), to)) // 고리를 따라가지 않는다 — 같은 파일이 두 경로로 서지 않게
      }
    }
  }
  const here = (p: string) => join(root, p)
  visit(here('apps/core-api/src/server.ts'))
  for (const name of PARTS) {
    const file = here(PART_FILES[name] ? relative(ROOT, fileURLToPath(PART_FILES[name])) : `apps/core-api/src/parts/${name}.ts`)
    if (isFile(file)) visit(file) // 없는 묶음은 싣지 않는다 (gate/assemble.ts loadParts)
  }
  READ_ONCE.forEach((p) => files.add(here(p)))
  if (embedded) {
    EMBEDDED.forEach((p) => visit(here(p)))
    for (const e of readdirSync(here(MIGRATIONS), { recursive: true, withFileTypes: true })) if (e.isFile()) files.add(join(e.parentPath, e.name))
  }
  return { files: [...files].map((f) => relative(root, f).split(sep).join('/')).sort(), packages }
}

// 지문. since = 이 프로세스가 켜진 때: 그 뒤에 바뀐 파일이 있으면 무엇을 읽었는지 알 수 없다 → null. 읽지 못해도 null
export function apiPrint(root = ROOT, since = Infinity): string | null {
  try {
    const { files, packages } = apiFiles(root)
    const h = createHash('sha256')
    const steady = (p: string) => {
      const { mtimeMs, ctimeMs } = statSync(p)
      return Math.max(mtimeMs, ctimeMs) < since
    }
    for (const f of files) {
      const text = readFileSync(join(root, f))
      if (!steady(join(root, f))) return null // 읽은 뒤에 본다 — 읽는 사이에 바뀐 것도
      h.update(`${f}\0${text.length}\0`).update(text)
    }
    for (const [name, file] of [...packages].sort(([a], [b]) => (a < b ? -1 : 1))) {
      if (!steady(file)) return null
      h.update(`${name}\0`)
    }
    return h.digest('hex')
  } catch {
    return null
  }
}

// ── 지은 화면의 표시 ── 내주는 폴더(live) 밖, 그 옆의 <이름>-api.json. page = 그 화면의 index.html: 표시를 모르는 옛 명령으로 지은 화면이나 갈아 끼우는 사이의 화면이면 맞지 않는다
type Mark = { page: string; print: string; at: number }
const markOf = (live: string) => `${live}-api.json`
const pageOf = (live: string) => createHash('sha256').update(readFileSync(join(live, 'index.html'))).digest('hex')

// 짓기 앞에 부르고, 돌려준 함수를 갈아 끼운 뒤에 부른다. 짓는 사이에 API의 파일이 바뀌었으면 표시를 지운다 (모름).
// 표시를 못 남겨도 짓기는 성공이다
export function markBuild(live: string, root = ROOT): () => void {
  const at = Date.now()
  const print = apiPrint(root)
  return () => {
    const file = markOf(live)
    const tmp = `${file}.${process.pid}-${randomBytes(6).toString('hex')}.tmp`
    try {
      if (print === null || apiPrint(root) !== print) return rmSync(file, { force: true })
      writeFileSync(tmp, JSON.stringify({ page: pageOf(live), print, at } satisfies Mark), { flag: 'wx' })
      renameSync(tmp, file)
    } catch {
      rmSync(tmp, { force: true })
    }
  }
}

function readMark(live: string): Mark | null {
  try {
    const file = markOf(live)
    if (!existsSync(file) || !lstatSync(file).isFile()) return null
    const m = JSON.parse(readFileSync(file, 'utf8')) as Partial<Mark> | null
    return typeof m?.print === 'string' && typeof m.at === 'number' && m.page === pageOf(live) ? (m as Mark) : null
  } catch {
    return null
  }
}

// ── 답에 싣는 값 ── '0' = 같거나 모른다. 다르면 이 프로세스가 지은 무작위 글자: 같은 일이면 같고 또 달라지면 바뀐다 — `나중에`를 누른 것과 다음 것을 가르는 데만 쓰고, 지문에서 뽑지 않는다
const LOOK_MS = 1000 // 표시는 요청마다가 아니라 이만큼에 한 번만 읽는다
export function behindOf({ live, print, since, now = Date.now }: { live: string; print: string | null; since: number; now?: () => number }): () => string {
  if (print === null) return () => '0'
  let looked = -Infinity
  let seen = ''
  let token = ''
  let value = '0'
  return () => {
    if (now() - looked < LOOK_MS) return value
    looked = now()
    const mark = readMark(live)
    // 짓기 시작한 때가 켠 때보다 앞이면 API가 화면보다 새것일 수 있다 (짓는 동안 먼저 켠 때도)
    if (mark?.print === print) seen = ''
    if (!mark || mark.print === print || mark.at <= since) return (value = '0')
    if (mark.print !== seen) token = randomBytes(6).toString('hex')
    seen = mark.print // 화면만 다시 지었거나 갈아 끼우는 동안 잠깐 모르게 된 것은 새 일이 아니다
    return (value = token)
  }
}

// server.ts가 켤 때 한 번. screen = 내주는 화면의 폴더 (pnpm site:build는 site, pnpm start는 start)
export const behindNow = (screen: 'site' | 'start') => {
  const since = performance.timeOrigin
  return behindOf({ live: join(ROOT, DIST, screen), print: apiPrint(ROOT, since), since })
}
