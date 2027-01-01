// 페이지 스키마의 모양과 검사 (docs/spec/spec-parent-data.md 4 · 5 · 10절).
// 화면(apps/core)과 API(packages/db)가 같이 쓴다. 패키지 의존 없는 순수 TS — 데이터 스키마는 모른다 (바인딩 검사는 schema:check가 Drizzle 표와 맞춘다)
//
// 층: 칸(ligand) < 뷰(form · list · week-grid) < 페이지(이 파일 하나) < 페르소나(껍데기 스키마)

import { cleanDress, type CardCss, type CardLook } from './card-look.ts'
import { DOC_NAME_HINT, isDocName } from './document-name.ts'
import { checkLayout, MEMO_ID, shapeOf, type CardShape, type HomeBox } from './home-cards.ts'
import { hint, quote, tooMany, unknownKeys } from './unknown-keys.ts'

// 첫 뷰 셋 (정한 것 12-1) + home(페르소나 홈, docs/plan/plan-persona-home.md 13-3절). table · calendar · board는 나중에
export const VIEWS = ['form', 'list', 'week-grid', 'home'] as const
export type ViewName = (typeof VIEWS)[number]
export type DataViewName = Exclude<ViewName, 'home'> // 표 하나에 묶인 뷰 (source · cells가 있는 것)

export const CELL_TYPES = ['text', 'number', 'select', 'checkbox', 'radio-group', 'checkbox-group', 'date', 'textarea'] as const
export type CellType = (typeof CELL_TYPES)[number]

export type Option = { value: string | number; label: string }
// 옵션을 다른 표에서 (바인딩의 두 번째 꼴): { from: 'portal.members', value: 'id', label: 'name' }
// order = 옵션 차례 (source.order와 같은 약속, '-'면 큰 것부터). 없으면 id 차례 — 레이블은 ['position'] (docs/plan/plan-labels.md 8-2절)
// 선택지 = 켠 페르소나 모두. 목록은 화면이 제 것으로 채운다 — 사용자가 만든 페르소나의 이름이 서버의 답과 이 파일에 실리지 않는다 (docs/security/security-persona-create.md PC18)
export const PERSONA_OPTIONS = 'personas'
// only = 그 필드가 이 값인 줄만 (레이블은 쓰는 곳이 둘이다 — docs/plan/plan-bookshelf.md 15절). 필드가 비어 온 줄은 아직 가르지 않은 것이라 남긴다
export type OptionsFrom = { from: string; value: string; label: string; order?: string[]; only?: Record<string, string> }

export type PageCell = {
  key: string // = 바인딩된 표의 필드
  label: string
  type: CellType
  options?: Option[] | OptionsFrom | typeof PERSONA_OPTIONS
  placeholder?: string
  rows?: number
  span?: number
  required?: boolean
  maxFractionDigits?: number // number 칸: 소수 자리 (영양 성분)
}

// 영양 줄 (docs/spec/spec-recipes.md 4절): recipe = 줄마다 1인분 영양 (레시피 표) · meal = 끼니 · 하루 합 (끼니 표의 레시피 칸)
export const NUTRITION_MODES = ['recipe', 'meal'] as const
export type NutritionMode = (typeof NUTRITION_MODES)[number]

// list의 펼침 덩이 (docs/plan/plan-ceo-keyword-board.md 16-4 정한 것 7): 선언하면 list가 "찾기 겸 더하기 칸 + 목록 + 옆 칸"이 되고,
// 옆 칸에 머리(줄의 칸 · 고치기)와 선언한 덩이가 아래 차례로 선다 — 차례는 선언 순서가 아니라 이 목록 (5-4 "차례 고정")
//   related = 연관 키워드 (계산 — 저장하지 않음, 펼칠 때 받아 온 줄들로. 18절 덩이 5) · 머리 바로 다음
//   links = 손으로 넣은 링크 (portal.links · portal.keyword_links, 대표 홈페이지 · GitHub 저장소 · 저장한 링크)
//   nav =사이트 내비게이션 (손으로 옮겨 적음, 대표 홈페이지가 있을 때만) · docs = 우리 문서 (덩이 4 — 지금은 자리만)
//   memo = 이 키워드가 든 메모 (#30 — 자리만) · search = 만들어 붙인 검색 주소 (저장하지 않음, 열 때마다)
// 찾기 · 검색어는 줄의 칸 이름을 약속으로 쓴다: term(필수) · expansion · aliases(text[]) · searchWith
export const EXPAND_PARTS = ['related', 'links','nav', 'docs', 'memo', 'search'] as const
export type ExpandPart = (typeof EXPAND_PARTS)[number]

// list의 보기 (docs/plan/plan-view-switch.md 3절, 이슈 #254): 같은 목록을 다른 모습으로. 페이지는 이름만 적고, 그리는 일은 코드가 한다.
// 이름 · 화면에 보일 글 · 쓸 수 있는 표는 여기 한 곳. 공개한 꼴이라 이름을 바꾸지 않는다. tables가 없으면 어느 표에나
//   list = 줄로 보는 기본형 · spines = 꽂힌 책의 등 (shelf는 원고의 자리라는 뜻이 이미 있어 쓰지 않는다)
export const LIST_MODES = {
  list: { label: '목록' },
  spines: { label: '책장', tables: ['portal.library'] },
} as const satisfies Record<string, { label: string; tables?: readonly string[] }>
export type ListMode = keyof typeof LIST_MODES

export type PageSchema = {
  $schema?: string
  id: string // 'parent.meals.week'
  persona: string // 'parent'
  route: string // 깊이 2 아래 주소 ('meals', 'meals/shopping')
  title: string
  view: DataViewName
  source: {
    table: string // 'parent.meals'
    order?: string[] // 정렬 필드 (앞에 '-'를 붙이면 큰 것부터: '-updatedAt' = 고친 때 최근 것부터)
    single?: boolean // form: 줄 하나뿐 (설정)
    week?: string // week-grid: 이 날짜 필드로 한 주를 거른다
  }
  group?: { rows: string; columns: string } // week-grid: 세로 = rows 필드(옵션 순서), 가로 = columns 날짜 필드
  summary?: string[] // list: 한 줄에 보일 필드
  nutrition?: NutritionMode // 영양 줄을 붙일지 (계산은 서버 한 곳: GET /api/nutrition)
  expand?: ExpandPart[] // list: 펼침 덩이 (위 EXPAND_PARTS)
  modes?: ListMode[] // list: 고를 수 있는 보기 둘 이상 (위 LIST_MODES). 적은 차례가 단추의 차례이고 첫째가 처음 보기. 안 적으면 목록뿐이고 단추도 없다
  cells: PageCell[]
  note?: string
}

// ── 홈 뷰 (docs/plan/plan-persona-home.md 3 · 5 · 13-3절, 이슈 #54) ──
// 페르소나 홈 = 섹션 목록의 선언. 표 하나에 묶인 화면이 아니라서 source · cells가 없고, 섹션마다 출처를 적는다.
// 섹션의 줄 · 수는 선언에 적지 않는다 — 출처가 채운다 (단위 2). 화면 차례는 파일 차례 그대로 (정한 것 10). route는 '' (깊이 2의 첫 화면 "오늘")
// 무게: lead = 맨 먼저 볼 것 (오른쪽 맨 위, 하나까지) · normal = 그 아래 · aside = 왼쪽 메모 아래의 작은 것
export const HOME_WEIGHTS = ['lead', 'normal', 'aside'] as const
export type HomeWeight = (typeof HOME_WEIGHTS)[number]
// 출처 종류 — 화면에 글로 보인다 (색만으로 가르지 않음)
//   table = 이 PC의 DB에 있는 표 · file = 이 PC의 파일 (로컬 API가 읽음) · spec = 명세에만 있고 표가 아직 없음 · external = 바깥 서비스 (가리키기만, 누를 때만 나감)
//   shortcut = 바로가기: 줄을 읽지 않고 누르면 한 곳을 연다 (to — plan-persona-home-next.md 새 9-6 · security-home-cards.md HC26)
//   heading = 구분 제목: 자료도 갈 곳도 없는 글 한 줄 (title) — 카드 무리를 나눈다 (새 9-10)
//   document = 자료 폴더의 마크다운 문서 하나 (doc — docs/spec/spec-document-card.md). 글은 선언에 싣지 않고 카드가 제 길로 읽는다
//   calendar = 이번 달과 오늘 (week · holidays — docs/plan/plan-home-calendar.md 14절). 사람의 자료를 읽지 않는다
export const HOME_SOURCE_KINDS = ['table', 'file', 'spec', 'external', 'shortcut', 'heading', 'document', 'calendar'] as const
export const WEEK_STARTS = ['sunday', 'monday'] as const
export type WeekStart = (typeof WEEK_STARTS)[number]
export type HomeSourceKind = (typeof HOME_SOURCE_KINDS)[number]
// 거름 하나 (줄을 채울 때 — 단위 2): today = 오늘 · week = 이번 주 (날짜 · 때 필드) · empty = 필드가 빔 (빈 목록도) · yes = 참/거짓 필드가 참 ·
// label = value에 적은 이름의 레이블이 붙음 (labelIds에서만 — docs/plan/plan-persona-home-next.md 새 4) ·
// keyword = value에 적은 키워드(keyword:12)에 붙은 링크 (portal.links의 id에서만 — 새 9-10). 이름이 아니라 번호인 까닭: 이름은 바뀌고, 그 이름을 다른 키워드가 물려받을 수 있다. 번호는 다시 쓰이지 않는다 ·
// situation = 이 홈의 상황에 담긴 것 (situationIds에서만, 값은 적지 않는다 — docs/spec/spec-situations.md 4-3). 페르소나의 홈에는 쓰지 못한다
export const HOME_FILTERS = ['today', 'week', 'empty', 'yes', 'label', 'keyword', 'situation'] as const
export const isKeywordRef = (v: unknown): boolean => typeof v === 'string' && /^keyword:[1-9][0-9]{0,9}$/.test(v) && Number(v.slice(8)) <= 2147483647 // 번호의 끝 = DB의 정수 칸 (packages/db/src/cue.ts REF_ID_MAX)
export type HomeFilter = { field: string; is: (typeof HOME_FILTERS)[number]; value?: string }
export type HomeSource = {
  kind: HomeSourceKind
  ref: string // 사람이 읽는 출처 글 (화면에서 출처 글의 title)
  of?: string // table: 이 자료의 페르소나. 상황의 홈에서만, 그 상황의 draws 안의 것만 (docs/spec/spec-situations.md 5-4절 — 판정은 packages/db/src/home-bind.ts)
  table?: string // table: DATA_TABLES의 이름 (schema:check가 확인) · file: 앱이 읽을 줄 아는 파일의 이름 (home-cards.ts ISSUE_TURNS · NOW · LOCAL_SERVICES — 없으면 안내 카드) · spec: 명세에 적힌 표 이름 (아직 없음)
  order?: string[] // 줄 차례 (source.order와 같은 약속, '-'면 큰 것부터)
  filter?: HomeFilter[] // 모두 맞는 줄만
  to?: string // shortcut: 저장된 링크의 번호(link:40) 또는 이 페르소나의 화면 이름 그대로, 자유 페이지(b/<id>). 주소를 적는 칸은 없다
  doc?: string // document: 문서의 이름 (document-name.ts). 경로를 적는 칸은 없다
  from?: 'end' // document: 끝에서부터 보인다. 없으면 처음부터
  week?: WeekStart // calendar: 한 주의 첫날. 안 적으면 일요일
  holidays?: boolean // calendar: 공휴일을 보인다. 안 적으면 보인다
  show?: 'count' | 'table' // table: 안 적으면 목록 · 'count' = 줄 대신 거름을 지난 줄의 수 하나 (세기 카드 — row를 쓰지 않는다) · 'table' = 같은 줄을 표로 (첫 열 = row.text, 나머지 열 = 앞글 · 딸린 수 · 곁글. docs/plan/plan-table-card.md)
  row?: HomeRowShow // table: 줄에 보일 필드 (schema:check가 확인). 옵션 이름 · 옵션 차례는 activity 화면의 페이지 스키마 칸에서
}
export type HomeRowShow = {
  label?: string // 앞글 (끼니)
  text: string
  meta?: string[] // 곁글 (누구 · 수량 · 고친 때)
  counts?: HomeCount[] // 딸린 줄의 수 (키워드의 링크 수)
}
export type HomeCount = {
  label: string
  table: string
  by: string // 이 줄의 id를 담은 필드
  except?: { field: string; values: string[] } // 세지 않을 줄
  alive?: { field: string; table: string } // field가 가리키는 table의 줄이 살아 있는 것만 (휴지통 빼고)
}
// 바로가기의 그림과 색 (plan-persona-home-next.md 새 9-10 · security-home-cards.md HC45 · HC46). 이름만 적는다 — 주소 · 경로 · data: · SVG를 적는 칸은 없다.
// pic = 앱에 이미 있는 그림의 이름(아래 목록에 글자 그대로 있는 것만. 회사 · 상표 그림은 두지 않는다) · text = 글자나 이모지 한둘. 안 적으면 이름의 첫 글자
export const SHORTCUT_PICS = {
  note: '글쪽지', book: '책', calendar: '달력', image: '그림', chart: '차트', folder: '폴더', list: '할 일',
  pencil: '연필', chat: '말풍선', cart: '장바구니', wallet: '지갑', home: '집', star: '별', heart: '하트',
} as const
export type ShortcutPic = keyof typeof SHORTCUT_PICS
export type ShortcutIcon = { pic: ShortcutPic } | { text: string }
export const ICON_LETTERS = 2
// 레이블 색과 같은 이름 (packages/db/src/labels.ts LABEL_COLORS — 시험이 견준다). 안 적으면 gray
export const SHORTCUT_COLORS = ['gray', 'brown', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'] as const
export type ShortcutColor = (typeof SHORTCUT_COLORS)[number]
export type HomeSection = {
  id: string
  title: string
  weight: HomeWeight
  source: HomeSource
  icon?: ShortcutIcon // 바로가기만
  color?: ShortcutColor // 바로가기만 — 그림의 색
  empty: string // 빈 상태 한 줄 — 무엇이 생기면 여기에 오나
  activity?: string // 누르면 가는 활동 화면 (깊이 2 아래 route — 페르소나 정의의 활동 · 옆 패널 path)
  area?: string // 부모: 설정의 맡는 영역 값. 맡지 않으면 섹션 대신 맨 아래 한 줄로 (정한 것 9)
  note?: string // 선언에 남기는 메모 (화면에 안 보임)
  look?: CardLook // 꾸밈 (card-look.ts). 검사가 따로다: 틀린 값만 빠지고 카드는 그려진다
  css?: CardCss // 손으로 적은 스타일 (card-look.ts)
}
export type HomePageSchema = {
  $schema?: string
  id: string // 'parent.home'
  persona: string
  route: string // '' 하나뿐
  title: string // '오늘'
  view: 'home'
  sections: HomeSection[]
  layout?: Record<string, HomeBox> // 카드 id(메모는 memo) → 처음의 자리. 없으면 weight로 두 줄. 내 카드 파일의 layout이 카드마다 이긴다
  note?: string
}
export type AnyPageSchema = PageSchema | HomePageSchema
export const isHomePage = (p: AnyPageSchema): p is HomePageSchema => p.view === 'home'

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

// 쓸 수 있는 칸 — 여기에 없는 칸은 잘못 적은 것으로 본다 (docs/plan/plan-persona-home-next.md 새 2). 위 형에 칸을 더하면 여기에도
const PAGE_KEYS = ['$schema', 'id', 'persona', 'route', 'title', 'view', 'source', 'group', 'summary', 'nutrition', 'expand', 'modes', 'cells', 'note'] as const satisfies readonly (keyof PageSchema)[]
const CELL_KEYS = ['key', 'label', 'type', 'options', 'placeholder', 'rows', 'span', 'required', 'maxFractionDigits'] as const satisfies readonly (keyof PageCell)[]
const HOME_KEYS = ['$schema', 'id', 'persona', 'route', 'title', 'view', 'sections', 'layout', 'note'] as const satisfies readonly (keyof HomePageSchema)[]
const NOT_HOME_KEYS = ['source', 'cells', 'summary', 'expand', 'modes', 'group', 'nutrition']
export const SECTION_KEYS = ['id', 'title', 'weight', 'source', 'icon', 'color', 'empty', 'activity', 'area', 'note', 'look', 'css'] as const satisfies readonly (keyof HomeSection)[]
export const SECTION_SOURCE_KEYS = ['kind', 'ref', 'of', 'table', 'order', 'filter', 'row', 'show', 'to', 'doc', 'from', 'week', 'holidays'] as const satisfies readonly (keyof HomeSource)[]
export const SECTION_ROW_KEYS = ['label', 'text', 'meta', 'counts'] as const satisfies readonly (keyof HomeRowShow)[]
export const SECTION_COUNT_KEYS = ['label', 'table', 'by', 'except', 'alive'] as const satisfies readonly (keyof HomeCount)[]

// 카드 하나의 목록 한도 (내 카드 파일이 홈을 멈추지 못하게 — 파일 전체의 한도는 home-cards.ts HOME_LIMITS). 거름은 읽는 길(row-filter.ts)도 이 수.
// labelName = 레이블 이름의 길이 (packages/db/src/labels.ts LABEL_NAME_MAX와 같게 — 시험이 본다)
// columns = 표 카드의 열: 첫 열을 빼고 앞글 · 딸린 수 · 곁글을 합쳐 (링크의 "갈 곳" 열은 저절로 서고 세지 않는다)
export const CARD_LIMITS = { order: 4, filter: 2, meta: 4, counts: 4, columns: 4, labelName: 50 } as const

// 카드의 글 칸 길이 (docs/security/security-home-cards.md F1). 길이와 보이지 않는 글자는 packages/db/src/home-pure.ts textProblem이 본다
export const CARD_TEXT_MAX = { title: 100, empty: 200, ref: 200, note: 500, countLabel: 100, icon: 8 } as const

// 이 앱 안의 길인가: / 하나로 시작하고, 역슬래시 · 제어 글자 · 빈칸이 없다 · 빈 조각 · . · .. (%2e로 적은 것도)이 없다 (브라우저가 //host · /\\host를 바깥 주소로 읽는다). 고리로 그려질 값이라 모양에서 막는다
export const isAppPath = (p: string) =>
  /^\/(?!\/)[^\\\s\x00-\x1f\x7f]*$/.test(p) && (p === '/' || p.split(/[?#]/)[0].slice(1).split('/').every((part) => !/^(\.|%2e){0,2}$/i.test(part)))

// 모양 검사 (JSON Schema와 같은 규칙을 손으로: 의존을 늘리지 않으려고). 틀린 곳을 모두 돌려준다
export function checkPageSchema(raw: unknown, where = '페이지 스키마'): string[] {
  const errors: string[] = []
  const bad = (m: string) => errors.push(`${where}: ${m}`)
  if (!isObj(raw)) return [`${where}: 객체가 아니다`]
  for (const k of ['id', 'persona', 'route', 'title', 'view'] as const) if (typeof raw[k] !== 'string') bad(`${k}가 글자가 아니다`)
  if (typeof raw.view === 'string' && !(VIEWS as readonly string[]).includes(raw.view)) bad(`view "${raw.view}"는 없는 뷰 (있는 것: ${VIEWS.join(' · ')})`)
  if (raw.view === 'home') return [...errors, ...checkHome(raw, where)]
  const known = (at: string, o: unknown, allowed: readonly string[]) => isObj(o) && unknownKeys(at, o, allowed).forEach(bad)
  known('', raw, PAGE_KEYS)
  known('source', raw.source, ['table', 'order', 'single', 'week'])
  known('group', raw.group, ['rows', 'columns'])
  if (!isObj(raw.source) || typeof raw.source.table !== 'string') bad('source.table이 없다')
  if (raw.nutrition !== undefined && !(NUTRITION_MODES as readonly unknown[]).includes(raw.nutrition)) bad(`nutrition "${String(raw.nutrition)}"는 없는 값 (recipe · meal)`)
  if (!Array.isArray(raw.cells) || raw.cells.length === 0) bad('cells가 비었다')
  else
    raw.cells.forEach((c, i) => {
      if (!isObj(c)) return bad(`cells[${i}]가 객체가 아니다`)
      known(`cells[${i}]`, c, CELL_KEYS)
      if (Array.isArray(c.options)) c.options.forEach((o, j) => known(`cells[${i}].options[${j}]`, o, ['value', 'label']))
      else if (typeof c.options === 'string') {
        if (c.options !== PERSONA_OPTIONS) bad(`cells[${i}] (${String(c.key)}): options에 글로 적을 수 있는 것은 "${PERSONA_OPTIONS}"뿐`)
        else if (c.type !== 'checkbox-group') bad(`cells[${i}] (${String(c.key)}): options "${PERSONA_OPTIONS}"는 checkbox-group에만`)
      } else known(`cells[${i}].options`, c.options, ['from', 'value', 'label', 'order', 'only'])
      if (typeof c.key !== 'string' || typeof c.label !== 'string') bad(`cells[${i}]: key · label이 필요`)
      if (!(CELL_TYPES as readonly string[]).includes(String(c.type))) bad(`cells[${i}] (${String(c.key)}): type "${String(c.type)}"는 없는 칸`)
      const needsOptions = c.type === 'select' || c.type === 'radio-group' || c.type === 'checkbox-group'
      if (needsOptions && c.options === undefined) bad(`cells[${i}] (${String(c.key)}): options가 필요`)
      if (isObj(c.options) && (typeof c.options.from !== 'string' || typeof c.options.value !== 'string' || typeof c.options.label !== 'string'))
        bad(`cells[${i}] (${String(c.key)}): options.from · value · label이 필요`)
      if (isObj(c.options) && c.options.order !== undefined && (!Array.isArray(c.options.order) || !c.options.order.every((k) => typeof k === 'string')))
        bad(`cells[${i}] (${String(c.key)}): options.order는 필드 이름의 목록`)
      if (isObj(c.options) && c.options.only !== undefined && (!isObj(c.options.only) || !Object.values(c.options.only).every((v) => typeof v === 'string')))
        bad(`cells[${i}] (${String(c.key)}): options.only는 { 필드: "값" }`)
    })
  if (raw.expand !== undefined) {
    if (raw.view !== 'list') bad('expand는 list 뷰에서만')
    if (!Array.isArray(raw.expand) || raw.expand.length === 0) bad('expand는 덩이 이름의 목록')
    else {
      for (const p of raw.expand) if (!(EXPAND_PARTS as readonly unknown[]).includes(p)) bad(`expand "${String(p)}"는 없는 덩이 (있는 것: ${EXPAND_PARTS.join(' · ')})`)
      if (new Set(raw.expand).size !== raw.expand.length) bad('expand에 같은 덩이가 두 번')
      if (raw.expand.includes('nav') && !raw.expand.includes('links')) bad('expand "nav"는 "links"와 같이 (대표 홈페이지 아래에 선다)')
    }
  }
  if (raw.modes !== undefined) checkModes(raw.modes, raw.view, isObj(raw.source) ? raw.source.table : undefined).forEach(bad)
  if (raw.view === 'week-grid') {
    if (!isObj(raw.group) || typeof raw.group.rows !== 'string' || typeof raw.group.columns !== 'string') bad('week-grid에는 group.rows · group.columns가 필요')
    if (!isObj(raw.source) || typeof raw.source.week !== 'string') bad('week-grid에는 source.week(날짜 필드)가 필요')
  }
  return errors
}

function checkModes(modes: unknown, view: unknown, table: unknown): string[] {
  const names = Object.keys(LIST_MODES)
  const errors = view === 'list' ? [] : ['modes는 list 뷰에서만']
  if (!Array.isArray(modes)) return [...errors, `modes는 보기 이름의 목록 (있는 것: ${names.join(' · ')})`]
  if (modes.length < 2) errors.push('modes는 둘 이상 — 보기가 하나뿐이면 적지 않는다')
  if (!modes.includes('list')) errors.push('modes에는 "list"가 꼭 있어야 한다')
  if (new Set(modes).size !== modes.length) errors.push('modes에 같은 보기가 두 번')
  for (const m of new Set(modes)) {
    if (typeof m !== 'string' || !Object.hasOwn(LIST_MODES, m)) {
      errors.push(`modes ${quote(m)}은 없는 보기 — ${hint(m, names)}`)
      continue
    }
    const { tables }: { label: string; tables?: readonly string[] } = LIST_MODES[m as ListMode]
    if (tables && !tables.includes(String(table))) errors.push(`modes "${m}"는 ${tables.join(' · ')} 표에서만`)
  }
  return errors
}

// 홈 뷰의 모양 (바인딩 — 표 · 필드 · 활동 path — 은 schema:check가 본다)
function checkHome(raw: Record<string, unknown>, where: string): string[] {
  const errors: string[] = []
  const bad = (m: string) => errors.push(`${where}: ${m}`)
  if (raw.route !== '') bad('home 뷰의 route는 "" (깊이 2의 첫 화면)')
  for (const k of NOT_HOME_KEYS) if (raw[k] !== undefined) bad(`home 뷰에는 ${k}를 두지 않는다 (섹션마다 source)`)
  unknownKeys('', raw, [...HOME_KEYS, ...NOT_HOME_KEYS]).forEach(bad)
  if (!Array.isArray(raw.sections)) return [...errors, `${where}: sections가 목록이 아니다`]
  const ids = new Set<string>()
  let leads = 0
  raw.sections.forEach((s, i) => {
    for (const m of [...checkHomeSection(s), ...cleanDress(s).problems]) bad(`sections[${i}]: ${m}`)
    if (!isObj(s)) return
    if (typeof s.id === 'string') {
      if (ids.has(s.id)) bad(`sections[${i}]: id "${s.id}"가 겹친다`)
      ids.add(s.id)
    }
    if (s.weight === 'lead') leads++
  })
  if (leads > 1) bad(`먼저 볼 것(lead)은 하나까지 (지금 ${leads})`)
  if (raw.layout !== undefined) {
    const shapes = new Map<string, CardShape | undefined>([[MEMO_ID, 'memo']])
    for (const s of raw.sections) if (isObj(s) && typeof s.id === 'string') shapes.set(s.id, isObj(s.source) ? shapeOf(s as Pick<HomeSection, 'source'>) : undefined)
    checkLayout(raw.layout, shapes).forEach(bad)
  }
  return errors
}

// 섹션(카드) 하나의 모양. 저장소의 home.json과 내 카드 파일(home-cards.ts)이 같은 검사를 지난다. 꾸밈(look · css)의 값은 card-look.ts가 따로 본다. 까닭 글 = 자리: 무엇이 틀렸나 — 쓸 수 있는 것
export function checkHomeSection(s: unknown): string[] {
  if (!isObj(s)) return ['{ }로 감싼 카드 하나여야 한다']
  const errors = unknownKeys('', s, SECTION_KEYS)
  const bad = (at: string, why: string) => errors.push(`${at}: ${why}`)
  const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string')
  const over = (at: string, v: unknown, max: number) => {
    const why = Array.isArray(v) ? tooMany(v.length, max) : null
    if (why) bad(at, why)
    return why !== null
  }
  for (const k of ['id', 'title', 'empty'] as const) if (typeof s[k] !== 'string' || !s[k].trim()) bad(k, '글자가 필요하다')
  for (const k of ['activity', 'area', 'note'] as const) if (s[k] !== undefined && typeof s[k] !== 'string') bad(k, '글자여야 한다')
  if (typeof s.activity === 'string' && /^[\\/]|[\\\s\x00-\x1f\x7f]/.test(s.activity) && !isAppPath(s.activity)) bad('activity', `${quote(s.activity)}은 이 앱 안의 길이 아니다 — / 하나로 시작하고 역슬래시 · 빈칸 · 빈 조각 · ..이 없어야 한다`)
  if (!(HOME_WEIGHTS as readonly unknown[]).includes(s.weight)) bad('weight', `${quote(s.weight)}은 없는 값 — ${hint(s.weight, HOME_WEIGHTS)}`)
  const src = s.source
  if (!isObj(src)) return [...errors, 'source: 무엇을 읽을지가 없다 — { "kind": "table", "table": …, "row": … } 꼴']
  errors.push(...unknownKeys('source', src, SECTION_SOURCE_KEYS))
  if (!(HOME_SOURCE_KINDS as readonly unknown[]).includes(src.kind)) bad('source.kind', `${quote(src.kind)}은 없는 값 — ${hint(src.kind, HOME_SOURCE_KINDS)}`)
  if (typeof src.ref !== 'string' || src.ref === '') bad('source.ref', '사람이 읽는 출처 글이 필요하다')
  if (src.of !== undefined) {
    if (typeof src.of !== 'string' || !src.of) bad('source.of', '페르소나 id가 필요하다 ("writer")')
    else if (src.kind !== 'table') bad('source.of', '표를 읽는 카드(kind "table")에만 쓴다')
  }
  if (src.table !== undefined && typeof src.table !== 'string') bad('source.table', '글자여야 한다')
  if (src.kind === 'table' && src.table === undefined) bad('source.table', 'kind가 "table"이면 자료 이름이 필요하다')
  if (src.order !== undefined && !strings(src.order)) bad('source.order', '칸 이름의 목록이어야 한다 — 앞에 -를 붙이면 최근 · 큰 것부터')
  over('source.order', src.order, CARD_LIMITS.order)
  if (src.filter !== undefined) {
    if (!Array.isArray(src.filter)) bad('source.filter', '[ ] 목록이어야 한다')
    else if (!over('source.filter', src.filter, CARD_LIMITS.filter))
      src.filter.forEach((f, i) => {
        const at = `source.filter[${i}]`
        if (!isObj(f)) return bad(at, '{ "field": …, "is": … } 꼴이어야 한다')
        errors.push(...unknownKeys(at, f, ['field', 'is', 'value']))
        if (typeof f.field !== 'string') bad(`${at}.field`, '칸 이름이 필요하다')
        if (!(HOME_FILTERS as readonly unknown[]).includes(f.is)) bad(`${at}.is`, `${quote(f.is)}은 없는 거름 — ${hint(f.is, HOME_FILTERS)}`)
        if (f.is === 'label') {
          if (typeof f.value !== 'string' || !f.value.trim()) bad(`${at}.value`, '레이블 이름이 필요하다 — { "field": "labelIds", "is": "label", "value": "레이블 이름" }')
          else if (f.value.normalize('NFC').trim().length > CARD_LIMITS.labelName) bad(`${at}.value`, `레이블 이름은 ${CARD_LIMITS.labelName}자까지`)
        } else if (f.is === 'keyword') {
          if (!isKeywordRef(f.value)) bad(`${at}.value`, '키워드의 번호가 필요하다 — "keyword:12" 꼴. 이름은 적지 않는다 (번호는 portal.keywords의 id)')
        } else if (f.value !== undefined) bad(`${at}.value`, 'is가 "label"이나 "keyword"일 때만 쓴다')
      })
    if (Array.isArray(src.filter) && src.filter.filter((f) => isObj(f) && f.is === 'keyword').length > 1) bad('source.filter', '키워드는 하나까지')
  }
  errors.push(...iconProblems(s, src.kind === 'shortcut'))
  if (src.kind === 'shortcut') {
    if (typeof src.to !== 'string' || !src.to) bad('source.to', '갈 곳이 필요하다 — 저장된 링크의 번호("link:40")나 화면 이름. 주소는 적지 않는다')
    if (s.activity !== undefined) bad('activity', '바로가기에는 쓰지 않는다 — 갈 곳은 source.to에')
  } else if (src.to !== undefined) bad('source.to', 'kind가 "shortcut"일 때만 쓴다')
  if (src.kind === 'document') {
    if (!isDocName(src.doc)) bad('source.doc', `${quote(src.doc)}은 문서의 이름이 아니다 — ${DOC_NAME_HINT}`)
    if (src.from !== undefined && src.from !== 'end') bad('source.from', `${quote(src.from)}은 없는 값 — 끝에서부터 보이려면 "end", 처음부터면 적지 않는다`)
    if (s.activity !== undefined) bad('activity', '문서 카드에는 쓰지 않는다 — "열기"가 그 문서의 화면으로 간다')
  } else for (const k of ['doc', 'from'] as const) if (src[k] !== undefined) bad(`source.${k}`, 'kind가 "document"일 때만 쓴다')
  if (src.kind === 'calendar') {
    if (src.week !== undefined && !WEEK_STARTS.some((w) => w === src.week)) bad('source.week', `${quote(src.week)}은 없는 값 — "sunday"나 "monday". 안 적으면 일요일`)
    if (src.holidays !== undefined && typeof src.holidays !== 'boolean') bad('source.holidays', `${quote(src.holidays)}은 없는 값 — 따옴표 없는 true나 false. 안 적으면 보인다`)
    if (s.activity !== undefined) bad('activity', '달력 카드에는 쓰지 않는다 — 누르면 가는 화면이 없다')
  } else for (const k of ['week', 'holidays'] as const) if (src[k] !== undefined) bad(`source.${k}`, 'kind가 "calendar"일 때만 쓴다')
  if (src.kind === 'heading' && s.activity !== undefined) bad('activity', '구분 제목에는 쓰지 않는다 — 누르는 자리가 아니다')
  if (src.show !== undefined) {
    if (src.show === 'table') {
      if (src.row === undefined) bad('source.row', '표 카드에는 열이 필요하다 — "row": { "text": 첫 열, "meta": [나머지 열] }')
    } else {
      if (src.show !== 'count') bad('source.show', `${quote(src.show)}은 없는 값 — 표는 "table", 세기 카드는 "count". 줄을 보이려면 show 없이 row를 적는다`)
      for (const k of ['row', 'order'] as const) if (src[k] !== undefined) bad(`source.${k}`, '세기 카드(show)에는 쓰지 않는다 — 둘 중 하나만')
    }
  }
  if (src.row === undefined) return errors
  const row = src.row
  if (!isObj(row)) return [...errors, 'source.row: { "text": …, "meta": […] } 꼴이어야 한다']
  errors.push(...unknownKeys('source.row', row, SECTION_ROW_KEYS))
  if (typeof row.text !== 'string') bad('source.row.text', '줄에 보일 칸 이름이 필요하다')
  if (row.label !== undefined && typeof row.label !== 'string') bad('source.row.label', '칸 이름이어야 한다')
  if (row.meta !== undefined && !strings(row.meta)) bad('source.row.meta', '칸 이름의 목록이어야 한다')
  over('source.row.meta', row.meta, CARD_LIMITS.meta)
  if (src.show === 'table') {
    const columns = (row.label === undefined ? 0 : 1) + [row.meta, row.counts].reduce((n: number, v) => n + (Array.isArray(v) ? v.length : 0), 0)
    if (columns > CARD_LIMITS.columns) bad('source.row', `표의 열이 많다 — 첫 열을 넣어 ${CARD_LIMITS.columns + 1}개까지 (지금 ${columns + 1}개: 앞글 · 딸린 수 · 곁글을 합쳐서 센다)`)
  }
  if (row.counts === undefined) return errors
  if (!Array.isArray(row.counts)) return [...errors, 'source.row.counts: [ ] 목록이어야 한다']
  if (over('source.row.counts', row.counts, CARD_LIMITS.counts)) return errors
  row.counts.forEach((c, i) => {
    const at = `source.row.counts[${i}]`
    if (!isObj(c)) return bad(at, '{ "label": …, "table": …, "by": … } 꼴이어야 한다')
    errors.push(...unknownKeys(at, c, SECTION_COUNT_KEYS))
    for (const k of ['label', 'table', 'by'] as const) if (typeof c[k] !== 'string') bad(`${at}.${k}`, '글자가 필요하다')
    if (c.except !== undefined) {
      if (!isObj(c.except) || typeof c.except.field !== 'string' || !strings(c.except.values)) bad(`${at}.except`, '{ "field": …, "values": […] } 꼴이어야 한다')
      else errors.push(...unknownKeys(`${at}.except`, c.except, ['field', 'values']))
    }
    if (c.alive !== undefined) {
      if (!isObj(c.alive) || typeof c.alive.field !== 'string' || typeof c.alive.table !== 'string') bad(`${at}.alive`, '{ "field": …, "table": … } 꼴이어야 한다')
      else errors.push(...unknownKeys(`${at}.alive`, c.alive, ['field', 'table']))
    }
  })
  return errors
}

function iconProblems(s: Record<string, unknown>, shortcut: boolean): string[] {
  const { icon, color } = s
  if (!shortcut) return (['icon', 'color'] as const).flatMap((k) => (s[k] === undefined ? [] : [`${k}: 바로가기(source.kind "shortcut")에서만 쓴다`]))
  const errors: string[] = []
  if (color !== undefined && !(SHORTCUT_COLORS as readonly unknown[]).includes(color)) errors.push(`color: ${quote(color)}은 없는 색 — ${hint(color, SHORTCUT_COLORS)}`)
  if (icon === undefined) return errors
  if (!isObj(icon) || Object.keys(icon).length !== 1 || !('pic' in icon || 'text' in icon)) return [...errors, 'icon: { "pic": 그림 이름 } 이나 { "text": 글자나 이모지 } 가운데 하나']
  if ('pic' in icon) {
    if (typeof icon.pic !== 'string' || !Object.hasOwn(SHORTCUT_PICS, icon.pic)) errors.push(`icon.pic: ${quote(icon.pic)}은 없는 그림 — ${hint(icon.pic, Object.keys(SHORTCUT_PICS))}`)
  } else if (typeof icon.text !== 'string' || !icon.text.trim() || icon.text.length > 40 || [...new Intl.Segmenter('ko').segment(icon.text.trim())].length > ICON_LETTERS) errors.push(`icon.text: 글자나 이모지 ${ICON_LETTERS}개까지`)
  return errors
}

// 칸 종류 → 바인딩된 필드에 바라는 값 종류 (schema:check가 Drizzle 필드의 dataType과 견줌)
export const CELL_DATA: Record<CellType, string[]> = {
  text: ['string'],
  textarea: ['string', 'array'], // array = text[] 필드에 줄마다 하나 (서버가 줄로 나눔, 화면은 줄로 이어 보임 — 키워드의 변형)
  select: ['string', 'number'],
  'radio-group': ['string', 'number'],
  number: ['number'],
  checkbox: ['boolean'],
  'checkbox-group': ['array'],
  date: ['string'], // date 칸은 mode: 'string' (YYYY-MM-DD)
}
