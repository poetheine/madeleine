// 세트 응답의 꼴 (이슈 #85 걸음 1, docs/plan/plan-character-set.md 3절 · 11-1절).
// 화면 쪽 apps/gliam/src/entities/character-set/model/types.ts와 같은 꼴이다 — 한쪽을 고치면 다른 쪽도 (API와 앱은 다른 꾸러미라 형을 나눠 갖는다)
// 원고는 이 형 어디에도 없다 — 원고 본문 · 원고 경로 칸을 두지 않는다 (정한 것 3)

export type SceneOrder = number
export type SourceKind = 'book' | 'photo' | 'field' | 'oral' | 'invented'
export type Source = { id: string; kind: SourceKind; title: string; where?: string }
export type Sourced<T = string> = { value: T; sources: string[] }
export type Changing<T = string> = Array<Sourced<T> & { since: SceneOrder }>

export type Character = {
  id: string
  name: string
  aliases: string[]
  role: string
  age: Sourced
  look: Changing
  voice: Sourced
  voiceSamples: Sourced<string[]> // 볼트 칸 이름은 mes_example (SillyTavern과 맞춤)
  habit: Sourced
  goal: Changing
  fear: Changing
}

export type Place = { id: string; name: string; look: Sourced; sound?: Sourced }

export type Knower = { who: string; since: SceneOrder }
export type Fact = {
  id: string
  text: string
  sources: string[]
  about?: string[]
} & ({ scope: 'common'; since: SceneOrder } | { scope: 'private'; knowers: Knower[] })

export type Relation = { from: string; to: string; label: Changing }

export type Scene = { id: string; order: SceneOrder; title: string; when: string; place: string; present: string[] }

// 핫시팅 (걸음 2). questions = 세트 노트의 questions 칸 (kind 없음), 기본 질문(kind 있음)은 화면이 더한다.
// interviews = 볼트의 인터뷰 노트 (type: interview, sets/interview.ts가 쓰는 꼴). question · answer는 글 그대로 (질문 id가 아님)
export type QuestionKind = 'who' | 'where' | 'why' | 'body' | 'secret' | 'other'
export type Question = { id: string; kind?: QuestionKind; text: string; asker?: string }
export type InterviewEntry = { question: string; answer: string }
// mentions = 인터뷰 노트의 mentions 칸 (대답에 나온 [[노트]]들, 적힌 차례). text = 괄호 안 노트 이름 (못 풀면 적힌 글자 그대로),
//   kind · id = 세트 안 인물 · 장소 · 자료로 풀리면. 칸이 없거나 비면 mentions 자체를 싣지 않는다
export type InterviewMention = { text: string; kind?: 'character' | 'place' | 'source'; id?: string }
// id = 볼트 안 상대 경로(.md 뺌), note = 볼트 안 상대 경로, date = 노트의 date 칸 (YYYY-MM-DD, 없으면 '')
export type Interview = { id: string; character: string; at: SceneOrder; date: string; note: string; entries: InterviewEntry[]; mentions?: InterviewMention[] }

export type CharacterSet = {
  id: string
  title: string
  books: string[] // 세트 노트의 books 칸 = 이 세트를 쓰는 책의 id, 글자 그대로. 세트 쪽은 그 책이 있는지 모른다 (맞추는 것은 화면)
  era: Sourced
  sources: Source[]
  characters: Character[]
  places: Place[]
  facts: Fact[]
  relations: Relation[]
  scenes: Scene[]
  questions: Question[]
  interviews: Interview[]
}

// 노트를 읽다 버리거나 고쳐 읽은 것. path = 세트 볼트 안 상대 경로 (절대 경로는 싣지 않는다)
export type SetWarning = { path: string; reason: string }

// GET /api/sets 의 줄 하나. ready = 읽힘 · missing = 폴더가 없음 · refused = 원고 자리와 겹쳐 읽지 않음 (둘은 노트를 읽지 않아 books가 빈다)
export type SetStatus = 'ready' | 'missing' | 'refused'
export type SetCounts = { characters: number; places: number; scenes: number; facts: number; sources: number }
export type SetSummary = { name: string; status: SetStatus; reason: string; title: string; books: string[]; counts: SetCounts | null }
// from: file = 목록 파일 · none = 파일 없음(빈 목록) · broken = JSON 배열이 아님(빈 목록). dropped = 버린 줄 수
export type SetList = { from: 'file' | 'none' | 'broken'; sets: SetSummary[]; dropped: number }
// GET /api/sets/:name
// write = 이 사이트에서 인터뷰 노트를 쓸 수 있나 (개발 사이트는 MADELEINE_SET_WRITE=on일 때만) + 꺼졌을 때 까닭 한 줄
// files = 고칠 수 있는 카드 노트마다 볼트 안 상대 경로 · 읽은 때의 고친 때(mtimeMs) · 크기 (걸음 3 겹침 규칙). 인터뷰 노트 · 절대 경로는 없다
export type CardKind = 'set' | 'source' | 'character' | 'place' | 'scene' | 'fact'
export type NoteFile = { kind: CardKind; id: string; path: string; mtimeMs: number; size: number }
export type SetDetail = { name: string; set: CharacterSet; notes: number; warnings: SetWarning[]; write: { enabled: boolean; reason: string }; files: NoteFile[] }

// PATCH /api/sets/:name/notes (걸음 3) — 노트 하나의 앞머리 칸만 바꾼다. fields 값: 글 한 줄 · 글 목록 · null(칸 지움).
// text = 사실 노트의 글 (본문 첫 문단, 앞머리에 text 칸이 있으면 그 칸). base = 화면이 읽은 때의 고친 때 · 크기 — 다르면 409
export type FieldValue = string | string[] | null
export type NotePatchRequest = { path: string; base: { mtimeMs: number; size: number }; fields: Record<string, FieldValue>; text?: string }
// 200: 새 고친 때 · 크기 + 실제로 바뀐 칸 (text는 '본문 첫 문단'이면 '#text')
// warnings = 모르는 가리킴을 그대로 남김 등 (있을 때만)
export type NotePatched = { path: string; mtimeMs: number; size: number; changed: string[]; warnings?: SetWarning[] }

// POST /api/sets/:name/interviews — character = 인물 id, scene = 장면 순서, entries = 질문 · 대답 (대답이 빈 줄은 쓰지 않는다)
export type InterviewRequest = { character: string; scene: number; entries: InterviewEntry[] }
// 201: 새로 만든 노트 (볼트 안 상대 경로) + 읽어 들인 꼴
export type InterviewCreated = { note: string; interview: Interview }
