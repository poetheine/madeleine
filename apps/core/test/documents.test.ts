// 문서 파일의 길과 저장 (docs/security/security-documents.md DC1 ~ DC10 · DC20). 글은 모두 지어낸 것이고, 늘 임시 폴더에서만 쓴다
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { bytesFor, onlyFewChecks, textOf } from '../../core-api/src/documents/bytes'
import { DOC_OFF_REASON, DOC_READ_REASON, documentDenyReason, documentSetupOf, isDocumentRoute, mountDocuments } from '../../core-api/src/documents/routes'
import { readDocument, saveDocument } from '../../core-api/src/documents/store'
import documentsPart from '../../core-api/src/parts/documents'
import { DOC_BODY_MAX, DOC_MAX, DOCS_BACKUPS, DOCS_FOLDER, isDocName, parseDocPut, pressCheck } from '../../../packages/db/src/document-rules'
import { changesBetween } from '../../../packages/db/src/home-confirm'
import { loadPages } from '../../../packages/db/src/data'
import { layer, parseHome } from '../../../packages/db/src/home-file'
import { touchesDocuments } from '../../../packages/db/src/document-places'
import type { Io } from '../../../packages/db/src/safe-files'
import { checkLines } from '../../../packages/foundry/src/shared/ui/rich-text/parse'
import { shapeOf } from '../../../schemas/home-cards'
import type { HomeSection } from '../../../schemas/page-schema'

const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'documents-')))
afterAll(() => rmSync(TMP, { recursive: true, force: true }))
const posix = process.platform !== 'win32'
const MARK = 'canary-q7z'
const DOC = 'my-context'
let n = 0
// 지어낸 자료 폴더 (작업하는 저장소의 꼴이라 표지가 없다)
function place(files: Record<string, string | Buffer> = {}) {
  const dir = join(TMP, `${MARK}-${n++}`)
  mkdirSync(dir, { mode: 0o700 })
  if (Object.keys(files).length) mkdirSync(join(dir, DOCS_FOLDER), { mode: 0o700 })
  for (const [f, text] of Object.entries(files)) writeFileSync(join(dir, DOCS_FOLDER, f), text)
  return { mine: { dir, own: false }, dir, docs: join(dir, DOCS_FOLDER), file: join(dir, DOCS_FOLDER, `${DOC}.md`), backups: join(dir, DOCS_BACKUPS, DOC) }
}
const ready = (mine: { dir: string; own: boolean }) => {
  const v = readDocument(mine, DOC)
  if (v.state !== 'ready') throw new Error(JSON.stringify(v))
  return v
}
const stopped = (go: () => unknown) => {
  try {
    go()
  } catch (e) {
    return e as Error & { status: number }
  }
  throw new Error('멈추지 않았다')
}

// ── 길 ── 어느 사이트인지는 시험이 준다
const SCREEN = { 'sec-fetch-site': 'same-origin', origin: 'http://screen.test', 'content-type': 'application/json' }
function apiOf(mine: { dir: string; own: boolean }, id: 'author' | 'team' = 'author') {
  const made = vi.fn(() => mine)
  const setup = documentSetupOf({ id }, made)
  const site = { id, pressed: (a: { secFetchSite?: string; origin?: string }) => (a.secFetchSite !== 'same-origin' ? '누른 것만' : a.origin !== SCREEN.origin ? 'Origin' : null) } as never
  const app = new Hono().basePath('/api')
  app.use('*', async (c, next) => {
    const path = new URL(c.req.url).pathname
    if (!isDocumentRoute(c.req.method, path)) return c.json({ detail: '없는 길' }, 404)
    const why = documentDenyReason(setup, site, { method: c.req.method, secFetchSite: c.req.header('sec-fetch-site'), origin: c.req.header('origin') })
    return why ? c.json({ detail: why }, 403) : next()
  })
  mountDocuments({ get: (p: string, b: never) => app.get(p, b), put: (p: string, b: never) => app.put(p, b) } as never, setup)
  const ask = async (method: string, name: string, body?: unknown, headers: Record<string, string> = SCREEN) => {
    const r = await app.request(`/api/documents/${name}`, { method, headers, ...(body !== undefined && { body: typeof body === 'string' ? body : JSON.stringify(body) }) })
    const text = await r.text()
    return { status: r.status, cache: r.headers.get('cache-control'), text, json: JSON.parse(text) as any }
  }
  return { ask, made }
}

describe('폴더의 이름', () => {
  it('저장소의 docs/와 헷갈리지 않는 이름이다', () => expect([DOCS_FOLDER, DOCS_BACKUPS]).toEqual(['my-documents', 'my-documents-backups']))
})

describe('문 (DC1)', () => {
  it('묶음의 선언: 화면에서 온 것만 · 남기지 않음 · 개발 사이트는 무엇으로도 열리지 않음', () => {
    expect([documentsPart.prefixes, documentsPart.env, documentsPart.screenOnly, documentsPart.noStore]).toEqual([['/documents'], [], true, true])
    const { routes } = documentsPart.open({} as never, { id: 'team', pressed: () => null })
    expect(Object.entries(routes).map(([r, d]) => [r, d.kind, 'team' in d && d.team])).toEqual([['GET /documents/:name', 'opened', 'never'], ['PUT /documents/:name', 'pressed', 'never']])
  })
  it('개발 사이트에는 폴더의 자리를 주지 않는다: 두 길 모두 403', async () => {
    const w = place({ [`${DOC}.md`]: MARK })
    const { ask, made } = apiOf(w.mine, 'team')
    for (const [m, body] of [['GET'], ['PUT', { text: 'x', base: null }]] as const) {
      const r = await ask(m, DOC, body)
      expect([r.status, r.json.detail, r.text.includes(MARK)]).toEqual([403, DOC_OFF_REASON, false])
    }
    expect(made).not.toHaveBeenCalled()
  })
  it('머리 없음 · none · cross-site · 다른 Origin은 403. 답마다 no-store', async () => {
    const w = place({ [`${DOC}.md`]: MARK })
    const { ask } = apiOf(w.mine)
    for (const site of ['', 'none', 'cross-site', 'same-site']) {
      const headers: Record<string, string> = { 'content-type': 'application/json', origin: SCREEN.origin, ...(site && { 'sec-fetch-site': site }) }
      expect((await ask('GET', DOC, undefined, headers)).json.detail).toBe(DOC_READ_REASON)
      expect((await ask('PUT', DOC, { text: 'x', base: null }, headers)).status).toBe(403)
    }
    expect((await ask('PUT', DOC, { text: 'x', base: null }, { ...SCREEN, origin: 'http://other.test' })).status).toBe(403)
    expect(readFileSync(w.file, 'utf8')).toBe(MARK)
    const ok = await ask('GET', DOC)
    expect([ok.status, ok.cache, ok.json.text]).toEqual([200, 'no-store', MARK])
    expect((await ask('PUT', DOC, '{')).cache).toBe('no-store')
  })
})

describe('이름 (DC2)', () => {
  it('꼴 하나: 소문자 · 숫자 · - 64자까지, 장치 이름은 거절', () => {
    for (const ok of [DOC, 'a', '1', 'a'.repeat(64), 'com10', 'console']) expect([ok, isDocName(ok)]).toEqual([ok, true])
    for (const bad of ['', '..', '-a', 'a'.repeat(65), 'A', '글', 'a.md', 'a/b', 'a\\b', 'a\n', 'con', 'nul', 'prn', 'aux', 'com1', 'lpt9', 7, null]) expect([bad, isDocName(bad)]).toEqual([bad, false])
  })
  it('길로도 404이고 파일에 닿지 않는다', async () => {
    const w = place({ 'a.md': MARK })
    const { ask } = apiOf({ get dir(): string { throw new Error('파일에 닿으면 안 된다') }, own: false })
    for (const bad of ['%2e%2e', '%2E%2E%2Fa', 'a%2fb', '..%5ca', 'A', encodeURIComponent('글'), 'a'.repeat(65), 'con', '', 'a/b', 'a.md', '%61']) for (const m of ['GET', 'PUT']) expect([bad, m, (await ask(m, bad, m === 'PUT' ? { text: 'x', base: null } : undefined)).status]).toEqual([bad, m, 404])
    expect(readdirSync(w.docs)).toEqual(['a.md'])
    for (const m of ['POST', 'PATCH', 'DELETE']) expect(isDocumentRoute(m, `/api/documents/${DOC}`)).toBe(false)
  })
  it('답 · 오류 · 터미널에 글과 절대 경로가 없고, 터미널에는 문서의 이름도 없다', async () => {
    const said: unknown[] = []
    const spies = (['log', 'error', 'warn', 'info'] as const).map((k) => vi.spyOn(console, k).mockImplementation((...a) => void said.push(a)))
    const w = place({ [`${DOC}.md`]: `${MARK} 글` })
    const { ask } = apiOf(w.mine)
    const folder = `${MARK}-`
    symlinkSync(w.dir, join(w.dir, DOCS_BACKUPS))
    const refused = await ask('PUT', DOC, { text: '새 글', base: ready(w.mine).print })
    expect([refused.status, refused.text.includes(folder), refused.text.includes(MARK)]).toEqual([409, false, false])
    if (posix && process.getuid?.() !== 0) {
      chmodSync(w.file, 0)
      const r = await ask('GET', DOC)
      expect([r.json, r.text.includes(folder)]).toEqual([{ state: 'unreadable', why: 'failed' }, false])
    }
    spies.forEach((s) => s.mockRestore())
    expect(said).toEqual([])
  })
})

describe('읽기 (DC5)', () => {
  it('없으면 none이고 아무것도 만들지 않는다', () => {
    const w = place()
    expect([readDocument(w.mine, DOC), readdirSync(w.dir)]).toEqual([{ state: 'none' }, []])
    expect(readDocument({ dir: join(w.dir, 'none'), own: true }, DOC)).toEqual({ state: 'none' })
  })
  it('링크 · 폴더 · 하드 링크 · 너무 큼 · UTF-8 아님 · U+0000 · 대소문자가 다른 이름은 까닭 낱말로', () => {
    const why = (lay: (w: ReturnType<typeof place>) => void) => {
      const w = place({ 'other.md': '다른 글' })
      lay(w)
      const v = readDocument(w.mine, DOC)
      return v.state === 'unreadable' ? v.why : v.state
    }
    expect(why((w) => symlinkSync(join(w.docs, 'other.md'), w.file))).toBe('link')
    expect(why((w) => (writeFileSync(join(w.dir, 'out.md'), 'x'), symlinkSync(join(w.dir, 'out.md'), w.file)))).toBe('link')
    expect(why((w) => symlinkSync(join(w.dir, 'nowhere'), w.file))).toBe('link')
    expect(why((w) => mkdirSync(w.file))).toBe('not-file')
    expect(why((w) => linkSync(join(w.docs, 'other.md'), w.file))).toBe('hard-link')
    expect(why((w) => writeFileSync(w.file, 'a'.repeat(DOC_MAX + 1)))).toBe('big')
    expect(why((w) => writeFileSync(w.file, 'a'.repeat(DOC_MAX)))).toBe('ready')
    expect(why((w) => writeFileSync(w.file, Buffer.from([0x61, 0xff])))).toBe('not-text')
    expect(why((w) => writeFileSync(w.file, 'a\0b'))).toBe('not-text')
    if (posix) expect(why((w) => execFileSync('mkfifo', [w.file]))).toBe('not-file')
    const folded = place({ 'My-Context.md': '글' })
    if (existsSync(folded.file)) expect(readDocument(folded.mine, DOC)).toEqual({ state: 'unreadable', why: 'other-name' })
  })
  it('폴더가 링크 · 파일 · 아무나 고칠 수 있음이면 읽지도 쓰지도 않는다', () => {
    const lays: ((w: ReturnType<typeof place>) => void)[] = [(w) => (mkdirSync(join(w.dir, 'out')), symlinkSync(join(w.dir, 'out'), w.docs)), (w) => writeFileSync(w.docs, 'x')]
    if (posix) lays.push((w) => (mkdirSync(w.docs), chmodSync(w.docs, 0o777)), (w) => (mkdirSync(w.docs), chmodSync(w.dir, 0o777)))
    for (const lay of lays) {
      const w = place()
      lay(w)
      expect(readDocument(w.mine, DOC)).toEqual({ state: 'unreadable', why: 'place' })
      expect(saveDocument(w.mine, DOC, { text: 'x', base: null })).toEqual({ state: 'conflict', now: { state: 'unreadable', why: 'place' } })
      expect([existsSync(w.file), existsSync(join(w.dir, 'out', `${DOC}.md`))]).toEqual([false, false])
    }
  })
})

describe('저장 (DC4 · DC6 · DC9 · DC20)', () => {
  it('새 파일: 폴더 0700 · 파일 0600. 다시 저장하면 앞의 바이트가 직전 파일에', () => {
    const w = place()
    const first = saveDocument(w.mine, DOC, { text: '첫 글\n', base: null })
    expect([first.state, readFileSync(w.file, 'utf8'), existsSync(w.backups)]).toEqual(['saved', '첫 글\n', false])
    if (posix) expect([statSync(w.docs).mode & 0o777, statSync(w.file).mode & 0o777]).toEqual([0o700, 0o600])
    const v = ready(w.mine)
    expect(first.state === 'saved' && first.now.print).toBe(v.print)
    saveDocument(w.mine, DOC, { text: '둘째\n', base: v.print })
    const [kept] = readdirSync(w.backups)
    expect([readFileSync(join(w.backups, kept), 'utf8'), kept.endsWith('.md'), readdirSync(w.docs)]).toEqual(['첫 글\n', true, [`${DOC}.md`]])
  })
  it('본 것과 다르면 409: 있음 · 지문이 다름 · 사라짐 · 읽을 수 없게 됨. 덮지 않는다', async () => {
    const w = place({ [`${DOC}.md`]: '열 때' })
    const { ask } = apiOf(w.mine)
    const base = ready(w.mine).print
    const no = await ask('PUT', DOC, { text: '내 글', base: null })
    expect([no.status, no.json.now.state, no.json.now.text, no.json.detail.includes('열 때')]).toEqual([409, 'ready', '열 때', false])
    writeFileSync(w.file, '밖에서')
    const changed = await ask('PUT', DOC, { text: '내 글', base })
    expect([changed.status, changed.json.now.text, readFileSync(w.file, 'utf8')]).toEqual([409, '밖에서', '밖에서'])
    writeFileSync(w.file, '또 밖에서') // 409를 본 뒤 또 바뀜
    expect((await ask('PUT', DOC, { text: '내 글', base: changed.json.now.print })).json.now.text).toBe('또 밖에서')
    const again = await ask('GET', DOC)
    expect((await ask('PUT', DOC, { text: '내 글', base: again.json.print })).status).toBe(200)
    expect(readFileSync(join(w.backups, readdirSync(w.backups).sort().at(-1)!), 'utf8')).toBe('또 밖에서')
    unlinkSync(w.file)
    expect((await ask('PUT', DOC, { text: '내 글', base })).json.now).toEqual({ state: 'none' })
    writeFileSync(w.file, Buffer.from([0xff]))
    for (const b of [null, base]) expect((await ask('PUT', DOC, { text: '내 글', base: b })).json.now).toEqual({ state: 'unreadable', why: 'not-text' })
    expect([...readFileSync(w.file)]).toEqual([0xff])
  })
  it('글이 같으면 쓰지도 직전 파일을 남기지도 않는다', () => {
    const w = place({ [`${DOC}.md`]: '가\r\n나' })
    const before = statSync(w.file)
    expect(saveDocument(w.mine, DOC, { text: '가\n나', base: ready(w.mine).print }).state).toBe('saved')
    expect([statSync(w.file).ino, statSync(w.file).mtimeMs, existsSync(w.backups)]).toEqual([before.ino, before.mtimeMs, false])
  })
  it('두 저장을 동시에: 하나만 된다', async () => {
    const w = place({ [`${DOC}.md`]: '처음' })
    const { ask } = apiOf(w.mine)
    const base = ready(w.mine).print
    const both = await Promise.all(['하나', '둘'].map((text) => ask('PUT', DOC, { text, base })))
    expect(both.map((r) => r.status).sort()).toEqual([200, 409])
  })
  it('쓰는 중에 끊기거나 그사이 바뀌면 앞 파일 그대로 · 직전 파일을 남기지 못하면 저장하지 않는다', () => {
    const w = place({ [`${DOC}.md`]: '앞' })
    const base = ready(w.mine).print
    const at = (step: string, go: () => void): Io => ({ at: (s) => s === step && go() })
    const boom = () => {
      throw new Error(MARK)
    }
    for (const step of ['backup', 'swap']) {
      const e = stopped(() => saveDocument(w.mine, DOC, { text: '뒤', base }, at(step, boom)))
      expect([step, e.status, e.message.includes(MARK), readFileSync(w.file, 'utf8'), readdirSync(w.docs)]).toEqual([step, 409, false, '앞', [`${DOC}.md`]])
    }
    const raced = saveDocument(w.mine, DOC, { text: '뒤', base }, at('swap', () => writeFileSync(w.file, '끼어듦')))
    expect([raced.state, raced.state === 'conflict' && raced.now.state === 'ready' && raced.now.text, readFileSync(w.file, 'utf8')]).toEqual(['conflict', '끼어듦', '끼어듦'])
    rmSync(join(w.dir, DOCS_BACKUPS), { recursive: true })
    writeFileSync(join(w.dir, DOCS_BACKUPS), 'x')
    expect(stopped(() => saveDocument(w.mine, DOC, { text: '뒤', base: ready(w.mine).print })).status).toBe(409)
    expect(readFileSync(w.file, 'utf8')).toBe('끼어듦')
  })
  it('직전 파일은 열 개. 곁의 남의 것은 이름 · 바이트 · 권한 그대로. 묵은 우리 임시 파일만 치운다', () => {
    const w = place({ [`${DOC}.md`]: '0', '남의 것.md': '남', 'other.md': '다른 문서' })
    mkdirSync(join(w.docs, '.obsidian'))
    writeFileSync(join(w.docs, '.obsidian/app.json'), '{}')
    chmodSync(w.docs, 0o755)
    chmodSync(w.file, 0o640)
    const [stale, young, notOurs] = ['.making-0123456789ab', '.making-ba9876543210', '.making-mine'].map((f) => join(w.docs, f))
    for (const f of [stale, young, notOurs]) writeFileSync(f, '글 전체')
    const old = new Date(Date.now() - 2 * 3_600_000)
    for (const f of [stale, notOurs]) utimesSync(f, old, old)
    mkdirSync(join(w.dir, DOCS_BACKUPS, DOC), { recursive: true, mode: 0o700 })
    writeFileSync(join(w.backups, '내 사본.md'), '사람이 둔 것')
    for (let i = 1; i <= 11; i++) expect(saveDocument(w.mine, DOC, { text: String(i), base: ready(w.mine).print }).state).toBe('saved')
    expect(readdirSync(w.docs).sort()).toEqual(['.making-ba9876543210', '.making-mine', '.obsidian', 'my-context.md', 'other.md', '남의 것.md'].sort())
    expect([readFileSync(join(w.docs, '남의 것.md'), 'utf8'), readFileSync(join(w.docs, '.obsidian/app.json'), 'utf8')]).toEqual(['남', '{}'])
    if (posix) expect([statSync(w.docs).mode & 0o777, statSync(w.file).mode & 0o777]).toEqual([0o755, 0o640])
    const kept = readdirSync(w.backups)
    expect([kept.filter((f) => /^\d{8}T/.test(f)).length, kept.includes('내 사본.md')]).toEqual([10, true])
  })
  it('공개판은 표지가 없는 폴더에 쓰지 않는다', () => {
    const w = place()
    expect(saveDocument({ ...w.mine, own: true }, DOC, { text: 'x', base: null }).state).toBe('conflict')
    expect(readdirSync(w.dir)).toEqual([])
  })
})

describe('본문의 한도와 꼴 (DC7)', () => {
  const put = (text: unknown, base: unknown = null) => parseDocPut({ text, base })
  it('두 칸뿐이고 둘 다 있어야 한다', () => {
    expect(put('글').ok).toBe(true)
    for (const bad of [{ text: 'x' }, { base: null }, { text: 'x', base: null, force: true }, { text: 1, base: null }, { text: 'x', base: 'a'.repeat(63) }, { text: 'x', base: 'A'.repeat(64) }, { text: 'x', base: undefined }, [], null, 'x']) expect([bad, parseDocPut(bad).ok]).toEqual([bad, false])
    for (const bad of ['\ud800', 'a\udc00', 'a\0', 'a\r\nb']) expect([bad, put(bad).ok]).toEqual([bad, false])
    expect(put('').ok).toBe(false)
    expect(put('', 'a'.repeat(64)).ok).toBe(true)
  })
  it('꼭 256KB까지 받고 1바이트 더는 413. 제어 글자로 가득해도 본문이 한도 안', async () => {
    for (const [ch, size] of [['가', 3], ['🔥', 4], ['\u0001', 1]] as const) {
      const full = ch.repeat(Math.floor(DOC_MAX / size)) + 'a'.repeat(DOC_MAX % size)
      const w = place()
      const { ask } = apiOf(w.mine)
      expect(Buffer.byteLength(JSON.stringify({ text: full, base: 'a'.repeat(64) }))).toBeLessThanOrEqual(DOC_BODY_MAX)
      expect([ch, (await ask('PUT', DOC, { text: `${full}a`, base: null })).status, existsSync(w.file)]).toEqual([ch, 413, false])
      expect([ch, (await ask('PUT', DOC, { text: full, base: null })).status, statSync(w.file).size]).toEqual([ch, 200, DOC_MAX])
    }
    const w = place()
    const { ask } = apiOf(w.mine)
    expect((await ask('PUT', DOC, 'x'.repeat(DOC_BODY_MAX + 1))).status).toBe(413)
    expect((await ask('PUT', DOC, '{"text":"\\ud800","base":null}')).status).toBe(400)
    expect((await ask('PUT', DOC, { text: 'x', base: null }, { ...SCREEN, 'content-type': 'text/plain' })).status).toBe(415)
    expect(readdirSync(w.dir)).toEqual([])
  })
})

describe('줄 끝과 BOM (DC8)', () => {
  const BOM = '\uFEFF'
  // 한 글자를 고친 뒤 다른 바이트가 그 글자뿐인가
  const one = (raw: string, from: string, to: string) => {
    const was = Buffer.from(raw)
    return bytesFor(textOf(was)!.replace(from, to), was)?.toString() === raw.replace(from, to)
  }
  it('CRLF · LF · CR · 섞임 · BOM · 끝 줄바꿈 없음마다 한 글자만 달라진다', () => {
    for (const end of ['\r\n', '\n', '\r']) for (const bom of ['', BOM]) for (const last of ['', end, end + end]) expect([end, bom, last, one(`${bom}가${end}나${end}${end}다라${last}`, '나', '너')]).toEqual([end, bom, last, true])
    for (const at of ['가', '나', '다', '라']) expect([at, one(`${BOM}가\r\n나\n다\r\n\r\n라\r마\n`, at, '너')]).toEqual([at, true])
    expect(textOf(Buffer.from(`${BOM}가\r\n나`))).toBe('가\n나')
  })
  it('줄을 더하거나 빼면: 앞뒤의 줄은 그대로, 새 줄은 그 파일에 더 많은 줄 끝으로', () => {
    const go = (raw: string, text: string) => bytesFor(text, Buffer.from(raw))?.toString()
    expect(go('가\r\n나\r\n다\n', '가\n새\n나\n다\n')).toBe('가\r\n새\r\n나\r\n다\n')
    expect(go('가\r\n나\r\n다\n', '가\n다\n')).toBe('가\r\n다\n')
    expect(go('가\r\n나', '가\n나\n다')).toBe('가\r\n나\r\n다')
    expect(go('가\r\n나\r\n', '')).toBe('')
    expect(go('가\n나\r\n다\n라\r\n마\r\n', '가1\n새\n나\n다\n라\n마1\n')).toBe('가1\r\n새\r\n나\r\n다\n라\r\n마1\r\n') // 떨어진 두 곳 — 사이의 줄은 그대로
    expect(go('가\r\n나\n다\r\n라\n', '나\n다\n라\n마\n')).toBe('나\n다\r\n라\n마\r\n')
    expect(bytesFor('가\n나', null)?.toString()).toBe('가\n나')
    expect(bytesFor(`${BOM}가`, null)).toBe(null) // 그대로 남길 수 없는 글은 쓰지 않는다
  })
  it('아무 글로 바꿔도 다시 풀면 그 글이다', () => {
    const bits = ['가', 'b', '', '\n', '\r\n', '\r', ' ', '\n\n']
    const pick = () => Array.from({ length: Math.floor(Math.random() * 12) }, () => bits[Math.floor(Math.random() * bits.length)]).join('')
    for (let i = 0; i < 4000; i++) {
      const [was, next] = [Buffer.from((i % 2 ? BOM : '') + pick()), pick().replace(/\r\n?/g, '\n')]
      const out = bytesFor(next, was)
      expect(out && textOf(out)).toBe(next)
    }
  })
})

describe('할 일 상자 (DC30 · DC31)', () => {
  const press = (text: string, ...lines: number[]) => lines.reduce((t, l) => pressCheck(t, l) ?? t, text)
  const differ = (a: Buffer, b: Buffer) => (a.length === b.length ? a.filter((x, i) => x !== b[i]).length : -1)
  const LINES = ['- [ ] 같은 글', '- [x] 같은 글', '  1. [X] 셋  ', '글', '', '* [ ]', '- [x](주소)', '- [ ] 같은 글']
  const ENDS = { LF: ['\n'], CRLF: ['\r\n'], CR: ['\r'], 섞임: ['\r\n', '\n', '\n', '\r\n', '\r', '\n', '\r\n', '\n'] }

  it('한 줄의 한 글자만 뒤집는다. 상자가 아니면 null', () => {
    const text = LINES.join('\n')
    expect([0, 1, 2, 5].map((l) => press(text, l).split('\n')[l])).toEqual(['- [x] 같은 글', '- [ ] 같은 글', '  1. [ ] 셋  ', '* [x]'])
    for (const l of [3, 4, 6, 8, 99]) expect([l, pressCheck(text, l)]).toEqual([l, null])
    expect(press(text, 7).split('\n').map((l, i) => l !== LINES[i])).toEqual([false, false, false, false, false, false, false, true])
  })
  it('화면이 상자로 보는 줄은 서버도 상자로 본다', () => {
    for (const line of [...LINES, '+ [x]\t가', '12) [ ] 가', '- [ ]가', '[ ] 가', '-  [ ] 가', '\t- [ ] 가', '- [ ]\u00a0가', '- [] 가']) expect([line, checkLines(line).has(0)]).toEqual([line, pressCheck(line, 0) !== null])
  })
  it('다른 바이트의 수 = 바뀐 상자의 수, 길이 그대로: 줄 끝 · BOM · 끝 줄바꿈마다 하나 · 여럿 · 같은 글의 둘 맞바꾸기', () => {
    for (const [name, ends] of Object.entries(ENDS))
      for (const bom of ['', '\uFEFF'])
        for (const last of [true, false])
          for (const lines of [[0], [1], [2], [7], [0, 1], [1, 7], [0, 1, 2, 5, 7]]) {
            const was = Buffer.from(bom + LINES.map((l, i) => l + (i < LINES.length - 1 || last ? ends[i % ends.length] : '')).join(''))
            const text = textOf(was)!
            const next = bytesFor(press(text, ...lines), was)!
            expect([name, bom, last, lines, differ(was, next)]).toEqual([name, bom, last, lines, lines.length])
            const back = bytesFor(press(text, ...lines, ...lines), next)!
            expect(differ(was, back)).toBe(lines.includes(2) ? 1 : 0) // [X]는 [x]로 돌아온다
          }
  })
  const kept = (raw: string, change: (text: string) => string) => {
    const w = place({ [`${DOC}.md`]: raw })
    const v = ready(w.mine)
    expect(saveDocument(w.mine, DOC, { text: change(v.text), base: v.print }).state).toBe('saved')
    return existsSync(w.backups) ? readdirSync(w.backups).length : 0
  }
  const todo = (n: number, end = '\n') => Array.from({ length: n }, (_, i) => `- [ ] ${i}`).join(end)
  const all = (n: number) => (t: string) => press(t, ...Array.from({ length: n }, (_, i) => i))
  it('상자 열 개까지만 바꾼 저장은 직전 파일을 남기지 않는다. 열하나는 남긴다', () => {
    expect([kept(todo(10), all(10)), kept(todo(11), all(11)), kept(`\uFEFF${todo(3, '\r\n')}`, all(3)), kept(todo(3, '\r'), all(3))]).toEqual([0, 1, 0, 0])
    const w = place({ [`${DOC}.md`]: todo(3) })
    const save = (text: string) => saveDocument(w.mine, DOC, { text, base: ready(w.mine).print })
    save(`${todo(3)}\n글`)
    const before = readdirSync(w.backups)
    for (let i = 0; i < 20; i++) save(press(ready(w.mine).text, i % 3))
    expect(readdirSync(w.backups)).toEqual(before)
  })
  it('다른 것이 하나라도 다르면 남긴다: 글 한 자 · 줄 끝 · 고리 · 목록 표시 · 줄 수', () => {
    const one = '- [ ] 가\n- [ ] 나'
    expect(kept(one, (t) => press(t, 0).replace('나', '너'))).toBe(1)
    expect(kept('- [ ](주소)', () => '- [x](주소)')).toBe(1)
    expect(kept(one, (t) => press(t, 0).replace('- [ ] 나', '* [ ] 나'))).toBe(1)
    expect(kept(one, (t) => `${press(t, 0)}\n`)).toBe(1)
    expect(kept('글 [ ] 가', () => '글 [x] 가')).toBe(1)
    expect(onlyFewChecks(Buffer.from('- [ ] 가\r- [ ] 나\n'), Buffer.from('- [x] 가\n- [ ] 나\n'))).toBe(false)
  })
  it('직전 파일의 자리를 쓸 수 없어도 상자는 바뀐다. 글의 저장은 전처럼 멈춘다', () => {
    const w = place({ [`${DOC}.md`]: todo(1) })
    writeFileSync(join(w.dir, DOCS_BACKUPS), 'x')
    expect(saveDocument(w.mine, DOC, { text: '- [x] 0', base: ready(w.mine).print }).state).toBe('saved')
    expect(stopped(() => saveDocument(w.mine, DOC, { text: '- [x] 1', base: ready(w.mine).print })).status).toBe(409)
  })
})

describe('글이 나가는 길은 하나 (DC3)', () => {
  it('두 폴더 · 그 안 · 윗폴더 · 그리로 가는 고리는 겹친다. 곁의 폴더는 아니다', () => {
    const home = join(TMP, `home-${n++}`)
    const mine = join(home, '.gliam')
    mkdirSync(join(mine, DOCS_FOLDER), { recursive: true })
    symlinkSync(join(mine, DOCS_FOLDER), join(home, 'link'))
    const touch = (p: string) => touchesDocuments(p, home, {})
    for (const p of [join(mine, DOCS_FOLDER), join(mine, DOCS_FOLDER, 'in'), join(mine, DOCS_BACKUPS), mine, home, join(home, 'link'), join(mine, DOCS_FOLDER.toUpperCase())]) expect([p, touch(p)]).toEqual([p, true])
    for (const p of [join(mine, 'mock-vault'), join(mine, 'sets/a'), join(mine, `${DOCS_FOLDER}-x`), join(home, 'notes')]) expect([p, touch(p)]).toEqual([p, false])
    expect(touchesDocuments(join(TMP, 'moved', DOCS_FOLDER), home, { MADELEINE_DATA_DIR: join(TMP, 'moved') })).toBe(true)
  })
  // 볼트 검색이 이 자리를 거절하는지는 vault-search.test.ts가 본다
  it('선언을 검사하는 코드는 문서를 읽지 않는다', () => {
    const at = (f: string) => readFileSync(new URL(`../../../${f}`, import.meta.url), 'utf8')
    for (const f of ['packages/db/src/home-file.ts', 'packages/db/src/home-bind.ts', 'packages/db/src/data.ts', 'packages/db/scripts/schema-check.ts', 'apps/core-api/src/pages.ts']) expect([f, /DOCS_FOLDER|my-documents|safe-files/.test(at(f))]).toEqual([f, false])
  })
})

describe('카드의 선언 (DC10)', () => {
  const { pages, homes } = loadPages()
  const merge = (card: object, persona = 'ceo') => layer(homes.find((h) => h.persona === persona)!, pages, parseHome(Buffer.from(JSON.stringify({ persona, cards: [card] })), persona))
  const card = (source: object = {}, over: object = {}) => ({ id: 'doc-a', title: '나의 맥락', source: { kind: 'document', doc: DOC, ...source }, ...over })
  const full = (c: object) => ({ weight: 'normal', empty: '-', ...c }) as unknown as HomeSection
  it('이름만 적으면 된다. 어느 페르소나에서나. 답에는 선언뿐이고 글 · 지문 · 있는지가 없다', () => {
    for (const p of ['ceo', 'writer', 'parent']) expect([p, merge(card(), p).problems, merge(card({ from: 'end' }), p).problems]).toEqual([p, [], []])
    const shown = merge(card()).home.sections.find((s) => s.id === 'doc-a')!
    expect([shapeOf(shown), Object.keys(shown.source).sort()]).toEqual(['document', ['doc', 'kind', 'ref']])
  })
  it('경로 · 다른 자료의 칸 · 다른 종류에 적은 doc은 그 카드만 까닭', () => {
    for (const bad of [{ doc: '../x' }, { doc: 'a/b' }, { doc: 'a.md' }, { doc: undefined }, { from: 'start' }, { table: 'portal.links' }, { order: ['a'] }, { filter: [] }, { row: { text: 'a' } }, { show: 'count' }, { to: 'link:1' }]) {
      const r = merge(card(bad))
      expect([bad, r.problems.length > 0, r.home.sections.length > 1]).toEqual([bad, true, true])
    }
    expect(merge(card({}, { activity: 'links' })).problems.join()).toContain('문서 카드에는 쓰지 않는다')
    expect(merge({ id: 'h', title: 'h', source: { kind: 'heading', doc: DOC } }).problems.join()).toContain('"document"일 때만')
  })
  it('화면 밖에서 문서가 바뀌거나 다른 종류가 문서로 바뀌면 기다린다', () => {
    const say = (a: object, b: object) => changesBetween(full(a), full(b)).map((c) => [c.say, c.wait])
    expect(say(card(), card({ doc: 'other' }))).toEqual([['보이는 문서가 바뀜', true]])
    expect(say(card(), card({ from: 'end' }))).toEqual([['문서를 끝에서부터 보임', true]])
    const table = { id: 'doc-a', title: '나의 맥락', source: { kind: 'table', table: 'portal.links', row: { text: 'label' } } }
    expect(say(table, card()).some(([, wait]) => wait)).toBe(true)
    expect(say(card(), { ...card(), title: '새 이름' }).map(([, w]) => w)).toEqual([false])
  })
})

