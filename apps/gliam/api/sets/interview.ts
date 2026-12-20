// 핫시팅 기록 쓰기 (이슈 #85 걸음 2, docs/plan/plan-character-set.md 6절 · 8절): 작가가 쓴 대답을 세트 볼트의 인터뷰 노트 하나로 새로 만든다. 모델 없음.
// 쓰는 자리: <세트 볼트>/인터뷰/<인물 노트 이름>/<날짜>-장면<순서>.md — 이름이 겹치면 -2 · -3 … (기존 노트는 덮어쓰지 않는다)
// 지킴:
//   - 세트 볼트 안만: 볼트의 실제 경로를 다시 풀고, 만드는 폴더마다 링크가 아닌 진짜 폴더인지 · 실제 경로가 볼트 안인지 본다
//   - 원고 자리 안 · 원고 자리를 품은 폴더면 403 — 걸음 1과 같은 판정 함수(guardOf)를 볼트와 쓸 폴더 둘 다에
//   - 이름 조각은 서버가 만든다 (요청에서 경로를 받지 않음): 점으로 시작 · / \ : 등 · .. 은 지운다
//   - 크기 상한 (요청 본문 · 질문 · 대답 · 노트 하나)
//   - 원자적으로: 점 이름 임시 파일에 다 쓴 뒤 link(겹치면 실패 = 덮어쓰기 0)로 제 이름을 붙이고 임시 이름을 지운다
// 원고 경로는 요청에서 받지 않는다 — 막을 원고 자리는 설정 상수(sets.ts의 MANUSCRIPT_ROOTS)뿐이고 그 폴더를 열지 않는다
import { randomBytes } from 'node:crypto'
import { closeSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, realpathSync, unlinkSync, writeSync } from 'node:fs'
import { join, sep } from 'node:path'
import { guardOf, readSetFolder, REFUSED_REASON } from './folder.ts'
import { buildSet, mentionTargets, unlinkText } from './read.ts'
import type { Interview, InterviewEntry, InterviewMention, InterviewRequest } from './types.ts'

export const INTERVIEW_DIR = '인터뷰'
export const MAX_REQUEST_BYTES = 128 * 1024 // 요청 본문
export const MAX_ENTRIES = 50
export const MAX_QUESTION = 500 // 글자
export const MAX_ANSWER = 8_000 // 글자
export const MAX_NOTE_BYTES = 96 * 1024 // 만들 노트 하나 (읽기 상한 256KB 안)
export const MAX_SAME_NAME = 99

export class WriteError extends Error {
  status: 400 | 403 | 404 | 409 | 413
  constructor(status: 400 | 403 | 404 | 409 | 413, message: string) {
    super(message)
    this.status = status
  }
}

// ── 순수 부분 ──

// 글: NFC · 줄바꿈은 \n · 탭과 줄바꿈 말고 제어 문자는 지움 · 앞뒤 빈칸 지움
export const cleanText = (s: string) =>
  s
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/\p{Zl}|\p{Zp}/gu, '\n') // 줄 · 문단 가름 문자는 줄바꿈으로
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()

// 파일 · 폴더 이름 조각: 경로 문자 · 제어 문자 · 앞 점 · 끝 점 · 빈칸 정리, 60자까지. 비면 ''
export function safeSegment(raw: string): string {
  const s = cleanText(raw)
    .replace(/[\n\t]/g, ' ')
    .replace(/[/\\:*?"<>|#^[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+/, '')
    .replace(/[.\s]+$/, '')
    .slice(0, 60)
    .replace(/[.\s]+$/, '')
  return s === '.' || s === '..' ? '' : s
}

// 요청 본문 → 고른 꼴. 틀리면 WriteError(400). 대답이 빈 줄은 버리고, 남은 것이 없으면 400
export function parseInterviewRequest(raw: unknown): InterviewRequest {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new WriteError(400, '본문은 { character, scene, entries } JSON')
  const r = raw as Record<string, unknown>
  const character = typeof r.character === 'string' ? r.character.normalize('NFC').trim() : ''
  if (!character || character.length > 120) throw new WriteError(400, 'character(인물 id)가 없다')
  const scene = r.scene
  if (typeof scene !== 'number' || !Number.isInteger(scene) || scene < 1 || scene > 999_999) throw new WriteError(400, 'scene(장면 순서)은 1 이상의 정수')
  if (!Array.isArray(r.entries)) throw new WriteError(400, 'entries는 [{ question, answer }] 목록')
  if (r.entries.length > MAX_ENTRIES) throw new WriteError(413, `질문은 한 번에 ${MAX_ENTRIES}개까지`)
  const entries: InterviewEntry[] = []
  for (const e of r.entries) {
    const q = typeof e?.question === 'string' ? cleanText(e.question) : ''
    const a = typeof e?.answer === 'string' ? cleanText(e.answer) : ''
    if (!a) continue
    if (!q) throw new WriteError(400, '대답이 있는 줄에 질문이 비었다')
    if (q.length > MAX_QUESTION) throw new WriteError(413, `질문은 ${MAX_QUESTION}자까지`)
    if (a.length > MAX_ANSWER) throw new WriteError(413, `대답은 ${MAX_ANSWER}자까지`)
    entries.push({ question: q, answer: a })
  }
  if (!entries.length) throw new WriteError(400, '쓴 대답이 없다')
  return { character, scene, entries }
}

// YAML 앞머리 값: 늘 큰따옴표 (JSON 문자열은 YAML 큰따옴표 글로도 읽힌다 — 줄바꿈은 \n으로 한 줄에)
const q = (s: string) => JSON.stringify(s)

// 대답들 → 앞머리 mentions 칸 줄들: 대답 안의 [[…]]가 가리키는 노트마다 "[[노트]]" 하나, 겹침 없이 처음 나온 차례. 없으면 칸을 쓰지 않는다 (빈 배열)
export function mentionLines(answers: string[]): string[] {
  const targets = mentionTargets(answers)
  return targets.length ? ['mentions:', ...targets.map((t) => `  - ${q(`[[${t}]]`)}`)] : []
}

// 노트 글. 앞머리 = 원본(인물 · 장면 · 날짜 · 가리킴 · 질문 · 대답), 본문 = 사람이 읽는 Q/A
// answers 칸에는 링크 표시를 벗긴 글 (속성 창에서 [[ ]]가 글자로 보이지 않게), 본문 > 대답 줄에는 쓴 그대로 ([[ ]] 유지 — Obsidian 링크 · 그래프 선). 질문은 손대지 않는다
export function interviewNote(o: { characterNote: string; characterName: string; scene: number; sceneTitle: string; date: string; entries: InterviewEntry[] }): string {
  const lines = [
    '---',
    'type: interview',
    `character: ${q(`[[${o.characterNote}]]`)}`,
    `scene: ${o.scene}`,
    `date: ${o.date}`,
    ...mentionLines(o.entries.map((e) => e.answer)),
    'questions:',
    ...o.entries.map((e) => `  - ${q(e.question)}`),
    'answers:',
    ...o.entries.map((e) => `  - ${q(unlinkText(e.answer))}`),
    '---',
    '',
    `# ${o.characterName} 인터뷰 — 장면 ${o.scene}${o.sceneTitle ? ` “${o.sceneTitle}”` : ''} 시점`,
    '',
    `[[${o.characterNote}]]에게 묻고, 작가가 인물이 되어 대답을 썼다 (핫시팅 기록 · ${o.date}). 원고가 아니다. 칸의 원본은 위 Frontmatter.`,
    '',
  ]
  for (const e of o.entries) {
    lines.push(`## Q. ${e.question.replace(/\n+/g, ' ')}`, '', ...e.answer.split('\n').map((l) => (l ? `> ${l}` : '>')), '')
  }
  return lines.join('\n')
}

// 이 PC의 지역 날짜 YYYY-MM-DD
export const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// ── 파일 시스템 ──

const within = (child: string, parent: string) => child === parent || child.startsWith(parent.endsWith(sep) ? parent : parent + sep)

// root(실제 경로) 아래 name 폴더를 찾거나 만든다. 링크 · 파일이면 거절, 실제 경로가 root 밖이어도 거절
function ensureDir(parent: string, name: string, root: string): string {
  const p = join(parent, name)
  try {
    mkdirSync(p)
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
  }
  const st = lstatSync(p)
  if (st.isSymbolicLink() || !st.isDirectory()) throw new WriteError(403, `${name}: 링크이거나 폴더가 아니라 쓰지 않는다`)
  if (!within(realpathSync(p), root)) throw new WriteError(403, `${name}: 실제 경로가 세트 볼트 밖이라 쓰지 않는다`)
  return p
}

// 새 파일 하나를 원자적으로 만든다: 임시 이름(점으로 시작 — 읽기에서 건너뜀)에 다 쓰고 fsync → link로 제 이름(이미 있으면 EEXIST) → 임시 이름 지움.
// rename은 같은 이름을 덮어쓰므로 쓰지 않는다. 겹치면 false
function createExclusive(dir: string, name: string, text: string): boolean {
  const tmp = join(dir, `.interview-${randomBytes(6).toString('hex')}.tmp`)
  const fd = openSync(tmp, 'wx', 0o644)
  try {
    writeSync(fd, text)
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  try {
    linkSync(tmp, join(dir, name))
    return true
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') return false
    throw e
  } finally {
    unlinkSync(tmp)
  }
}

// 인터뷰 노트 하나를 만든다. dir = 목록 파일의 세트 경로(절대), manuscripts = 원고 자리 상수
export function writeInterview(name: string, dir: string, manuscripts: string[], request: InterviewRequest, now = new Date()): { note: string; interview: Interview } {
  const guard = guardOf(dir, manuscripts)
  if (guard.status === 'refused') throw new WriteError(403, guard.reason)
  if (guard.status === 'missing') throw new WriteError(404, guard.reason)
  const root = realpathSync(dir)
  // 읽기와 같은 길로 세트를 읽어 인물 · 장면이 있는지 본다 (이름 조각도 거기서)
  const built = buildSet(name, readSetFolder(root).notes)
  const character = built.set.characters.find((c) => c.id === request.character)
  if (!character) throw new WriteError(404, '세트에 없는 인물')
  const scene = built.set.scenes.find((s) => s.order === request.scene)
  if (!scene) throw new WriteError(404, '세트에 없는 장면')
  const characterNote = built.characterNotes[character.id] ?? character.name
  const folder = safeSegment(characterNote) || safeSegment(character.name) || safeSegment(character.id) || '인물'
  const date = localDate(now)
  const text = interviewNote({ characterNote, characterName: character.name, scene: scene.order, sceneTitle: scene.title, date, entries: request.entries })
  if (Buffer.byteLength(text) > MAX_NOTE_BYTES) throw new WriteError(413, `노트가 ${MAX_NOTE_BYTES / 1024}KB를 넘는다`)

  const top = ensureDir(root, INTERVIEW_DIR, root)
  const target = ensureDir(top, folder, root)
  // 쓸 폴더도 원고 자리와 견준다 (걸음 1과 같은 판정 함수)
  if (guardOf(target, manuscripts).status === 'refused') throw new WriteError(403, REFUSED_REASON)
  const stem = `${date}-장면${scene.order}`
  for (let n = 1; n <= MAX_SAME_NAME; n++) {
    const file = n === 1 ? `${stem}.md` : `${stem}-${n}.md`
    if (createExclusive(target, file, text)) {
      const note = `${INTERVIEW_DIR}/${folder}/${file}`
      // 다시 읽은 것과 같은 꼴로 돌려준다 (대답은 벗긴 글, mentions는 읽기와 같은 차례로 풂)
      const mentions: InterviewMention[] = mentionTargets(request.entries.map((e) => e.answer)).map((text) => {
        const raw = `[[${text}]]`
        for (const kind of ['character', 'place', 'source'] as const) {
          const id = built.refs.resolve(kind, raw)
          if (id) return { text, kind, id }
        }
        return { text }
      })
      const entries = request.entries.map((e) => ({ question: e.question, answer: unlinkText(e.answer) }))
      const interview: Interview = { id: note.replace(/\.md$/, ''), character: character.id, at: scene.order, date, note, entries, ...(mentions.length ? { mentions } : {}) }
      return { note, interview }
    }
  }
  throw new WriteError(409, `같은 날 같은 장면의 인터뷰가 ${MAX_SAME_NAME}개를 넘었다`)
}
