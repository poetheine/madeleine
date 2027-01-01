// 레이블 시험 (docs/plan/plan-labels.md 5 · 6 · 8 · 12절, 이슈 #89). 돌리는 길은 related.test.ts 머리 글과 같다
// 서버 규칙(packages/db/src/labels.ts)은 DB 없이 — 규칙 함수와 가짜 트랜잭션으로. 레이블 · 키워드 이름은 목업이다
import { readFileSync } from 'node:fs'
import { checkPageSchema } from '../../../schemas/page-schema.ts'
import { loadPages, writableFields } from '../../../packages/db/src/data.ts'
import { normalizeTerm, TABLE_RULES } from '../../../packages/db/src/keywords.ts'
import {
  checkLabelIds,
  checkLabelValues,
  CODE_FIELDS,
  countUsage,
  isMissingRelation,
  LABEL_COLORS as SERVER_COLORS,
  LABEL_DESC_MAX as SERVER_DESC_MAX,
  LABEL_IDS_MAX as SERVER_IDS_MAX,
  LABEL_NAME_MAX as SERVER_NAME_MAX,
  labelClashMessage,
  labelIdsRule,
  labelRules,
  LABELS_TRASH_PAGE,
  nextColor as serverNextColor,
  normalizeName as serverNormalize,
  parseLabelIds,
  planOrder,
} from '../../../packages/db/src/labels.ts'
import { DATA_TABLES, editLogOf } from '../../../packages/db/src/tables/index.ts'
import {
  filterOn,
  filterSummary,
  findLabels,
  LABEL_COLORS,
  LABEL_FILTER_MAX,
  LABEL_DESC_MAX,
  LABEL_IDS_MAX,
  LABEL_NAME_MAX,
  labelIdsOf,
  labelParam,
  labelsOfRow,
  matchLabels,
  moveId,
  nameProblem,
  nextColor,
  NO_FILTER,
  normalizeName,
  parseLabelParam,
  pickerNeeded,
  splitChips,
  toggleLabel,
  toggleNone,
  toLabel,
  type Label,
} from '../src/entities/label/model/types'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (v: unknown) => {
  toBe: (x: unknown) => void
  toEqual: (x: unknown) => void
  toThrow: (x?: unknown) => void
  toContain: (x: unknown) => void
  rejects: { toThrow: (x?: unknown) => Promise<void>; toMatchObject: (x: unknown) => Promise<void> }
  toMatchObject: (x: unknown) => void
}

// 서버가 던지는 EditError의 상태 번호
const statusOf = (fn: () => unknown): number | null => {
  try {
    fn()
    return null
  } catch (e) {
    return (e as { status?: number }).status ?? -1
  }
}
const statusOfAsync = async (p: Promise<unknown>): Promise<number | null> => {
  try {
    await p
    return null
  } catch (e) {
    return (e as { status?: number }).status ?? -1
  }
}

// 가짜 트랜잭션: select(…).from(…)[.where(…)] 을 부를 때마다 차례대로 답을 꺼낸다
function fakeTx(...answers: unknown[][]) {
  const queue = [...answers]
  const calls: string[] = []
  const take = () => Promise.resolve(queue.shift() ?? [])
  const tx = {
    select: () => ({
      from: () => {
        const p = take()
        return Object.assign(p, {
          where: () => {
            calls.push('where')
            return p
          },
        })
      },
    }),
  }
  return { tx: tx as never, calls }
}

const others = [
  { id: 1, name: 'Tools', nameKey: 'tools', color: 'gray', deletedAt: null },
  { id: 2, name: '나중에', nameKey: '나중에', color: 'brown', deletedAt: '2026-11-27T00:00:00Z' },
]

describe('같게 보는 규칙 — 화면 · 서버 · 키워드가 같다', () => {
  it('normalizeName = normalizeTerm', () => {
    for (const s of ['  Tools ', 'ＴＯＯＬＳ', 'a   b', '신경 과학', 'DMN'])
      expect([serverNormalize(s), normalizeName(s)]).toEqual([normalizeTerm(s), normalizeTerm(s)])
  })
  it('색 열 개 · 길이 상수가 화면과 서버에서 같다', () => {
    expect([...LABEL_COLORS]).toEqual([...SERVER_COLORS])
    expect(LABEL_COLORS.length).toBe(10)
    expect([LABEL_NAME_MAX, LABEL_DESC_MAX, LABEL_IDS_MAX]).toEqual([SERVER_NAME_MAX, SERVER_DESC_MAX, SERVER_IDS_MAX])
  })
  it('새 색: 안 쓴 색 가운데 팔레트 차례 첫째, 다 쓰였으면 회색 (화면 = 서버)', () => {
    expect(serverNextColor([])).toBe('gray')
    expect(serverNextColor(['gray', 'brown'])).toBe('red')
    expect(serverNextColor([...SERVER_COLORS])).toBe('gray')
    expect(nextColor(['gray', 'brown'])).toBe(serverNextColor(['gray', 'brown']))
  })
})

describe('labelRules — 이름 · 색 · 설명 (checkLabelValues)', () => {
  it('빈 이름 · 공백만 · 이름 없는 새 줄 → 400', () => {
    expect(statusOf(() => checkLabelValues({ name: '' }, null, others))).toBe(400)
    expect(statusOf(() => checkLabelValues({ name: '   ' }, null, others))).toBe(400)
    expect(statusOf(() => checkLabelValues({ color: 'red' }, null, others))).toBe(400)
  })
  it('50자 됨 · 51자 → 400', () => {
    expect(statusOf(() => checkLabelValues({ name: 'ㄱ'.repeat(50) }, null, []))).toBe(null)
    expect(statusOf(() => checkLabelValues({ name: 'ㄱ'.repeat(51) }, null, []))).toBe(400)
  })
  it('같은 이름 (대소문자 · 빈칸 · 전각) → 409', () => {
    for (const name of ['Tools', 'tools ', 'ＴＯＯＬＳ', '  TOOLS']) expect(statusOf(() => checkLabelValues({ name }, null, others))).toBe(409)
  })
  it('휴지통 레이블과 같은 이름도 409 + "휴지통에 있다"', () => {
    expect(statusOf(() => checkLabelValues({ name: '나중에 ' }, null, others))).toBe(409)
    expect(labelClashMessage(others[1])).toContain('휴지통에 있다')
    expect(labelClashMessage(others[0])).toBe('같은 이름의 레이블이 이미 있다: 「Tools」 (대소문자 · 빈칸 · 전각 차이는 같게 본다)')
  })
  it('이름을 다듬고 nameKey는 서버가 쓴다 (화면 값 · position은 버림)', () => {
    const out = checkLabelValues({ name: '  신경   과학 ', nameKey: 'x', position: 9, color: 'teal' }, null, others)
    expect(out).toEqual({ name: '신경   과학', nameKey: '신경 과학', color: 'teal' })
  })
  it('색: 열 개 밖 → 400, 새 줄에 색이 없거나 비면 서버가 고름 (살아 있는 줄만 셈)', () => {
    expect(statusOf(() => checkLabelValues({ name: 'A', color: '#ff0000' }, null, others))).toBe(400)
    expect(checkLabelValues({ name: 'A' }, null, others).color).toBe('brown') // 휴지통의 brown은 셈 밖 → gray 다음 brown
    expect(checkLabelValues({ name: 'A', color: '' }, null, others).color).toBe('brown')
    expect(statusOf(() => checkLabelValues({ color: '' }, { id: 1 }, others))).toBe(400) // 고칠 때 빈 색은 거절
  })
  it('설명 200자 됨 · 201자 → 400, 앞뒤 빈칸 지움', () => {
    expect(checkLabelValues({ description: ` ${'a'.repeat(200)} ` }, { id: 1 }, []).description).toBe('a'.repeat(200))
    expect(statusOf(() => checkLabelValues({ description: 'a'.repeat(201) }, { id: 1 }, []))).toBe(400)
  })
  it('고칠 때 자기 이름은 겹침이 아니다 (labelRules가 자기 줄을 뺀다)', async () => {
    const { tx } = fakeTx(others)
    const out = await labelRules(tx, { name: 'TOOLS' }, { id: 1 })
    expect(out).toEqual({ name: 'TOOLS', nameKey: 'tools' })
  })
  it('새 줄의 position = 끝 (최대 + 1)', async () => {
    const { tx } = fakeTx(others, [{ last: 3 }])
    expect((await labelRules(tx, { name: '도구' }, null)).position).toBe(4)
    const { tx: empty } = fakeTx([], [{ last: null }])
    expect((await labelRules(empty, { name: '도구' }, null)).position).toBe(0)
  })
})

describe('labelIdsRule — 키워드 · 링크의 labelIds', () => {
  it('글자로 와도 수로 · 겹침 빼고 작은 수부터', () => {
    expect(parseLabelIds(['3', 1, '3', 2])).toEqual([1, 2, 3])
    expect(parseLabelIds(['3', 1, '3', 2], true)).toEqual([3, 1, 2]) // 책은 붙인 차례대로
    expect(parseLabelIds([])).toEqual([])
    expect(parseLabelIds('')).toEqual([])
  })
  it('정수가 아니거나 0 · 음수 · DB의 수보다 큼 · 목록이 아님 → 400', () => {
    expect(parseLabelIds([2_147_483_647])).toEqual([2_147_483_647])
    for (const bad of [['a'], [1.5], [0], [-1], [2_147_483_648], ['99999999999'], 'x', [null]]) expect(statusOf(() => parseLabelIds(bad))).toBe(400)
  })
  it('20개 됨 · 21개 → 400', () => {
    expect(parseLabelIds(Array.from({ length: 20 }, (_, i) => i + 1)).length).toBe(20)
    expect(statusOf(() => parseLabelIds(Array.from({ length: 21 }, (_, i) => i + 1)))).toBe(400)
  })
  it('없는 id → 400 · 새로 더하는 휴지통 레이블 → 400', () => {
    const known = [
      { id: 1, deletedAt: null },
      { id: 2, deletedAt: '2026-11-27T00:00:00Z' },
    ]
    expect(statusOf(() => checkLabelIds([1, 7], [], known))).toBe(400)
    expect(statusOf(() => checkLabelIds([1, 2], [1], known))).toBe(400)
  })
  it('휴지통 레이블 id가 이미 붙어 있었으면 그대로 둔다', () => {
    const known = [
      { id: 1, deletedAt: null },
      { id: 2, deletedAt: '2026-11-27T00:00:00Z' },
    ]
    expect(checkLabelIds([1, 2], [2], known)).toEqual([1, 2])
  })
  it('labelIds가 없으면 건드리지 않는다 (다른 칸만 고쳐도 붙은 자리 · 휴지통 레이블 id가 남는다)', async () => {
    const { tx, calls } = fakeTx()
    expect(await labelIdsRule(tx, { note: 'x' }, { id: 5, labelIds: [2] })).toEqual({ note: 'x' })
    expect(calls.length).toBe(0)
  })
  it('키워드 규칙에 이어 붙어 있다 (TABLE_RULES — 고치기 PATCH { labelIds })', async () => {
    const { tx } = fakeTx([
      { id: 1, scope: 'words', deletedAt: null },
      { id: 2, scope: 'words', deletedAt: '2026-11-27T00:00:00Z' },
    ])
    expect(await TABLE_RULES['portal.keywords'](tx, { labelIds: ['2', '1'] }, { id: 9, term: 'DMN', labelIds: [2] })).toEqual({ labelIds: [1, 2] })
    const { tx: tx2 } = fakeTx([{ id: 2, scope: 'words', deletedAt: '2026-11-27T00:00:00Z' }])
    expect(await statusOfAsync(TABLE_RULES['portal.links'](tx2, { labelIds: [2] }, { id: 3, labelIds: [] }))).toBe(400)
  })
  it('레이블 표에도 규칙 · 고친 기록은 portal.edits · 데이터 길의 표', () => {
    expect(typeof TABLE_RULES['portal.labels']).toBe('function')
    expect(editLogOf('portal.labels')).toBe(editLogOf('portal.keywords'))
    expect('portal.labels' in DATA_TABLES).toBe(true)
  })
})

describe('order — 차례를 한 번에 (planOrder)', () => {
  const alive = [
    { id: 1, position: 0 },
    { id: 2, position: 1 },
    { id: 3, position: 2 },
  ]
  it('바뀐 줄만 (전 · 후)', () => {
    expect(planOrder({ ids: [2, 1, 3] }, alive)).toEqual([
      { id: 2, before: 1, after: 0 },
      { id: 1, before: 0, after: 1 },
    ])
    expect(planOrder({ ids: [1, 2, 3] }, alive)).toEqual([])
    expect(planOrder({ ids: ['3', '2', '1'] }, alive).length).toBe(2)
  })
  it('빠짐 · 남음(휴지통 · 없는 id) · 겹침 · 모양 틀림 → 400', () => {
    for (const bad of [{ ids: [1, 2] }, { ids: [1, 2, 3, 4] }, { ids: [1, 1, 2] }, { ids: [1, 2, 'x'] }, { ids: 'x' }, null, [1, 2, 3]]) expect(statusOf(() => planOrder(bad, alive))).toBe(400)
  })
})

describe('usage — 붙은 수 (countUsage)', () => {
  it('키워드 · 링크를 따로 · 한 줄에 같은 id가 두 번이어도 한 번 · 휴지통 레이블 id도 센다', () => {
    expect(countUsage([[1, 2], [1], [], [1, 1]], [[2], [9]])).toEqual({ '1': { keywords: 3, links: 0 }, '2': { keywords: 1, links: 1 }, '9': { keywords: 0, links: 1 } })
    expect(countUsage([], [])).toEqual({})
    expect(countUsage([[1]], [], { library: [[1], [1, 2]] })).toEqual({ '1': { keywords: 1, links: 0, library: 2 }, '2': { keywords: 0, links: 0, library: 1 } })
  })
})

describe('데이터 길 · 휴지통에 레이블을 태움', () => {
  it('쓸 수 있는 칸 = 페이지 스키마 칸 + CODE_FIELDS (position은 order 끝점만)', () => {
    const { pages } = loadPages()
    expect([...writableFields(pages, 'portal.labels')].sort()).toEqual(['color', 'description', 'name', 'scope'])
    expect(CODE_FIELDS['portal.labels']).toEqual(['name', 'color', 'description', 'scope'])
    expect(writableFields(pages, 'portal.keywords').has('labelIds')).toBe(true)
  })
  it('휴지통 페이지 모양이 페이지 스키마 검사를 지나고, 페르소나는 비어 휴지통 화면이 페르소나 글을 건너뛴다', () => {
    expect(checkPageSchema(LABELS_TRASH_PAGE, 'labels')).toEqual([])
    expect(LABELS_TRASH_PAGE.persona).toBe('')
    expect(LABELS_TRASH_PAGE.title).toBe('레이블')
  })
  it('표 · 칸이 아직 없음(42P01 · 42703, cause로 감싸여도)만 조용히', () => {
    expect(isMissingRelation({ code: '42P01' })).toBe(true)
    expect(isMissingRelation({ cause: { code: '42703' } })).toBe(true)
    expect(isMissingRelation({ code: '23505' })).toBe(false)
    expect(isMissingRelation(new Error('x'))).toBe(false)
  })
})

describe('페이지 스키마 — 키워드의 레이블 칸 · options.order', () => {
  it('schema 파일들이 모두 맞고, 키워드에 labelIds checkbox-group (portal.labels, 차례 position)', () => {
    const { pages, errors } = loadPages()
    expect(errors).toEqual([])
    const cell = pages.find((p) => p.id === 'ceo.keywords')!.cells.find((c) => c.key === 'labelIds')
    expect(cell).toEqual({ key: 'labelIds', label: '레이블', type: 'checkbox-group', options: { from: 'portal.labels', value: 'id', label: 'name', order: ['position'], only: { scope: 'words' } } })
    const book = pages.find((p) => p.id === 'writer.library')!.cells.find((c) => c.key === 'labelIds')
    expect([book!.label, (book!.options as { only?: unknown }).only]).toEqual(['책 레이블', { scope: 'books' }])
  })
  it('options.order가 글자 목록이 아니면 거절', () => {
    const page = (order: unknown) => ({ id: 'x', persona: 'ceo', route: 'x', title: 'x', view: 'list', source: { table: 'portal.keywords' }, cells: [{ key: 'labelIds', label: 'L', type: 'checkbox-group', options: { from: 'portal.labels', value: 'id', label: 'name', order } }] })
    expect(checkPageSchema(page(['position']), 'x')).toEqual([])
    expect(checkPageSchema(page('position'), 'x').length).toBe(1)
    expect(checkPageSchema(page([1]), 'x').length).toBe(1)
  })
  it('options.only가 { 필드: 글 }이 아니면 거절', () => {
    const page = (only: unknown) => ({ id: 'x', persona: 'ceo', route: 'x', title: 'x', view: 'list', source: { table: 'portal.keywords' }, cells: [{ key: 'labelIds', label: 'L', type: 'checkbox-group', options: { from: 'portal.labels', value: 'id', label: 'name', only } }] })
    expect([{ scope: 'words' }, 'words', ['words'], { scope: 1 }].map((only) => checkPageSchema(page(only), 'x').length)).toEqual([0, 1, 1, 1])
  })
  it('링크 화면(걸음 4)에도 키워드와 같은 레이블 칸 — 이름 칸 label과 따로, 쓸 수 있는 칸에 labelIds', () => {
    const { pages } = loadPages()
    const links = pages.find((p) => p.id === 'ceo.links')!
    const kwCell = pages.find((p) => p.id === 'ceo.keywords')!.cells.find((c) => c.key === 'labelIds')
    expect(links.cells.find((c) => c.key === 'labelIds')).toEqual(kwCell)
    expect(links.cells.find((c) => c.key === 'label')!.label).toBe('이름')
    expect(writableFields(pages, 'portal.links').has('labelIds')).toBe(true)
    expect(writableFields(pages, 'portal.links').has('label')).toBe(true)
  })
})

describe('토큰 — 색 열 개 × 바탕 · 글자 · 테두리', () => {
  it('tokens.css에 --label-<색>-bg · -fg · -line 30개, 모두 밝은 · 어두운 짝', () => {
    const css = readFileSync(new URL('../../../packages/shell/src/tokens.css', import.meta.url), 'utf8') // 토큰은 @madeleine/shell (이슈 #100 걸음 1)
    const found = [...css.matchAll(/--label-([a-z]+)-(bg|fg|line):\s*light-dark\(#[0-9a-f]{6}, #[0-9a-f]{6}\)/g)].map((m) => `${m[1]}-${m[2]}`)
    expect(found.length).toBe(30)
    for (const c of LABEL_COLORS) for (const k of ['bg', 'fg', 'line']) expect(found).toContain(`${c}-${k}`)
  })
})

// ── 화면 ──

const L = (id: number, name: string, position: number, color: Label['color'] = 'gray'): Label => ({ id, name, color, description: '', position })
const labels = [L(3, '신경과학', 0, 'purple'), L(1, '도구', 1, 'blue'), L(2, '읽을거리', 2, 'green'), L(4, '회사', 3)]
const alive = new Set(labels.map((l) => l.id))

describe('거르기 (matchLabels) — 모두 가진 줄 · 레이블 없음', () => {
  it('하나 · 둘(그리고)', () => {
    expect(matchLabels([3, 2], { ids: [3], none: false }, alive)).toBe(true)
    expect(matchLabels([3, 2], { ids: [3, 2], none: false }, alive)).toBe(true)
    expect(matchLabels([3], { ids: [3, 2], none: false }, alive)).toBe(false)
  })
  it('레이블 없음: 살아 있는 레이블이 하나도 없는 줄 (휴지통 레이블만 붙은 줄도 "없음")', () => {
    expect(matchLabels([], { ids: [], none: true }, alive)).toBe(true)
    expect(matchLabels([99], { ids: [], none: true }, alive)).toBe(true)
    expect(matchLabels([1], { ids: [], none: true }, alive)).toBe(false)
  })
  it('거르지 않으면 모두', () => {
    expect(matchLabels([], NO_FILTER, alive)).toBe(true)
    expect(filterOn(NO_FILTER)).toBe(false)
  })
  it('단추: 켜고 끔 · "레이블 없음"을 켜면 다른 것이 꺼지고, 다른 것을 켜면 "없음"이 꺼진다', () => {
    const a = toggleLabel(NO_FILTER, 3)
    expect(a).toEqual({ ids: [3], none: false })
    expect(toggleLabel(a, 2)).toEqual({ ids: [3, 2], none: false })
    expect(toggleLabel(a, 3)).toEqual({ ids: [], none: false })
    const n = toggleNone(a)
    expect(n).toEqual({ ids: [], none: true })
    expect(toggleLabel(n, 1)).toEqual({ ids: [1], none: false })
  })
})

describe('주소 ?labels=', () => {
  it('읽기: 수 목록 · none · 휴지통 · 없는 id · 글자는 조용히 뺌', () => {
    expect(parseLabelParam('1,3', alive)).toEqual({ ids: [1, 3], none: false })
    expect(parseLabelParam('none', alive)).toEqual({ ids: [], none: true })
    expect(parseLabelParam('1,99,x,1, 2', alive)).toEqual({ ids: [1, 2], none: false })
    expect(parseLabelParam(null, alive)).toEqual(NO_FILTER)
    expect(parseLabelParam('', alive)).toEqual(NO_FILTER)
  })
  it('쓰기: 거르지 않으면 null (주소에서 뺌) · 되읽으면 같다', () => {
    expect(labelParam(NO_FILTER)).toBe(null)
    expect(labelParam({ ids: [], none: true })).toBe('none')
    expect(labelParam({ ids: [3, 1], none: false })).toBe('3,1')
    for (const f of [{ ids: [3, 1], none: false }, { ids: [], none: true }]) expect(parseLabelParam(labelParam(f), alive)).toEqual(f)
  })
})

describe('거르기 줄의 모양 — 열둘까지 단추, 넘으면 고르기 상자 (정한 것 6)', () => {
  it('열둘은 단추 · 열셋부터 상자', () => {
    expect(LABEL_FILTER_MAX).toBe(12)
    expect(pickerNeeded(0)).toBe(false)
    expect(pickerNeeded(12)).toBe(false)
    expect(pickerNeeded(13)).toBe(true)
  })
  it('상자의 찾기: 이름에 들어 있음 · 대소문자 · 빈칸 · 전각을 같게 · 차례 그대로 · 빈 말이면 모두', () => {
    const many = [...labels, L(5, 'Read Later', 4), L(6, 'ＴＯＯＬＳ', 5)]
    expect(findLabels(many, '').map((l) => l.id)).toEqual([3, 1, 2, 4, 5, 6])
    expect(findLabels(many, '  ').length).toBe(6)
    expect(findLabels(many, '읽을').map((l) => l.name)).toEqual(['읽을거리'])
    expect(findLabels(many, 'read  LATER').map((l) => l.id)).toEqual([5])
    expect(findLabels(many, 'tools').map((l) => l.id)).toEqual([6])
    expect(findLabels(many, '없는 말')).toEqual([])
  })
})

describe('셈 글', () => {
  it('하나 · 둘 · 없음', () => {
    expect(filterSummary({ ids: [3], none: false }, labels, 6, 18)).toBe('「신경과학」 — 6 / 18')
    expect(filterSummary({ ids: [3, 2], none: false }, labels, 4, 18)).toBe('「신경과학」 + 「읽을거리」 모두 가진 것 — 4 / 18')
    expect(filterSummary({ ids: [], none: true }, labels, 2, 18)).toBe('레이블 없는 것 — 2 / 18')
  })
})

describe('칩 — 둘까지 + "+N", 차례는 설정의 차례', () => {
  it('줄의 저장 차례가 아니라 레이블 차례 · 휴지통(없는) id는 그리지 않음', () => {
    expect(labelsOfRow([4, 2, 3, 99], labels).map((l) => l.name)).toEqual(['신경과학', '읽을거리', '회사'])
  })
  it('둘 + 나머지', () => {
    const { shown, rest } = splitChips(labelsOfRow([4, 2, 3, 1], labels))
    expect(shown.map((l) => l.name)).toEqual(['신경과학', '도구'])
    expect(rest.map((l) => l.name)).toEqual(['읽을거리', '회사'])
    expect(splitChips([L(1, 'a', 0)]).rest).toEqual([])
  })
  it('받아 온 줄 → 레이블 (모르는 색은 회색) · labelIds는 글자로 와도 수', () => {
    expect(toLabel({ id: '5', name: 'x', color: '#fff', description: null, position: '2' })).toEqual({ id: 5, name: 'x', color: 'gray', description: '', position: 2 })
    expect(labelIdsOf(['1', 2, 'x', 0])).toEqual([1, 2])
    expect(labelIdsOf(undefined)).toEqual([])
  })
})

describe('설정 폼 · 차례', () => {
  it('이름 문제: 빈 이름 · 51자 · 같은 이름 (자기 자신은 아님)', () => {
    expect(nameProblem(' ', null, labels)).toBe('이름을 적는다')
    expect(nameProblem('ㄱ'.repeat(51), null, labels)).toBe('이름은 50자까지 (지금 51자)')
    expect(nameProblem('도구 ', null, labels)).toBe('같은 이름의 레이블이 이미 있다: 「도구」 (대소문자 · 빈칸 · 전각 차이는 같게 본다)')
    expect(nameProblem('도구', 1, labels)).toBe(null)
  })
  it('↑↓: 이웃과 자리 바꿈, 끝을 넘으면 null', () => {
    expect(moveId([3, 1, 2], 1, -1)).toEqual([1, 3, 2])
    expect(moveId([3, 1, 2], 1, 1)).toEqual([3, 2, 1])
    expect(moveId([3, 1, 2], 0, -1)).toBe(null)
    expect(moveId([3, 1, 2], 2, 1)).toBe(null)
  })
})
