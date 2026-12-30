// 내 자료 폴더의 자리 — 짓는 곳은 여기 하나 (docs/security/security-public-start.md ST1 ~ ST4). 이름은 user-folder.ts.
// 공개판에서는 환경 변수 MADELEINE_DATA_DIR로 폴더를 통째로 옮기고, 우리가 만든 폴더라는 표지를 본다. 이 저장소에서는 둘 다 하지 않는다:
// 변수가 있으면 멈춘다 — 남은 변수 하나로 쓰는 사이트가 빈 카드 · 빈 설정으로 뜨지 않게 (ST2)
import { randomBytes } from 'node:crypto'
import { chmodSync, linkSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join, parse, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DbStop, stopOf } from './db-stop.ts'
import { readEnv, type Env } from './env.ts'
import { canonical, inCloud, within } from './places.ts'
import { GUARDED_FOLDERS, PUBLIC, USER_FOLDER } from './user-folder.ts'

const repo = () => fileURLToPath(new URL('../../..', import.meta.url))
const NAME = 'MADELEINE_DATA_DIR'

// own · root는 시험이 바꿔 끼운다
export function userDir(home = homedir(), env: Env = process.env, { own = PUBLIC, root }: { own?: boolean; root?: string } = {}): string {
  const raw = readEnv(env, 'DATA_DIR')
  if (raw === undefined) return join(home, USER_FOLDER)
  if (!own) throw new DbStop(`이 저장소에서는 ${NAME}를 받지 않는다 → 변수를 지운다`)
  if (!isAbsolute(raw)) throw new DbStop(`${NAME}는 절대 경로여야 한다`)
  const dir = resolve(raw)
  const at = canonical(dir)
  if (/^[\\/]{2}/.test(dir)) throw new DbStop(`${NAME}에 네트워크 폴더를 주지 않는다 (자료가 깨진다)`)
  if ([parse(dir).root, home].some((p) => canonical(p) === at) || within(dir, root ?? repo())) throw new DbStop(`자료 폴더를 둘 수 없는 자리다: ${dir} → 홈 안이나 다른 디스크의 빈 폴더를 준다`)
  if (GUARDED_FOLDERS.some((name) => within(dir, join(home, name)))) throw new DbStop(`다른 자료 폴더의 안이다: ${dir} → 그 밖의 빈 폴더를 준다`)
  if (inCloud(dir, home)) throw new DbStop(`다른 컴퓨터로 올라가는 폴더에는 자료를 두지 않는다 (자료가 깨진다): ${dir}`)
  return dir
}

// ── 표지 ── 같은 이름의 남의 폴더를 건드리지 않는다
export const USER_MARK = 'user-folder.txt'
export const CONFIG = 'config.json'
const MARK_TEXT = '앱의 자료가 모두 든 폴더다. 지우면 자료도 지워진다. 이 파일이 없으면 앱이 이 폴더를 남의 것으로 보고 켜지 않는다.\n'

const kindAt = (p: string) => lstatSync(p, { throwIfNoEntry: false })

// ── 구조 번호 ── 폴더 안의 자리가 몇 번째 모양인가 (docs/spec/spec-folder-layout.md). 표지가 있는 폴더에서만 본다.
// 옛 앱이 새 모양의 폴더를 빈 것으로 알고 켜지 않게 한다. 폴더를 옮기거나 나누거나, 옛 앱이 새 파일을 잘못 덮어쓸 수 있을 때만 올린다
export const LAYOUT_FILE = 'layout.json'
export const LAYOUT = 1 // 이 앱이 아는 가장 큰 번호

// 읽기만 한다. 파일이 없으면 null (번호가 생기기 전의 폴더 = 1). 오류 글에 파일의 내용을 싣지 않는다
function lookLayout(dir: string): number | null {
  const file = join(dir, LAYOUT_FILE)
  const bad = () => new DbStop(`자료 폴더의 구조 번호를 읽지 못했다: ${file}\n아무것도 바꾸지 않았다 → 이 파일을 고쳤으면 앞의 글로 되돌리고, 아니면 복사해 둔 자료 폴더에서 같은 파일을 가져온다`)
  const there = kindAt(file)
  if (!there) return null
  if (!there.isFile() || there.size > 4096) throw bad()
  const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
  let n: unknown
  try {
    n = (JSON.parse(text) as { layout?: unknown } | null)?.layout
  } catch {
    throw bad()
  }
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) throw bad()
  if (n > LAYOUT) throw new DbStop(`더 새 버전의 앱이 정리한 자료 폴더다: ${dir}\n자료는 그대로이고 아무것도 바꾸지 않았다 → 새 버전을 받아 켠다 (git pull, pnpm install, pnpm start). 이 버전을 쓰려면 업데이트하기 전에 복사해 둔 자료 폴더로 켠다`)
  return n
}

// 다 쓴 파일을 제자리에 건다 — 쓰다 끊겨도 반쪽이 남지 않고, 함께 켜진 다른 프로그램이 먼저 둔 것을 덮지 않는다
function writeLayout(dir: string): void {
  const file = join(dir, LAYOUT_FILE)
  const tmp = join(dir, `.${LAYOUT_FILE}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`)
  try {
    writeFileSync(tmp, `{ "layout": ${LAYOUT} }\n`, { mode: 0o600, flag: 'wx' })
    try {
      linkSync(tmp, file)
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST' && !kindAt(file)) renameSync(tmp, file) // 하드 링크가 없는 디스크
    }
  } finally {
    rmSync(tmp, { force: true })
  }
}

// 읽기만 한다. 우리 것도 빈 것도 아니면, 우리 것이라도 구조 번호가 새것이거나 읽히지 않으면 멈춘다.
// 설정 파일만 든 것은 빈 것이다 — 처음 켤 때 번호가 차 있던 사람은 그 파일부터 만든다. .DS_Store는 맥이 열어만 봐도 만든다
export function lookUserDir(dir: string): 'none' | 'empty' | 'ours' {
  try {
    const there = kindAt(dir)
    if (!there) return 'none'
    if (there.isSymbolicLink()) throw new DbStop(`자료 폴더가 심볼릭 링크다: ${dir} → 진짜 폴더의 경로를 ${NAME}로 준다`)
    if (!there.isDirectory()) throw new DbStop(`자료 폴더의 자리에 폴더가 아닌 것이 있다: ${dir}. 건드리지 않았다`)
    const names = readdirSync(dir) // 표지보다 먼저 읽는다: 우리는 표지를 맨 먼저 쓰므로, 그 사이에 함께 켜진 프로그램이 만든 폴더를 남의 것으로 보지 않는다
    if (kindAt(join(dir, USER_MARK))?.isFile()) {
      lookLayout(dir)
      return 'ours'
    }
    if (names.every((f) => f === CONFIG || f === '.DS_Store')) return 'empty'
  } catch (e) {
    throw stopOf(`자료 폴더를 열지 못했다: ${dir}`, e)
  }
  throw new DbStop(`다른 프로그램의 폴더가 이미 있다: ${dir}. 건드리지 않았다\n그 폴더의 이름을 바꾸거나, 환경 변수 ${NAME}에 다른 빈 폴더의 절대 경로를 주고 다시 켠다`)
}

// 이 폴더에 무엇이든 쓰기 전에 지난다 (openDb · 되돌리기). 새로 만들면 표지가 맨 먼저, 구조 번호가 그다음이다. 이 저장소에서는 아무 일도 하지 않는다
export function claimUserDir(dir = userDir(), own = PUBLIC): void {
  if (!own) return
  const ours = lookUserDir(dir) === 'ours'
  try {
    if (!ours) {
      mkdirSync(dir, { recursive: true, mode: 0o700 })
      writeFileSync(join(dir, USER_MARK), MARK_TEXT, { mode: 0o600, flag: 'wx' })
    }
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw stopOf(`자료 폴더를 만들지 못했다: ${dir}`, e) // 있으면 함께 켜진 다른 프로그램이 방금 쓴 것
  }
  try {
    if (lookLayout(dir) === null) {
      writeLayout(dir)
      lookLayout(dir) // 다른 프로그램이 먼저 둔 것이면 그 번호를 따른다
    }
  } catch (e) {
    throw stopOf(`자료 폴더의 구조 번호를 쓰지 못했다: ${dir}`, e)
  }
  if (process.platform !== 'win32') chmodSync(dir, 0o700) // Windows에서는 뜻이 없는 숫자다
}

// ── 설정 ── 자료 폴더의 config.json { "port": 첫 번호, "writing": 원고 폴더, "docsLanguage": 문서의 시작 언어, "sessions": 세션 기록을 읽을 폴더 }. 원고 폴더의 자리를 따지는 것은 book-places.ts. 번호의 값은 주소와 허락 목록에 글로 들어가므로 정수만 (ST4)
const PORT_MIN = 1024
const PORT_MAX = 65531 // 나머지 넷이 뒤따른다
export const portOf = (text: string): number | null => (/^[1-9]\d{3,4}$/.test(text) && Number(text) >= PORT_MIN && Number(text) <= PORT_MAX ? Number(text) : null)

// 적지 않았으면 null. 오류 글에 파일의 내용을 싣지 않는다
export const configPort = (dir: string): number | null => configOf(dir).port
export type Config = { port: number | null; writing?: string; docsLanguage?: unknown; sessions?: unknown } // docsLanguage · sessions는 적힌 값 그대로 — 따지는 것은 docsLanguageOf · session-places.ts (틀려도 멈추지 않는다)
const KNOWN = ['port', 'writing', 'docsLanguage', 'sessions']
export function configOf(dir: string): Config {
  const file = join(dir, CONFIG)
  const bad = (why: string) => new DbStop(`${file}: ${why} → { "port": 19140, "writing": "/내/원고 폴더" }처럼 적는다. 두 칸 다 없어도 된다`)
  let sources: Record<string, string | undefined> = {}
  let writing: string | undefined
  let docsLanguage: unknown
  let sessions: unknown
  try {
    const there = kindAt(file)
    if (!there) return { port: null }
    if (!there.isFile() || there.size > 4096) throw bad('보통 파일이 아니거나 너무 크다')
    const found: [key: string, holder: unknown, source: string | undefined][] = []
    const reviver = function (this: unknown, key: string, v: unknown, context?: { source?: string }) {
      if (key) found.push([key, this, context?.source])
      return v
    }
    const v = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''), reviver) as unknown // Windows의 편집기는 앞에 BOM을 붙이기도 한다
    sources = Object.fromEntries(found.filter(([, holder]) => holder === v).map(([key, , source]) => [key, source])) // 맨 위 칸만 — sessions 안의 같은 이름(폴더 이름 port)이 번호를 덮지 않게
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw bad('꼴이 틀렸다')
    if (Object.keys(v).some((k) => !KNOWN.includes(k))) throw bad('모르는 칸이 있다. 아는 칸은 port · writing · docsLanguage · sessions다')
    if ('writing' in v) {
      if (typeof v.writing !== 'string') throw bad('writing은 따옴표로 감싼 경로여야 한다')
      writing = v.writing
    }
    if ('docsLanguage' in v) docsLanguage = v.docsLanguage
    if ('sessions' in v) sessions = v.sessions
    if (!('port' in v)) return { port: null, writing, ...(docsLanguage !== undefined && { docsLanguage }), ...(sessions !== undefined && { sessions }) }
    if (typeof v.port !== 'number') throw bad('port는 따옴표 없는 정수여야 한다')
  } catch (e) {
    if (e instanceof SyntaxError) throw bad('JSON으로 읽지 못했다 (UTF-8로 저장했는지 본다)')
    throw stopOf(`설정 파일을 읽지 못했다: ${file}`, e)
  }
  const port = portOf(sources.port ?? '')
  if (port === null) throw bad(`port는 ${PORT_MIN} ~ ${PORT_MAX}의 정수여야 한다`)
  return { port, writing, ...(docsLanguage !== undefined && { docsLanguage }), ...(sessions !== undefined && { sessions }) }
}

// 문서의 시작 언어 (#204, docs/plan/plan-public-docs-server.md 15-2 3 — 사이트 전체 설정이 생기면 그리로 옮기는 임시 자리).
// 정하는 것: /docs/로 들어왔을 때의 언어 · 앱의 문서 단추 · 켤 때 터미널의 문서 주소. 언어 바꾸기는 그대로다
// lang: 적지 않았으면 null(지금처럼 브라우저 언어). bad: 다른 값을 적었다 — 켤 때 한 줄 알리고 쓰지 않는다 (값은 옮기지 않는다)
// 받은 사람의 판에서만 읽는다 — 이 저장소(own 거짓)는 늘 null. 설정의 다른 칸이 틀렸으면 이미 first-port가 멈췄다
export const DOCS_LANGUAGES = ['ko', 'en'] as const
export type DocsLanguage = (typeof DOCS_LANGUAGES)[number]
export function docsLanguageOf(dir = userDir(), own = PUBLIC): { lang: DocsLanguage | null; bad: boolean } {
  if (!own || lookUserDir(dir) === 'none') return { lang: null, bad: false }
  const { docsLanguage: v } = configOf(dir)
  if (v === undefined) return { lang: null, bad: false }
  return DOCS_LANGUAGES.includes(v as DocsLanguage) ? { lang: v as DocsLanguage, bad: false } : { lang: null, bad: true }
}
export const DOCS_LANGUAGE_BAD = `${CONFIG}의 docsLanguage는 "ko"나 "en"이다. 적은 값은 쓰지 않고 브라우저의 언어를 따른다`
