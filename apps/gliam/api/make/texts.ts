// 만드는 파일의 글 (docs/spec/spec-first-book.md, docs/security/security-first-book.md FB15). 예시 책은 모두 지어낸 것이고 원고 본문은 없다.
// 파일 이름 · 칸 이름은 여기 박은 것뿐이다. 사용자의 글(세트 이름)과 책 id는 앞머리에 큰따옴표로만 들어가고, 본문에는 넣지 않는다
import type { Files } from './files.ts'

export const MANIFEST_NAME = 'manifest.json'
export const SAMPLE_TITLE = '유리병 속의 항구' // 예시로 채운 홈의 책과 같은 이름 (apps/core/src/pages/schema-page/model/sample.ts)
export const SAMPLE_SET = '유리 항구 사람들'

type Value = string | number | string[]
const quoted = (v: Value) => (typeof v === 'number' ? String(v) : typeof v === 'string' ? JSON.stringify(v) : v.map((x) => `\n  - ${JSON.stringify(x)}`).join(''))
const note = (fields: Record<string, Value>, body: string) => `---\n${Object.entries(fields).map(([k, v]) => `${k}:${Array.isArray(v) ? '' : ' '}${quoted(v)}`).join('\n')}\n---\n\n${body}\n`

const json = (v: object) => `${JSON.stringify(v, null, 2)}\n`
const group = (title: string, slug: string, posts: object[]) => ({ title, kind: 'magazine', slug, url: null, include: true, posts })
// brunch에 날짜가 있으면 발행한 글이다
const post = (key: string, title: string, no: number, published?: string) => ({ key, title, ...(published && { brunch: { no, url: `https://example.com/harbor/${no}`, published, fileName: null, fixed: false } }), description: null })

export const emptyBook = (title: string): Files => new Map([[MANIFEST_NAME, json({ title, description: null, groups: [group('첫 묶음', 'first', [])] })]])

export const sampleBook = (): Files =>
  new Map([
    [
      MANIFEST_NAME,
      json({
        title: SAMPLE_TITLE,
        description: '지어낸 예시 책이다. 글마다 한 줄이고, 원고 본문은 들어 있지 않다',
        groups: [
          group('물가의 글', 'shore', [post('empty-bottle', '빈 병이 떠오는 아침', 1, '2026-03-02T09:00:00+09:00'), post('night-without-light', '등대 없는 밤', 2, '2026-03-09T09:00:00+09:00'), post('reading-tides', '물때를 읽는 법', 3, '2026-03-16T09:00:00+09:00')]),
          group('유리 공방', 'glass', [post('first-furnace', '첫 가마에 불을 넣다', 4), post('harbor-in-glass', '유리 속에 항구를 넣는 순서', 5)]),
        ],
      }),
    ],
  ])

const setNote = (title: string, bookId: string, more: Record<string, Value>) =>
  note({ type: 'set', title, books: [bookId], ...more }, '노트 하나가 카드 하나다. 앞머리의 칸을 고치면 화면이 바뀐다.\n\n- `type`은 character(인물) · place(장소) · scene(장면) · fact(사실) · source(자료)\n- 새 카드는 있는 노트를 베껴 이름과 칸을 바꾼다\n- `books`는 이 세트를 쓰는 책의 id')

export const emptySet = (title: string, bookId: string): Files =>
  new Map([
    ['세트.md', setNote(title, bookId, {})],
    ['인물/첫 인물.md', note({ type: 'character', name: '첫 인물', role: '여기에 하는 일을 적는다', look: '여기에 겉모습을 적는다' }, '본보기 노트다. 고쳐 쓰거나, 베껴서 다른 인물을 만든다.')],
    ['장소/첫 장소.md', note({ type: 'place', name: '첫 장소', look: '여기에 보이는 것을 적는다' }, '본보기 노트다. 고쳐 쓰거나, 베껴서 다른 장소를 만든다.')],
    ['장면/1 첫 장면.md', note({ type: 'scene', order: 1, title: '첫 장면', when: '여기에 때를 적는다', place: '[[첫 장소]]', present: ['[[첫 인물]]'] }, '본보기 노트다. `order`는 장면의 차례다.')],
  ])

export const sampleSet = (bookId: string): Files =>
  new Map([
    ['세트.md', setNote(SAMPLE_SET, bookId, { era: '지어낸 항구. 배는 사흘에 한 번 닿고, 공방의 가마는 밤에만 켠다', era_src: ['[[항구 수첩]]'] })],
    ['자료/항구 수첩.md', note({ type: 'source', kind: 'invented', title: '항구 수첩', where: '지어낸 자료' }, '지어낸 자료다.')],
    ['인물/노을.md', note({ type: 'character', name: '노을', role: '유리 공방의 견습', age: '스물하나', look: '소매에 유리 가루가 묻어 있다', voice: '묻기 전에 먼저 만져 본다', goal: '항구가 든 병을 끝까지 만든다', 'goal@2': '깨진 병을 배에 실어 보낸다', 'rel.물결': '배편을 부탁하는 사람' }, '지어낸 인물이다.')],
    ['인물/물결.md', note({ type: 'character', name: '물결', role: '사흘에 한 번 오는 배의 선장', age: '쉰', look: '주머니에 물때표를 넣고 다닌다', voice: '시간을 물때로 말한다', goal: '등대가 다시 켜지기를 기다린다', 'rel.노을': '짐을 맡기는 아이' }, '지어낸 인물이다.')],
    ['장소/유리 공방.md', note({ type: 'place', name: '유리 공방', look: '창가에 빈 병이 줄지어 있다', sound: '가마가 식는 소리' }, '지어낸 장소다.')],
    ['장면/1 병이 식는 밤.md', note({ type: 'scene', order: 1, title: '병이 식는 밤', when: '첫날 밤', place: '[[유리 공방]]', present: ['[[노을]]'] }, '지어낸 장면이다.')],
    ['장면/2 배가 닿은 아침.md', note({ type: 'scene', order: 2, title: '배가 닿은 아침', when: '사흘째 아침', place: '[[유리 공방]]', present: ['[[노을]]', '[[물결]]'] }, '지어낸 장면이다.')],
    ['사실/배 오는 날.md', note({ type: 'fact', since: 1, src: ['[[항구 수첩]]'], about: ['[[물결]]'] }, '배는 사흘에 한 번만 닿는다')],
    ['사실/깨진 병.md', note({ type: 'fact', knowers: ['[[노을]]@1', '[[물결]]@2'], src: ['[[항구 수첩]]'], about: ['[[유리 공방]]'] }, '항구가 든 병의 바닥에 금이 갔다')],
  ])
