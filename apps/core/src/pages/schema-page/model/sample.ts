import { goOf } from '@madeleine/db/home'
import type { HomeBox, HomeCard, HomeView } from '@schemas/home-cards'
import type { HomeRow } from '@/widgets/persona-home'

// 예시로 채운 홈 (docs/plan/plan-first-run.md 7절): 보여 주기만 한다. 예시의 자료는 이 파일 하나에 있고 DB · 홈 카드 파일 · 브라우저 어디에도 쓰지 않는다.
// 모두 지어낸 것이다. 주소는 설명에 쓰라고 비워 둔 example 이름만, 사람 이름은 넣지 않는다
type Row = { text: string; label?: string; url?: string; meta?: string[] }
type Sample = { title: string; table: string; box: HomeBox; rows: Row[] }

const SAMPLES: Record<string, Record<string, Sample>> = {
  ceo: {
    links: {
      title: '최근 저장한 링크',
      table: 'portal.links',
      box: [6, 0, 6, 6],
      rows: [
        { text: '작은 가게의 첫 장부', url: 'https://example.com/first-ledger', meta: ['돈'] },
        { text: '포장 상자 크기 견주기', url: 'https://example.org/boxes', meta: ['배송'] },
        { text: '가을 장터 신청서', url: 'https://example.net/autumn-market', meta: ['할 일'] },
      ],
    },
    keywords: {
      title: '최근 고친 키워드',
      table: 'portal.keywords',
      box: [0, 6, 12, 3],
      rows: [
        { text: '포장 상자', meta: ['링크 2'] },
        { text: '가을 장터', meta: ['링크 1'] },
      ],
    },
  },
  writer: {
    books: { title: '붙든 책', table: 'writer.books', box: [6, 0, 6, 3], rows: [{ text: '유리병 속의 항구', meta: ['쓰는 중', '글 12'] }] },
    published: {
      title: '최근 발행',
      table: 'writer.posts',
      box: [6, 3, 6, 3],
      rows: [
        { label: '3', text: '물때를 읽는 법', meta: ['유리병 속의 항구'] },
        { label: '2', text: '등대 없는 밤', meta: ['유리병 속의 항구'] },
      ],
    },
    links: {
      title: '최근 저장한 링크',
      table: 'portal.links',
      box: [0, 6, 12, 3],
      rows: [
        { text: '옛 항구의 지도', url: 'https://example.com/old-harbor', meta: ['자료'] },
        { text: '유리 부는 과정', url: 'https://example.org/glass', meta: ['자료'] },
      ],
    },
  },
  parent: {
    meals: {
      title: '오늘 식단',
      table: 'parent.meals',
      box: [6, 0, 6, 3],
      rows: [
        { label: '아침', text: '달걀말이와 밥', meta: ['모두'] },
        { label: '저녁', text: '버섯전골', meta: ['모두'] },
      ],
    },
    shopping: {
      title: '살 것',
      table: 'parent.shopping',
      box: [6, 3, 6, 3],
      rows: [
        { text: '버섯', meta: ['2봉'] },
        { text: '두부', meta: ['1모'] },
      ],
    },
  },
}

export const hasSample = (persona: string) => Object.hasOwn(SAMPLES, persona)

// 갈 화면(activity)을 적지 않는다 → 머리가 눌리지 않는다
export function sampleView(persona: string): HomeView {
  const cards = Object.entries(SAMPLES[persona])
  const sections = cards.map(([id, { title, table }]): HomeCard => ({ id, title, weight: 'normal', empty: '', source: { kind: 'table', ref: '예시', table, row: { text: 'id' } } }))
  return { id: `${persona}.sample`, persona, route: '', title: '오늘', view: 'home', sections, layout: { memo: [0, 0, 6, 6], ...Object.fromEntries(cards.map(([id, c]) => [id, c.box])) } }
}
export const sampleRows = (persona: string, card: string): HomeRow[] =>
  (SAMPLES[persona]?.[card]?.rows ?? []).map(({ text, label, url, meta = [] }, i) => ({ id: i + 1, text, meta, ...(label && { label }), ...(url && { go: goOf({ id: i + 1, url, origin: 'hand', deletedAt: null }) }) }))
