// 인물 세트의 형 (이슈 #85, docs/plan/plan-character-set.md 3 · 4절 · 11-1절). 시안 apps/dev/plan/character-set/model/types.ts에서 끌어올림.
// API 쪽 apps/gliam/api/sets/types.ts와 같은 꼴이다 — 한쪽을 고치면 다른 쪽도.
// 세트 하나 = 작품 하나의 자료 묶음. 원고는 이 형 어디에도 없다 — 원고 본문 · 원고 경로 칸을 두지 않는다 (정한 것 3)

/** 장면의 순서 번호. "언제부터"는 모두 이 번호로 적는다 (1부터, 연표 위 자리) */
export type SceneOrder = number

/** 자료(출처) 한 건. "지어냄"도 출처의 한 갈래로 둔다 — 사실에 기댄 칸과 작가가 지어낸 칸을 가르려고 */
export type SourceKind = 'book' | 'photo' | 'field' | 'oral' | 'invented'
export type Source = {
  id: string
  kind: SourceKind
  title: string
  where?: string // 쪽 · 장 번호 · 찍은 날 같은 자리
}

/** 칸 하나의 값. 칸마다 출처를 단다 */
export type Sourced<T = string> = { value: T; sources: string[] }

/** 시점별 변화: 이 장면부터 값이 바뀜. 첫 값은 since 1 */
export type Changing<T = string> = Array<Sourced<T> & { since: SceneOrder }>

/** 인물: 어떤 사람인가 / 무엇을 원하나. 무엇을 아는가는 Fact 쪽 (인물에 붙이지 않음) */
export type Character = {
  id: string
  name: string
  aliases: string[]
  role: string // 한 줄 소개
  // 어떤 사람인가
  age: Sourced
  look: Changing
  voice: Sourced // 말투 설명
  voiceSamples: Sourced<string[]> // 말투 예문 (볼트 칸 이름 mes_example — SillyTavern과 맞춤)
  habit: Sourced
  // 무엇을 원하나
  goal: Changing
  fear: Changing
}

export type Place = {
  id: string
  name: string
  look: Sourced
  sound?: Sourced // 소리 · 냄새 같은 감각 자료
}

/** 사실 한 줄 = 세트의 가장 작은 단위. 누가 · 언제부터 아는가를 단다 */
export type Knower = { who: string; since: SceneOrder }
export type Fact = {
  id: string
  text: string
  sources: string[]
  about?: string[] // 이 사실이 가리키는 인물 · 장소 id
} & ({ scope: 'common'; since: SceneOrder } | { scope: 'private'; knowers: Knower[] })

/** 관계: 두 인물 사이, 시점에 따라 바뀜. 방향이 있다 (from이 to를 어떻게 보나) */
export type Relation = { from: string; to: string; label: Changing }

/** 장면 = 무대 한 칸: 언제 · 어디 · 누가 */
export type Scene = {
  id: string
  order: SceneOrder
  title: string
  when: string // 작품 안의 때
  place: string // Place id ('' = 장소 모름)
  present: string[] // Character id
}

/** 핫시팅 (걸음 2). questions = 세트 노트의 questions 칸(kind 없음) — 기본 질문(kind 있음)은 화면이 더한다 (model/hotseat.ts) */
export type QuestionKind = 'who' | 'where' | 'why' | 'body' | 'secret' | 'other'
export type Question = { id: string; kind?: QuestionKind; text: string; asker?: string }
/** 질문 · 대답은 글 그대로 (질문 id가 아님 — 노트만 보고도 읽히게) */
export type InterviewEntry = { question: string; answer: string }
/** 인터뷰 노트의 mentions 칸 값 하나 (대답에 나온 [[노트]]). text = 노트 이름, kind · id = 세트 안 인물 · 장소 · 자료로 풀리면 */
export type InterviewMention = { text: string; kind?: 'character' | 'place' | 'source'; id?: string }
/** 볼트의 인터뷰 노트 하나. id = 볼트 안 상대 경로(.md 뺌), note = 볼트 안 상대 경로, date = YYYY-MM-DD (없으면 ''), mentions = 칸이 있을 때만 */
export type Interview = { id: string; character: string; at: SceneOrder; date: string; note: string; entries: InterviewEntry[]; mentions?: InterviewMention[] }

/** 세트 하나 */
export type CharacterSet = {
  id: string
  title: string
  books: string[] // 세트 노트의 books 칸 = 이 세트를 쓰는 책의 id, 글자 그대로. 있는 책인지는 화면이 맞춘다 (model/books.ts)
  era: Sourced // 시대 · 배경 한 줄 (공통 지식의 머리)
  sources: Source[]
  characters: Character[]
  places: Place[]
  facts: Fact[]
  relations: Relation[]
  scenes: Scene[]
  questions: Question[]
  interviews: Interview[]
}

// ── API 응답 (GET /api/sets · /api/sets/:name) ──
/** 노트를 읽다 버리거나 고쳐 읽은 것. path = 세트 볼트 안 상대 경로 */
export type SetWarning = { path: string; reason: string }
/** ready = 읽힘 · missing = 폴더가 없음 · refused = 원고 자리와 겹쳐 읽지 않음 (reason에 까닭 한 줄) */
export type SetStatus = 'ready' | 'missing' | 'refused'
export type SetCounts = { characters: number; places: number; scenes: number; facts: number; sources: number }
export type SetSummary = { name: string; status: SetStatus; reason: string; title: string; books: string[]; counts: SetCounts | null }
export type SetList = { from: 'file' | 'none' | 'broken'; sets: SetSummary[]; dropped: number }
/** write = 이 사이트에서 인터뷰 노트를 쓸 수 있나 (개발 사이트는 API를 MADELEINE_SET_WRITE=on으로 켰을 때만) + 꺼졌을 때 까닭 한 줄 */
/** files = 고칠 수 있는 카드 노트마다 볼트 안 상대 경로 · 읽은 때의 고친 때 · 크기 (걸음 3 겹침 규칙). 인터뷰 노트는 없다 */
export type CardKind = 'set' | 'source' | 'character' | 'place' | 'scene' | 'fact'
export type NoteFile = { kind: CardKind; id: string; path: string; mtimeMs: number; size: number }
export type SetDetail = { name: string; set: CharacterSet; notes: number; warnings: SetWarning[]; write: { enabled: boolean; reason: string }; files: NoteFile[] }

// ── 고치기 (PATCH /api/sets/:name/notes, 걸음 3) ──
/** 앞머리 칸 값: 글 한 줄 · 글 목록 · null(칸 지움) */
export type FieldValue = string | string[] | null
/** text = 사실의 글 (본문 첫 문단). base = 읽은 때의 고친 때 · 크기 — 그사이 바뀌었으면 서버가 409 */
export type NotePatchRequest = { path: string; base: { mtimeMs: number; size: number }; fields: Record<string, FieldValue>; text?: string }
/** warnings = 모르는 가리킴을 노트에 그대로 남김 등 (있을 때만) */
export type NotePatched = { path: string; mtimeMs: number; size: number; changed: string[]; warnings?: SetWarning[] }

// ── 쓰기 (POST /api/sets/:name/interviews, 걸음 2) ──
/** character = 인물 id, scene = 장면 순서. 대답이 빈 줄은 서버가 쓰지 않는다 */
export type InterviewRequest = { character: string; scene: number; entries: InterviewEntry[] }
/** 201: 새로 만든 노트 (볼트 안 상대 경로) + 읽어 들인 꼴 */
export type InterviewCreated = { note: string; interview: Interview }
