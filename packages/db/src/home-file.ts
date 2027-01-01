// 내 카드 파일을 읽어 저장소의 홈 선언 위에 겹치기 (docs/plan/plan-persona-home-next.md 새 3). 안내: schemas/README.md
// 자리: ~/.gliam/home/<페르소나>.json — 폴더는 환경 변수 MADELEINE_HOME_DIR(절대 경로)로 바꾼다. 요청마다 읽는다.
// 읽기만 한다: 폴더도 파일도 만들지 않는다 (쓰는 길은 apps/core-api/src/home/). 파일 이름은 저장소에 홈이 있는 페르소나에서만 온다 — 요청의 글이 경로가 되지 않는다.
// 까닭 글에는 경로 · 파일의 글을 통째로 싣지 않는다 (JSON.parse의 오류 글은 파일 조각이 실려 줄 번호만 꺼내 쓴다)
import { createHash } from 'node:crypto'
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { cleanDress, filesIn, swapFiles, undressed, withDress, type Dress, type FileImage } from '../../../schemas/card-look.ts'
import { CARD_ID_RE, checkLayout, GRID_COLS, gridOf, growBox, HOME_FILE_KEYS, HOME_LIMITS, MEMO_ID, minOf, regridBox, shapeOf, UNREAD_CARDS, type CardShape, type HomeBox, type HomeCard, type HomeCheck, type HomeView } from '../../../schemas/home-cards.ts'
import { CARD_TEXT_MAX, checkHomeSection, type HomePageSchema, type HomeSection, type PageSchema } from '../../../schemas/page-schema.ts'
import { hint, nearest, quote, tooMany, unknownKeys } from '../../../schemas/unknown-keys.ts'
import { userDir } from './user-dir.ts'
import { bindContext, bindProblems, drawnContext, screenOf, textProblem, type BindContext } from './home-bind.ts'
import { changedLines, judge, judgeDress, keptFor, parseConfirmed, printOf, stamp, withDressCheck, type Confirmed, type ConfirmedCard, type FilePrint } from './home-confirm.ts'

export const HOME_FILE_MAX = 64 * 1024
// 사본은 따로: 내 파일의 카드 모두에 지문 · 차례와 없어진 카드까지 든다 — 내 파일이 저장되면 사본도 늘 저장되게 넉넉히
export const CONFIRMED_MAX = 256 * 1024

// 잘못 적으면(상대 경로 · 빈 값) 던진다 — 몰래 기본 자리로 돌아가지 않게
export function homeDirOf(raw: string | undefined, home = homedir()): string {
  if (raw === undefined) return join(userDir(home), 'home')
  if (!raw || !isAbsolute(raw)) throw new Error('MADELEINE_HOME_DIR는 절대 경로여야 한다')
  return resolve(raw)
}

// 지문 = 파일 바이트의 SHA-256. 파일이 없으면 'none'
export const bytesPrint = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex')
export const NO_FILE = 'none'

// 보통 파일만, 한도까지만. 없으면 null. 상황 파일 읽기(situation-file.ts)도 같은 읽기를 쓴다
export function readBytes(file: string, max: number): { bytes: Uint8Array; print: string } | { why: string } | null {
  let fd: number
  try {
    if (lstatSync(file).isSymbolicLink()) return { why: '연결 파일(심볼릭 링크)은 읽지 않는다 — 보통 파일로 둔다' }
    fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code
    return code === 'ENOENT' ? null : { why: `파일을 열지 못했다 (${code ?? '까닭 모름'})` }
  }
  try {
    const st = fstatSync(fd)
    if (!st.isFile()) return { why: '보통 파일이 아니다' }
    if (st.size > max) return { why: `너무 크다 — ${max / 1024}KB까지` }
    const buf = Buffer.alloc(st.size)
    let got = 0
    while (got < st.size) {
      const n = readSync(fd, buf, got, st.size - got, got)
      if (n <= 0) break
      got += n
    }
    const bytes = buf.subarray(0, got)
    return { bytes, print: bytesPrint(bytes) }
  } catch {
    return { why: '파일을 읽지 못했다' }
  } finally {
    closeSync(fd)
  }
}

// 파일의 지문만 (쓰기 바로 앞에서 다시 견줄 때)
export function printAt(file: string, max = HOME_FILE_MAX): string {
  const f = readBytes(file, max)
  return f === null ? NO_FILE : 'why' in f ? 'bad' : f.print
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

// 안 적어도 되는 칸을 채운다. 적은 값은 틀렸어도 건드리지 않는다 (검사가 말하게)
function fill(raw: unknown, ctx: BindContext): unknown {
  if (!isObj(raw)) return raw
  const s: Record<string, unknown> = { weight: 'normal', ...raw }
  if (isObj(raw.source) && raw.source.kind === 'shortcut') {
    s.source = { ref: '내 카드 — 바로가기', ...raw.source }
    if (s.empty === undefined) s.empty = '갈 곳이 없다'
  }
  if (isObj(raw.source) && raw.source.kind === 'heading') {
    s.source = { ref: '내 카드 — 구분 제목', ...raw.source }
    if (s.empty === undefined) s.empty = '자료가 없는 글 한 줄'
  }
  if (isObj(raw.source) && raw.source.kind === 'calendar') {
    s.source = { ref: '내 카드 — 달력', ...raw.source }
    if (s.empty === undefined) s.empty = '이번 달과 오늘'
  }
  if (isObj(raw.source) && raw.source.kind === 'document') {
    s.source = { ref: '내 카드 — 문서', ...raw.source }
    if (s.empty === undefined) s.empty = '문서를 쓰면 여기에 보인다'
  }
  for (const k of ['title', 'empty']) if (typeof s[k] === 'string') s[k] = s[k].normalize('NFC') // 풀어 쓴 한글도 같은 글로
  if (!isObj(raw.source) || raw.source.kind !== 'table' || typeof raw.source.table !== 'string') return s
  const { table } = raw.source
  s.source = { ref: `내 카드 — ${table}`, ...raw.source }
  if (s.empty === undefined) s.empty = '맞는 줄이 생기면 여기에 온다'
  if (s.activity === undefined) {
    const to = screenOf(drawnContext(ctx, raw.source.of) ?? ctx, table)
    if (to !== undefined) s.activity = to
  }
  return s
}

// ── 파일 하나의 처지 (HC9): 읽기와 쓰기가 같은 판정을 쓴다. 쓸 수 있는 것은 none · ok 둘뿐 ──
// over = 카드 수만 넘친 파일: 기본 홈을 그리지만, 화면에서 지우기는 되어 빠져나올 수 있다
export type HomeFileOk = { state: 'ok'; raw: Record<string, unknown>; print: string; bytes?: Uint8Array }
export type HomeFile = { state: 'none' } | { state: 'bad'; why: string; over?: HomeFileOk } | HomeFileOk

const textOf = (bytes: Uint8Array) => new TextDecoder('utf-8', { fatal: true }).decode(bytes) // 앞의 BOM(\uFEFF)은 TextDecoder가 뺀다

// 바이트 → 처지. 저장하기 전에도 쓸 글을 이 함수에 넣어, 읽는 쪽이 받는 것만 쓴다 (G1)
export function parseHome(bytes: Uint8Array, persona: string): HomeFile {
  if (bytes.length > HOME_FILE_MAX) return { state: 'bad', why: `너무 크다 — ${HOME_FILE_MAX / 1024}KB까지` }
  let text: string
  try {
    text = textOf(bytes)
  } catch {
    return { state: 'bad', why: 'UTF-8 글이 아니다' }
  }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (e) {
    const line = /\(line (\d+) column \d+\)/.exec(String(e))?.[1]
    return { state: 'bad', why: `JSON이 아니다${line ? ` (${line}번째 줄 근처)` : ''}. 쉼표 · 따옴표 · 괄호를 본다` }
  }
  if (!isObj(raw)) return { state: 'bad', why: '{ }로 감싼 글이어야 한다' }
  if (raw.persona !== persona) return { state: 'bad', why: `persona: ${quote(raw.persona)} — 파일 이름과 같은 "${persona}"여야 한다` }
  const ok: HomeFileOk = { state: 'ok', raw, print: bytesPrint(bytes), bytes }
  const many = Array.isArray(raw.cards) ? tooMany(raw.cards.length, HOME_LIMITS.cards) : null
  return many ? { state: 'bad', why: `cards: ${many}`, over: ok } : ok
}

export function readHomeFile(dir: string | null, persona: string): HomeFile {
  const file = dir === null ? null : readBytes(join(dir, `${persona}.json`), HOME_FILE_MAX)
  if (file === null) return { state: 'none' }
  return 'why' in file ? { state: 'bad', why: file.why } : parseHome(file.bytes, persona)
}

// ── 확인 사본의 처지 (HC15 · HC17). 믿지 않는 글이라 같은 읽기(크기 · 링크 · JSON)를 지난다. replace = 화면에서 저장할 때 새로 써도 되나 ──
export const CONFIRMED_DIR = '.confirmed'
export const BACKUPS_DIR = '.backups' // 저장 직전의 파일 (apps/core-api/src/home/store.ts) — 읽지 않는다
export type ConfirmedFile = { state: 'none' } | { state: 'bad'; replace: boolean } | { state: 'ok'; copy: Confirmed; bytes?: Uint8Array }

export function readConfirmed(dir: string | null, persona: string): ConfirmedFile {
  const file = dir === null ? null : readBytes(join(dir, CONFIRMED_DIR, `${persona}.json`), CONFIRMED_MAX)
  if (file === null) return { state: 'none' }
  if ('why' in file) return { state: 'bad', replace: false } // 링크 · 너무 큼 · 권한 — 건드리지 않는다
  let raw: unknown
  try {
    raw = JSON.parse(textOf(file.bytes))
  } catch {
    return { state: 'bad', replace: true }
  }
  const copy = parseConfirmed(raw, persona)
  if (copy) return { state: 'ok', copy, bytes: file.bytes }
  return { state: 'bad', replace: !(isObj(raw) && typeof raw.v === 'number' && raw.v > 1) } // 새 판이 쓴 사본은 덮지 않는다
}

// problems = schema:check가 출력하는 까닭 모두 (카드 것은 카드 이름을 앞에). waiting = 사람의 확인을 기다리는 것 (틀린 것이 아님, HC24)
// cardProblems = 카드 id → 카드를 못 그리는 까닭 (저장하기 전의 검사가 쓴다. 꾸밈의 까닭은 problems에만). checks = 카드 id → 확인 사본과 견준 결과 (감춘 카드까지). absent = 배치 · 감춤에 남은, 이 판에 없는 카드의 id (틀린 것이 아님). gridNotes = 격자에 대해 schema:check가 할 말 (틀린 것이 아님). goPrints = 카드 id → 확인할 때의 갈 곳의 지문. seen = 파일이 있고 읽혔을 때 무엇이 들었나
export type MyHome = { home: HomeView; problems: string[]; waiting: string[]; cardProblems: Map<string, string[]>; checks: Map<string, HomeCheck>; goPrints: Map<string, string>; absent: string[]; gridNotes: string[]; seen?: { cards: number; hidden: number; layout: boolean } }

// draws = 상황의 홈이면 그 상황이 끌어오는 페르소나 (상황 정의의 draws). 안 주면 아무도 끌어오지 않는 것으로 본다. null = 모른다
export const withMyCards = (base: HomePageSchema, pages: PageSchema[], dir: string | null, draws?: readonly string[] | null): MyHome => layer(base, pages, readHomeFile(dir, base.persona), readConfirmed(dir, base.persona), draws)

// 그림 파일까지 본다: 두 파일에 적힌 이름의 지문을 먼저 읽고 겹친다 (lookAt = apps/core-api/src/home/card-images.ts)
export async function withMyPictures(base: HomePageSchema, pages: PageSchema[], dir: string | null, lookAt: LookAt, draws?: readonly string[] | null): Promise<MyHome> {
  const [file, confirmed] = [readHomeFile(dir, base.persona), readConfirmed(dir, base.persona)]
  return layer(base, pages, file, confirmed, draws, await lookAt(pictureFiles(file, confirmed)))
}
export type LookAt = (names: readonly string[]) => Promise<FilePrint>
export function pictureFiles(file: HomeFile, confirmed: ConfirmedFile): string[] {
  const cards = [...(file.state === 'ok' && Array.isArray(file.raw.cards) ? file.raw.cards.slice(0, HOME_LIMITS.cards) : []), ...(confirmed.state === 'ok' ? Object.values(confirmed.copy.cards).map((e) => e.card) : [])]
  // 그림 파일을 적은 카드만 다듬는다 (SVG의 검사를 두 번 하지 않게)
  const named = (l: unknown): boolean => isObj(l) && ((isObj(l.image) && l.image.file !== undefined) || named(l.dark))
  return [...new Set(cards.filter((c) => isObj(c) && named(c.look)).flatMap((c) => filesIn(cleanDress(c).dress).map((i) => i.file)))]
}

// 겹치기 (파일을 읽지 않는다). confirmed를 안 주면 사본과 견주지 않는다 — 저장하기 전에 결과 전체를 검사할 때
// files를 안 주면 그림 파일은 보지 않은 것이다: 이름만 견주고 그림은 싣지 않는다 (schema:check · 저장하기 전의 검사)
export function layer(base: HomePageSchema, pages: PageSchema[], file: HomeFile, confirmed?: ConfirmedFile, draws?: readonly string[] | null, files?: FilePrint): MyHome {
  const copy = confirmed?.state === 'ok' ? confirmed.copy : undefined
  const plain: MyHome = { home: base, problems: [], waiting: [], cardProblems: new Map(), checks: new Map(), goPrints: new Map(), absent: [], gridNotes: [] }
  if (file.state === 'bad') {
    const problems = [`${UNREAD_CARDS} — ${file.why}`]
    // 못 읽는 동안에도 사용자가 감춘 기본 카드는 감춰 둔다 (G6)
    const keep = new Set(copy?.hidden ?? [])
    const hiddenCards = base.sections.filter((x) => keep.has(x.id)).map(({ id, title }) => ({ id, title }))
    return { ...plain, home: { ...base, sections: base.sections.filter((x) => !keep.has(x.id)), problems, unread: true, ...(hiddenCards.length ? { hiddenCards } : {}) }, problems }
  }
  if (file.state === 'none' && !copy) return plain
  const raw: Record<string, unknown> = file.state === 'ok' ? file.raw : { persona: base.persona }

  const whole = unknownKeys('', raw, HOME_FILE_KEYS) // 카드 하나에 매이지 않은 까닭
  for (const k of ['$schema', 'note']) if (raw[k] !== undefined && typeof raw[k] !== 'string') whole.push(`${k}: 글자여야 한다`)
  const note = typeof raw.note === 'string' ? textProblem(raw.note, CARD_TEXT_MAX.note, true) : null
  if (note) whole.push(`note: ${note}`)
  const list = (k: 'cards' | 'hidden'): unknown[] => {
    if (raw[k] === undefined) return []
    if (Array.isArray(raw[k])) return raw[k]
    whole.push(`${k}: [ ] 목록이어야 한다`)
    return []
  }

  const grid = gridOf(raw.grid)
  whole.push(...grid.problems)

  const given = list('cards')

  const ctx = bindContext(base.persona, pages, draws, base.id)
  const shapes = new Map<string, CardShape | undefined>(base.sections.map((s) => [s.id, shapeOf(s)])) // 틀린 카드는 꼴을 모른다
  const ids = new Set<string>()
  const checked = given.map((one, i) => {
    const filled = fill(one, ctx)
    const { dress, problems: lookProblems } = cleanDress(filled) // 꾸밈은 따로 본다: 틀린 값만 빠지고 카드는 그린다 (CS2)
    const s = isObj(filled) ? undressed(filled) : filled
    const problems = checkHomeSection(s)
    const o = isObj(s) ? s : {}
    const id = typeof o.id === 'string' && CARD_ID_RE.test(o.id) ? o.id : undefined
    if (typeof o.id === 'string' && o.id && !id) problems.push(`id: ${quote(o.id)} — 영문 소문자로 시작하고 소문자 · 숫자 · - 만, 60자까지`)
    if (id === MEMO_ID) problems.push(`id: "${MEMO_ID}"는 메모 자리의 이름이라 카드에 쓰지 않는다`)
    const twice = id !== undefined && ids.has(id)
    if (twice) problems.push(`id: "${id}"가 이 파일에 두 번 있다`)
    if (!problems.length) problems.push(...bindProblems(s as HomeSection, ctx))
    const key = id !== undefined && !twice ? id : `card_${i + 1}` // _는 카드 id에 쓸 수 없어 겹치지 않는다
    if (key === id) {
      ids.add(id)
      shapes.set(id, problems.length ? undefined : shapeOf(s as HomeSection))
    }
    return { s, o, dress, lookProblems, key, problems, name: id ? `"${id}"` : `${i + 1}번째` }
  })

  // ── 확인 사본과 견주기 (HC20 ~ HC22) ── 기다리는 카드는 앞 모습(사본의 카드, 없으면 같은 id의 기본 카드)을 그릴 카드로 준다
  const baseOf = new Map(base.sections.map((s) => [s.id, s]))
  const situation = ctx.situation ? base.persona : undefined
  const judged = new Map<string, HomeCard>() // 카드 id → 그릴 카드 (검사를 지난 내 카드만)
  // 답에 싣는 꾸밈: 이름 대신 지문으로. 지금 파일이 그 지문이 아니면 그림을 뺀다 (CS12 · CS18)
  const worn = (d: Dress, e?: ConfirmedCard): Dress =>
    swapFiles(d, (i) => {
      const [kept, print] = [keptFor(e?.files, i), files?.(i.file)]
      return !print || (e && kept?.print !== print) ? null : { print, ...(i.fit && { fit: i.fit }), ...(kept?.dots && { dots: kept.dots }) }
    })
  const nowPrint = (i: FileImage, e?: ConfirmedCard) => (files ? files(i.file) : e?.files?.find((f) => f.file === i.file)?.print) ?? (files ? '' : 'unread')
  if (confirmed)
    for (const c of checked) {
      if (c.problems.length) continue
      const now = c.s as HomeSection
      const entry = copy && Object.hasOwn(copy.cards, c.key) ? copy.cards[c.key] : undefined
      const baseCard = baseOf.get(c.key)
      const before = cleanDress(entry ? entry.card : baseCard).dress // 확인된 꾸밈. 없으면 꾸미지 않은 모습
      const old = entry ? undressed(fill(entry.card, ctx) as HomeSection) : baseCard && undressed(baseCard)
      const dressed = judgeDress(stamp(before, (i) => keptFor(entry?.files, i)?.print ?? 'none'), stamp(c.dress, (i) => nowPrint(i, entry)))
      const drawn = dressed?.wait ? worn(before, entry ?? NO_ENTRY) : worn(c.dress, entry)
      const more = dressed?.wait ? { pendingDress: worn(c.dress) } : {}
      const lost = !!files && !!dressed?.wait && filesIn(before).some((i) => files(i.file) !== keptFor(entry?.files, i)?.print)
      const masked = (d: Dress) => swapFiles(d, (i) => ({ ...i, file: '…' }))
      const withLook = (check: HomeCheck | null) => {
        const all = withDressCheck(check, dressed, dressed ? changedLines(masked(before), masked(c.dress), true) : [], !old)
        return all && lost ? { ...all, lookLost: true as const } : all
      }
      const oldWhy = entry ? cardProblemsOf(old, c.key, ctx) : []
      if (oldWhy.length) {
        // 견줄 앞 모습이 이제 검사를 못 지난다 → 자리와 까닭만. 새 카드를 대신 그리지 않는다
        judged.set(c.key, { ...stub(c.key, now.title, now.weight, ['확인해 둔 앞 모습을 이제 그릴 수 없다 — 지금 파일의 카드를 확인하면 그려진다']), check: withLook({ state: 'waiting', changes: ['앞 모습과 견줄 수 없음'], lines: [] })!, pending: now, ...more })
        continue
      }
      const data = judge(old, now, !!entry, !!entry && entry.base !== (baseCard ? printOf(baseCard) : null), situation)
      const check = withLook(data)
      // 이 상황 밖의 자료를 읽는 새 카드는 그릴 앞 모습이 없다 → 자리와 까닭만, 자료를 읽지 않는다 (docs/security/security-situations.md SI18 · security-home-live.md HL7)
      if (data?.fresh) {
        judged.set(c.key, { ...stub(c.key, now.title, now.weight), empty: `${data.changes[0]}다. 확인하면 자료를 읽는다`, check: check!, pending: now, ...more })
        continue
      }
      // 꾸밈만 기다리면 자료는 지금 카드의 것이다 — 새 선언(pending)을 싣지 않는다
      const card: HomeCard = data?.state === 'waiting' && old ? { ...old, ...(entry ? { mine: true as const } : {}), check: check!, pending: now } : { ...now, mine: true, ...(check ? { check } : {}) }
      judged.set(c.key, { ...withDress(card, drawn), ...more })
    }

  // 기본 카드를 좁혀 확인해 둔 것이 화면 밖에서 빠짐 → 기본 카드로 돌아가면 넓어지는지 같은 판정으로 (G2). 넓어지면 확인한 카드를 그리고 기다린다
  const restored = new Map<string, HomeCard>()
  for (const [id, e] of Object.entries(copy?.cards ?? {})) {
    const baseCard = baseOf.get(id)
    if (!baseCard || ids.has(id)) continue
    const old = undressed(fill(e.card, ctx) as HomeSection)
    const broken = cardProblemsOf(old, id, ctx).length > 0
    const check: HomeCheck | null = broken ? { state: 'waiting', changes: ['앞 모습과 견줄 수 없음'], lines: [] } : judge(old, undressed(baseCard), true, false, situation)
    if (check?.state !== 'waiting') continue
    const said = { ...check, changes: ['내 카드가 화면 밖에서 없어져 기본 카드로 돌아감', ...check.changes] }
    const card = broken ? stub(id, baseCard.title, baseCard.weight, ['확인해 둔 앞 모습을 이제 그릴 수 없다']) : withDress({ ...old, mine: true as const }, worn(cleanDress(e.card).dress, e))
    restored.set(id, { ...card, check: said, pending: baseCard })
    judged.set(id, restored.get(id)!)
  }

  // 기본 카드는 판마다 빠지고 더해진다 → 이 판에 없는 카드의 줄은 까닭 없이 넘기고 파일에 둔다 (돌아오면 그 자리에 다시 선다).
  // 손으로 적은 오타만 말한다: 있는 카드와 이름이 비슷하고, 그 카드의 줄은 따로 없을 때
  const absent = new Set<string>()
  const isAbsent = (id: unknown, there: ReadonlyMap<string, unknown>, all: readonly unknown[]): boolean => {
    if (typeof id !== 'string' || !CARD_ID_RE.test(id) || id === MEMO_ID || there.has(id)) return false
    const meant = nearest(id, [...there.keys()])
    if (meant !== undefined && !all.includes(meant)) return false
    absent.add(id)
    return true
  }
  const hidden = new Set<string>()
  const hiddenLines = list('hidden')
  const manyHidden = tooMany(hiddenLines.length, HOME_LIMITS.hidden)
  const hide = hiddenLines.slice(0, HOME_LIMITS.hidden).flatMap((id, i, all) => (isAbsent(id, shapes, all) ? [] : [{ id, i }]))
  if (manyHidden) whole.push(`hidden: ${manyHidden}`)
  const unhidden = new Set((copy?.hidden ?? []).filter((id) => shapes.has(id) && !hide.some((h) => h.id === id))) // 한도를 넘어 듣지 않는 것도 풀린 것이다 (G5). 사용자가 감춘 것이 화면 밖에서 풀림 → 감춘 채로 기다린다
  hide.forEach(({ id, i }) => {
    if (typeof id === 'string' && shapes.has(id)) hidden.add(id)
    else whole.push(`hidden[${i}]: ${quote(id)}은 없는 카드 — ${hint(id, [...shapes.keys()])}`)
  })
  const places = new Map(shapes).set(MEMO_ID, 'memo') // 자리는 메모도 가진다
  const lines = isObj(raw.layout) ? Object.entries(raw.layout) : []
  const manyLines = tooMany(lines.length, HOME_LIMITS.layout)
  if (manyLines) whole.push(`layout: ${manyLines}`)
  const first = lines.slice(0, HOME_LIMITS.layout)
  const firstIds = first.map(([id]) => id)
  const placed = isObj(raw.layout) ? Object.fromEntries(first.filter(([id]) => !isAbsent(id, places, firstIds))) : raw.layout
  if (placed !== undefined && grid.cols !== null) whole.push(...checkLayout(placed, places, grid.cols))

  for (const id of unhidden) hidden.add(id)

  // 먼저 볼 것(lead)은 하나까지. 감춘 카드 · 틀린 카드는 세지 않는다
  let lead = [...restored.values()].find((c) => c.weight === 'lead' && !c.problems && !hidden.has(c.id))?.id
  for (const c of checked) {
    if (c.problems.length || (judged.get(c.key) ?? c.o).weight !== 'lead' || hidden.has(c.key)) continue
    if (lead) c.problems.push(`weight: 먼저 볼 것(lead)은 하나까지 — "${lead}"가 이미 lead다`)
    else lead = c.key
  }

  // 화면에 싣는 까닭은 파일 전체에서 정해진 수까지 — 나머지는 수만
  let room: number = HOME_LIMITS.problems
  const cut = (all: string[]) => {
    const shown = all.slice(0, room)
    room -= shown.length
    return shown.length < all.length ? [...shown, `외 ${all.length - shown.length}개 — pnpm schema:check로 모두 본다`] : shown
  }
  const shownWhole = cut(whole)
  const cards = new Map<string, HomeCard>()
  checked.forEach(({ s, o, dress, key, problems }, i) => {
    if (!problems.length) return cards.set(key, judged.get(key) ?? { ...withDress(s as HomeSection, worn(dress)), mine: true })
    const title = typeof o.title === 'string' && o.title.trim() && !textProblem(o.title, CARD_TEXT_MAX.title) ? o.title : `카드 ${i + 1}`
    cards.set(key, stub(key, title, o.weight, cut(problems)))
  })
  // 꾸밈의 까닭은 카드의 까닭을 모두 실은 뒤에
  for (const { key, problems, lookProblems } of checked) if (!problems.length && lookProblems.length) cards.set(key, { ...cards.get(key)!, lookProblems: cut(lookProblems) })

  // 같은 id면 그 자리에 내 것이 통째로. 새로 만든 카드는 기본 카드보다 앞에 — 새 판에 더해진 기본 카드가 그 아래에 선다
  const sections = [
    ...[...cards.values()].filter((c) => !baseOf.has(c.id)),
    ...base.sections.map((s): HomeCard => cards.get(s.id) ?? restored.get(s.id) ?? (lead && s.weight === 'lead' ? { ...s, weight: 'normal' } : s)),
  ].filter((s) => !hidden.has(s.id))

  // 감춘 사이 바뀌어 기다리는 카드: 다시 보이면 이것까지 받아들인다 → 창이 꾸밈을 그려 보일 수 있게 함께 준다
  const held = (c: HomeCard | undefined) => (c?.check?.state === 'waiting' ? { check: c.check, ...(c.pendingDress && { ...(c.look && { look: c.look }), pendingDress: c.pendingDress }) } : {})
  const titleOf = (id: string) => cards.get(id)?.title ?? restored.get(id)?.title ?? baseOf.get(id)?.title ?? id
  // 배치는 파일의 꼴로 맞는지 보고, 그리는 카드의 최소로 키워 준다 — 기다리는 동안 그리는 앞 모습이 더 클 수 있다
  // 내 카드의 자리가 하나라도 있으면 내 배치다: 저장소의 처음 자리는 그 사이에 끼우지 않고 카드에 달아 보낸다 (start). 없으면 처음 자리 위에 내 것(메모의 크기)만
  // 여기서부터는 모두 그릴 격자의 수다: 파일의 자리도 저장소의 자리(늘 12칸)도 옮긴 뒤에 겹친다
  const regrid = (boxes: Record<string, HomeBox>, from: number) => Object.fromEntries(Object.entries(boxes).map(([id, box]) => [id, regridBox(box, from, grid.drawn)]))
  const myBoxes = grid.cols === null ? {} : regrid(boxesOf(placed, places, grid.cols), grid.cols)
  const baseBoxes = base.layout && regrid(base.layout, GRID_COLS)
  const own = sections.some((s) => Object.hasOwn(myBoxes, s.id))
  const layout: Record<string, HomeBox> = own ? { ...(baseBoxes?.[MEMO_ID] && { [MEMO_ID]: baseBoxes[MEMO_ID] }), ...myBoxes } : { ...baseBoxes, ...myBoxes }
  const starts = (s: HomeCard): HomeCard => (own && baseBoxes && !Object.hasOwn(layout, s.id) && Object.hasOwn(baseBoxes, s.id) ? { ...s, start: baseBoxes[s.id] } : s)
  for (const c of judged.values()) if (Object.hasOwn(layout, c.id) && !c.problems) layout[c.id] = growBox(layout[c.id], minOf(shapeOf(c)), grid.drawn)
  const gone = Object.entries(copy?.cards ?? {}).flatMap(([id, e]) => {
    if (ids.has(id) || restored.has(id) || !CARD_ID_RE.test(id)) return []
    const card = fill(e.card, ctx)
    return [{ id, title: cardProblemsOf(card, id, ctx).length ? id : (card as HomeSection).title }]
  })
  const notes = [
    ...grid.notes,
    ...(confirmed && confirmed.state !== 'ok' && given.length ? [confirmed.state === 'none' ? '내 카드를 아직 확인하지 않았다. “확인할 카드”에서 하나를 눌러 보고 “봤다”를 고르면 이 글이 없어진다' : '앞서 확인한 기록을 읽지 못했다. 내 카드를 모두 “확인 안 함”으로 표시한다'] : []),
    ...[...unhidden].map((id) => `감춘 카드 "${titleOf(id)}"이 화면 밖에서 풀렸다. 확인할 때까지 감춰 둔다`),
    ...gone.slice(0, HOME_LIMITS.problems).map((g) => `"${g.title}" 카드가 화면 밖에서 없어졌다`),
  ]
  const waiting = checked.flatMap((c) => {
    const check = judged.get(c.key)?.check
    return check?.state === 'waiting' ? [`카드 ${c.name} — ${check.changes.join(' · ')}`] : []
  })
  waiting.push(...[...restored.values()].map((c) => `카드 "${c.id}" — ${c.check!.changes.join(' · ')}`))
  return {
    home: {
      ...base,
      sections: sections.map(starts),
      ...(whole.length ? { problems: shownWhole } : {}),
      ...(confirmed ? { seen: file.state === 'ok' ? file.print : NO_FILE } : {}),
      ...(grid.drawn !== GRID_COLS ? { cols: grid.drawn } : {}),
      ...(Object.keys(layout).length ? { layout } : {}),
      ...(hidden.size ? { hiddenCards: [...hidden].map((id) => ({ id, title: titleOf(id), ...(unhidden.has(id) ? { waiting: true as const } : {}), ...(cards.get(id)?.problems ? { broken: true as const } : {}), ...held(judged.get(id)) })) } : {}),
      ...(gone.length ? { gone } : {}),
      ...(notes.length ? { notes } : {}),
    },
    problems: [...whole, ...checked.flatMap((c) => [...c.problems, ...c.lookProblems].map((m) => `카드 ${c.name} › ${m}`))],
    waiting: [...waiting, ...[...unhidden].map((id) => `카드 "${id}" — 감춘 것이 풀림`)],
    cardProblems: new Map(checked.map((c) => [c.key, c.problems])),
    checks: new Map([...judged].flatMap(([id, c]) => (c.check ? [[id, c.check] as const] : []))),
    goPrints: new Map(Object.entries(copy?.cards ?? {}).flatMap(([id, e]) => (e.go ? [[id, e.go] as const] : []))),
    absent: [...absent],
    gridNotes: [...grid.notes, ...(grid.later.length ? [`${grid.later.join(' · ')}: 이 판은 아직 쓰지 않는다 — 파일에는 그대로 둔다`] : [])],
    seen: { cards: cards.size, hidden: hiddenLines.length, layout: raw.layout !== undefined },
  }
}

const NO_ENTRY: ConfirmedCard = { card: null, base: null }
// 못 그리는 카드: 자리만 지킨다. 틀린 선언을 화면에 넘기지 않는다 (화면이 자료를 읽지 않게 kind는 file)
const stub = (id: string, title: string, weight: unknown, problems?: string[]): HomeCard => ({ id, title, weight: weight === 'aside' ? 'aside' : 'normal', source: { kind: 'file', ref: '내 카드 파일' }, empty: '', mine: true, ...(problems && { problems }) })

// 채운 카드 하나의 까닭 (모양 → 잇는 것)
function cardProblemsOf(s: unknown, id: string, ctx: BindContext): string[] {
  const shape = checkHomeSection(s)
  if (shape.length) return shape
  return (s as HomeSection).id === id ? bindProblems(s as HomeSection, ctx) : ['id가 다르다']
}

// 맞는 자리만 (틀린 것은 위에서 까닭으로 말했다)
function boxesOf(layout: unknown, shapes: ReadonlyMap<string, CardShape | undefined>, cols: number): Record<string, HomeBox> {
  if (!isObj(layout)) return {}
  const entries = Object.entries(layout).slice(0, HOME_LIMITS.layout)
  return Object.fromEntries(entries.filter(([id, box]) => shapes.has(id) && !checkLayout({ [id]: box }, shapes, cols).length)) as Record<string, HomeBox>
}
