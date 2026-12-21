// 문서 사이트 하나를 짓는 차례: 자식 프로세스가 새 폴더에 짓기 → 결과 검사 → 자물쇠를 쥔 채 갈아 끼우기. 어디서 멈춰도 앞의 문서는 그대로다.
// 무엇을 실을지(글의 목록)와 짓기 전후의 검사는 부르는 쪽이 준다 — 작업실은 커밋한 글만(git), 받은 사람의 판은 폴더의 글 그대로
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { constants, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, extname, join, sep } from 'node:path'
import { createInterface } from 'node:readline'
import type { DocsSite } from './sites.ts'

export const DIST = 'apps/docs-server/dist' // 저장소 맨 위에서. 결과 · 자물쇠 · 장부가 앱의 것(apps/core/dist)과 따로다
export const BUILD_SCRIPT = 'apps/docs-server/build.ts'
export const liveOf = (dist: string, site: DocsSite) => join(dist, site.id)
export const ledgerOf = (dist: string, site: DocsSite) => join(dist, `${site.id}-ledger.json`)

// 지은 것의 "바뀌었나" 값. 처음이거나 장부가 깨졌으면 null → 다시 짓는다
export function builtKey(dist: string, site: DocsSite): string | null {
  try {
    return existsSync(join(liveOf(dist, site), 'index.html')) ? JSON.parse(readFileSync(ledgerOf(dist, site), 'utf8')).key : null
  } catch {
    return null
  }
}

// ── 지문 (git 없이 파일로) — 결과를 바꾸는 자리(site.scope)의 이름과 내용 ──
const PRINT_SKIP = new Set(['node_modules', 'dist', 'cache', '.temp', '.git', '.DS_Store'])
export function filePrint(root: string, site: DocsSite): string {
  const h = createHash('sha256')
  const take = (p: string) => void h.update(`${p}\0`).update(readFileSync(join(root, p))).update('\0')
  const walk = (at: string) => {
    for (const e of readdirSync(join(root, at), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (PRINT_SKIP.has(e.name) || e.name.endsWith('.tsbuildinfo')) continue
      const p = `${at}/${e.name}`
      if (e.isDirectory()) walk(p)
      else if (e.isFile()) take(p)
    }
  }
  for (const p of site.scope) {
    const at = p.replace(/\/$/, '')
    const st = lstatSync(join(root, at), { throwIfNoEntry: false })
    h.update(`[${p}]\0`)
    if (st?.isDirectory()) walk(at)
    else if (st?.isFile()) take(at)
  }
  return h.digest('hex')
}

export const isPage = (f: string) => f.endsWith('.md') && !/(^|\/)\./.test(f) // 점으로 시작하는 이름은 프로그램이 글로 읽지 않는다
// 대괄호가 든 이름의 글은 곁의 [x].paths.*를 코드로 돌린다 — 어느 판에서도 싣지 않는다 (설정의 srcExclude도 늘 뺀다)
export const hasBracket = (f: string) => /[[\]]/.test(f)
export const isShipped = (f: string) => isPage(f) && !hasBracket(f)

// 짓기의 판: committed = 커밋한 것만(작업실, 목록은 git이 정한다) · folder = 글 폴더 그대로(받은 사람의 판, 목록은 folderState). 기본값은 없다
export type Mode = 'committed' | 'folder'

// 글 폴더 그대로 (받은 사람의 판): 고리를 따라가지 않고 lstat으로 훑는다.
// committed = 실을 파일(점으로 시작하는 칸 · node_modules · dist · 고리를 뺀 보통 파일) · skip = 그 밖의 글 · skipDirs = 들어가지 않은 폴더(고리 폴더 포함)
// links · brackets = 건너뛴 고리 · 대괄호 이름의 수 (알리기만)
const FOLDER_SKIP = new Set(['node_modules', 'dist'])
export function folderState(src: string): { committed: string[]; skip: string[]; skipDirs: string[]; links: number; brackets: number } {
  const committed: string[] = []
  const skip: string[] = []
  const skipDirs: string[] = []
  let links = 0
  let brackets = 0
  const walk = (at: string) => {
    for (const name of readdirSync(join(src, at)).sort()) {
      const p = at ? `${at}/${name}` : name
      const st = lstatSync(join(src, p))
      if (st.isSymbolicLink()) {
        links++
        ;(name.endsWith('.md') ? skip : skipDirs).push(p)
      } else if (st.isDirectory()) {
        if (name.startsWith('.') || FOLDER_SKIP.has(name)) skipDirs.push(p)
        else walk(p)
      } else if (st.isFile()) {
        if (name.startsWith('.')) continue
        if (hasBracket(name) && name.endsWith('.md')) {
          brackets++
          skip.push(p)
        } else committed.push(p)
      }
    }
  }
  walk('')
  return { committed, skip, skipDirs, links, brackets }
}

// ── 짓는 자식: 정한 이름의 환경 변수만 · 시간 한도 · 부모가 신호를 받으면 끝낸다 ──
// Windows의 넷은 그 운영체제에만 있다 — 없으면 Node가 임시 자리 · 홈을 찾지 못한다
export const CHILD_ENV = ['PATH', 'HOME', 'TMPDIR', 'LANG', 'SystemRoot', 'USERPROFILE', 'TEMP', 'TMP']
export const CHILD_LIMIT = 8 * 60 * 1000 // 자물쇠가 풀리는 때(LOCK_STALE, 10분)보다 짧게
type Stdio = ['ignore', 'inherit' | 'ignore' | 'pipe', 'inherit' | 'ignore' | 'pipe']
export type ChildOptions = { cwd: string; limit?: number; stdio?: Stdio; say?: (line: string, bad: boolean) => void }
export function runChild(args: string[], { cwd, limit = CHILD_LIMIT, stdio = ['ignore', 'inherit', 'inherit'], say }: ChildOptions): Promise<void> {
  const env: Record<string, string> = { NODE_ENV: 'production' }
  for (const name of CHILD_ENV) if (process.env[name] !== undefined) env[name] = process.env[name]!
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, ['--disable-sigusr1', ...args], { cwd, env, stdio: say ? ['ignore', 'pipe', 'pipe'] : stdio, windowsHide: true })
    if (say) for (const [stream, bad] of [[child.stdout, false], [child.stderr, true]] as const) if (stream) createInterface({ input: stream }).on('line', (line) => say(line, bad))
    let why: string | null = null
    const stop = (text: string) => {
      why ??= text
      child.kill('SIGKILL') // 제 새 폴더에만 쓰므로 곧바로 끝내도 남는 것이 없다
    }
    const timer = setTimeout(() => stop(`${Math.round(limit / 1000)}초 안에 끝나지 않았다`), limit)
    const onSignal = () => stop('끊었다')
    const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const
    for (const s of signals) process.on(s, onSignal)
    const end = (error: Error | null) => {
      clearTimeout(timer)
      for (const s of signals) process.off(s, onSignal)
      if (error) fail(error)
      else done()
    }
    child.once('error', end)
    child.once('close', (code) => end(why ? new Error(why) : code === 0 ? null : new Error(`문서 짓기가 실패했다 (${code})`)))
  })
}

// ── 결과 검사 ──
const SERVED = new Set(['.html', '.js', '.css', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.woff2', '.ico'])
const TEXT = new Set(['.html', '.js', '.css', '.svg'])
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// out = 지은 폴더 · pages = 실을 글의 수 · root = 저장소 · texts = 글 폴더의 글 (손으로 적은 절대 경로를 뺄 때 견준다)
// homes = 경로 검사에 더할 자리 (받은 사람의 판: 홈 폴더)
export function checkOutput({ out, pages, root, texts, homes = [] }: { out: string; pages: number; root: string; texts: string[]; homes?: string[] }): { files: number; bytes: number } {
  const entries = readdirSync(out, { recursive: true, withFileTypes: true })
  for (const f of entries) if (!f.isFile() && !f.isDirectory()) throw new Error('결과에 심볼릭 링크가 있다')
  const files = entries.filter((e) => !e.isDirectory()).map((e) => join(e.parentPath, e.name))
  const html = files.filter((f) => f.endsWith('.html'))
  if (html.length !== pages + 1) throw new Error(`결과의 쪽이 ${html.length}개다 — 글 ${pages}개와 404 하나여야 한다`)
  const roots = [...new Set([root, ...homes].flatMap((r) => [r, realpathSync(r)]))].map((r) => r.replace(/[/\\]$/, '')).filter(Boolean)
  const paths = new RegExp(`(?:${roots.map(escapeRe).join('|')})[\\p{L}\\p{N}._/-]*`, 'gu')
  const written = texts.flatMap((t) => t.match(paths) ?? [])
  for (const f of files) {
    const [at, ext] = [f.slice(out.length + 1), extname(f).toLowerCase()]
    if (ext === '.map') throw new Error(`결과에 소스맵이 있다: ${at}`)
    if (!SERVED.has(ext) && at !== 'hashmap.json') throw new Error(`결과에 내주지 않는 종류가 있다: ${at}`)
    if (!TEXT.has(ext)) continue
    const text = readFileSync(f, 'utf8')
    if (ext !== '.html' && /\/[/*][#@] sourceMappingURL=\S+(?:\s*\*\/)?\s*$/.test(text)) throw new Error(`결과에 소스맵이 있다: ${at}`)
    if (ext === '.html' && /<script\b(?![^>]*\ssrc=)[^>]*>/i.test(text)) throw new Error(`쪽에 인라인 스크립트가 있다: ${at}`)
    if ((text.match(paths) ?? []).some((p) => !written.some((w) => w.startsWith(p)))) throw new Error(`결과에 이 컴퓨터의 경로가 있다: ${at}`)
  }
  return { files: files.length, bytes: files.reduce((n, f) => n + lstatSync(f).size, 0) }
}

// ── 갈아 끼우기: 파일마다 옆에 쓴 뒤 이름을 바꾼다. 새 결과에 없는 HTML은 남기지 않고(거둔 글이 계속 열리지 않게), 옛 조각은 바로 앞 빌드의 것만 ──
const filesOf = (dir: string) =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => join(e.parentPath, e.name).slice(dir.length + 1))
    : []
const stat = (p: string) => lstatSync(p, { throwIfNoEntry: false })

// 이름이 겹칠 수 없고(프로세스 번호 + 무작위), 있으면 쓰지 않는다
function replace(to: string, write: (tmp: string) => void) {
  const tmp = `${to}.${process.pid}-${randomBytes(6).toString('hex')}.tmp`
  try {
    write(tmp)
    renameSync(tmp, to)
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') rmSync(tmp, { force: true })
    throw e
  }
}
const sameContent = (a: string, b: string) => !!stat(b)?.isFile() && readFileSync(a).equals(readFileSync(b))

// 폴더 자리가 고리면 멈춘다 (live · 그 안쪽 폴더)
function noLinks(live: string, files: string[]) {
  const dirs = new Set([live])
  for (const f of files) for (let d = dirname(f); d !== '.'; d = dirname(d)) dirs.add(join(live, d))
  for (const d of dirs) if (stat(d)?.isSymbolicLink()) throw new Error(`${d}이(가) 심볼릭 링크다 — 갈아 끼우지 않음`)
}

// note = 장부에 함께 적을 것 (바뀌었나를 견줄 값 등)
export function swapDocs({ next, live, ledger, note = {} }: { next: string; live: string; ledger: string; note?: Record<string, unknown> }): { kept: number; removed: number } {
  const fresh = filesOf(next).filter((f) => f !== 'hashmap.json')
  if (!fresh.includes('index.html')) throw new Error('문서 빌드에 index.html이 없다 — 갈아 끼우지 않음')
  noLinks(live, [...fresh, join('assets', 'x')])
  const isAsset = (f: string) => f.startsWith(`assets${sep}`)
  let before: string[] = []
  try {
    const { assets } = JSON.parse(readFileSync(ledger, 'utf8'))
    if (Array.isArray(assets)) before = assets
  } catch {
    // 처음이거나 깨짐 → 앞 빌드를 모르므로 옛 조각을 남기지 않는다
  }
  for (const f of [...fresh.filter(isAsset), ...fresh.filter((f) => !isAsset(f) && f !== 'index.html'), 'index.html']) {
    const [from, to] = [join(next, f), join(live, f)]
    if (sameContent(from, to)) continue
    mkdirSync(dirname(to), { recursive: true })
    replace(to, (tmp) => copyFileSync(from, tmp, constants.COPYFILE_EXCL))
  }
  const keep = new Set([...fresh, ...before.filter((f) => isAsset(f))])
  let removed = 0
  let kept = 0
  for (const f of filesOf(live)) {
    if (!keep.has(f)) {
      rmSync(join(live, f))
      removed++
    } else if (!fresh.includes(f)) kept++
  }
  replace(ledger, (tmp) => writeFileSync(tmp, JSON.stringify({ ...note, assets: fresh.filter(isAsset) }), { flag: 'wx' }))
  return { kept, removed }
}

// ── 자물쇠: 폴더 하나(mkdir은 한쪽만 된다). 만든 지 LOCK_STALE이 지난 것은 죽은 것으로 보고 푼다 ──
export const LOCK_STALE = 10 * 60 * 1000

// check = 아직 내 자물쇠인가(아니면 던짐 — 잠든 사이에 풀린 늦은 빌드가 새 빌드를 덮지 않게) · release
export function lock(dir: string, { now = Date.now() } = {}): { check: () => void; release: () => void } {
  const mine = join(dir, `${process.pid}-${randomBytes(6).toString('hex')}`)
  try {
    mkdirSync(dir)
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
    const st = lstatSync(dir)
    if (!st.isDirectory()) throw new Error(`빌드 잠금 자리(${dir})에 폴더가 아닌 것이 있다`)
    const left = LOCK_STALE - (now - st.mtimeMs)
    if (left > 0) throw new Error(`다른 빌드가 도는 중이다 (끊긴 빌드의 잠금이면 ${Math.ceil(left / 60_000)}분 뒤 풀린다)`)
    const dead = `${dir}.dead-${randomBytes(6).toString('hex')}`
    renameSync(dir, dead) // 둘이 함께 풀려 하면 한쪽만 된다
    rmSync(dead, { recursive: true, force: true })
    mkdirSync(dir)
  }
  writeFileSync(mine, '', { flag: 'wx' })
  return {
    check: () => {
      if (!stat(mine)) throw new Error('빌드 잠금이 풀렸다 (너무 오래 걸림) — 다시 돌린다')
    },
    release: () => {
      if (stat(mine)) rmSync(dir, { recursive: true, force: true })
    },
  }
}

// ── 한 사이트 짓기 ──
// look = 자물쇠를 쥔 뒤 실을 글을 정한다 (committed = 글 폴더에서의 자리 · skip = 빼는 글 · note = 장부에 적을 것).
// recheck = 결과 검사 뒤, 갈아 끼우기 전에 한 번 더 (짓는 사이에 바뀌었으면 던진다)
// skipDirs = 들어가지 않은 폴더 (folder 판만 — 설정이 그 아래 글을 모두 뺀다)
export type Plan = { committed: string[]; skip: string[]; skipDirs?: string[]; note: Record<string, unknown> }
export type MakeOptions = {
  mode: Mode
  root: string
  site: DocsSite
  dist?: string
  script?: string
  look: () => Plan
  recheck?: (plan: Plan) => void
  child?: Omit<ChildOptions, 'cwd'>
}
export type Made = { pages: number; skipped: number; seconds: number; files: number; bytes: number; kept: number; removed: number }

// 판에 맞는 목록인가. 아니면 던진다 — 작업실이 목록을 빠뜨렸을 때 커밋 검사가 조용히 풀리지 않게
export function checkPlan(mode: unknown, plan: Partial<Plan>): asserts plan is Plan {
  if (mode !== 'committed' && mode !== 'folder') throw new Error(`짓기의 판이 없거나 모르는 값이다 (${String(mode)}) — committed · folder 가운데 하나`)
  if (!Array.isArray(plan.committed) || !Array.isArray(plan.skip)) throw new Error(`${mode} 판인데 실을 목록이나 뺄 목록이 없다`)
  if (mode === 'committed' && plan.skipDirs?.length) throw new Error('committed 판은 폴더를 통째로 빼지 않는다')
}

export async function makeDocs({ mode, root, site, dist = join(root, DIST), script = join(root, BUILD_SCRIPT), look, recheck, child = {} }: MakeOptions): Promise<Made> {
  root = root.replace(/[/\\]$/, '')
  mkdirSync(dist, { recursive: true })
  const held = lock(join(dist, `${site.id}.lock`))
  let next: string | null = null
  const clean = () => {
    if (next) rmSync(next, { recursive: true, force: true })
    held.release()
  }
  process.once('exit', clean) // 짓는 중에 프로세스가 끝나면 아래의 finally까지 가지 못한다
  try {
    const plan = look()
    checkPlan(mode, plan)
    for (const d of readdirSync(dist)) if (d.startsWith('next-') && Date.now() - statSync(join(dist, d)).mtimeMs > 3_600_000) rmSync(join(dist, d), { recursive: true, force: true })
    next = mkdtempSync(join(dist, 'next-'))
    const src = join(root, site.src)
    writeFileSync(join(next, 'order.json'), JSON.stringify({ mode, src, skip: plan.skip, skipDirs: plan.skipDirs ?? [], committed: plan.committed }))
    const t0 = performance.now()
    await runChild([script, next], { cwd: join(root, 'apps/docs-server'), ...child })
    const pages = plan.committed.filter(isShipped)
    const homes = mode === 'folder' ? [homedir()] : []
    const size = checkOutput({ out: join(next, 'out'), pages: pages.length, root, homes, texts: plan.committed.filter((f) => /\.(md|svg)$/.test(f)).map((f) => readFileSync(join(src, f), 'utf8')) })
    recheck?.(plan)
    held.check()
    const r = swapDocs({ next: join(next, 'out'), live: liveOf(dist, site), ledger: ledgerOf(dist, site), note: plan.note })
    return { pages: pages.length, skipped: plan.skip.filter(isPage).length, seconds: (performance.now() - t0) / 1000, ...size, ...r }
  } finally {
    process.off('exit', clean)
    clean()
  }
}
