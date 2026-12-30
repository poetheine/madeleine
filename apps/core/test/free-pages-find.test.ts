// 자유 페이지의 찾기와 바로가기 (이슈 #240 단위 5, docs/security/security-free-pages.md FP19 · FP20). 이름은 지어낸 것이다
import { describe, expect, it } from 'vitest'
import { bindContext, bindProblems } from '../../../packages/db/src/home-bind'
import { withGoes } from '../../../packages/db/src/home-links'
import { pageIdOf } from '../../../packages/db/src/home-pure'
import type { HomeCard, HomeView } from '../../../schemas/home-cards'
import type { HomeSection } from '../../../schemas/page-schema'
import { goToOf } from '../src/widgets/persona-home/model/decl'
import { coverMine } from '../src/widgets/persona-home/model/mine'
import { PAGE_TITLE, pageGo, withPage, type PageList } from '../src/widgets/persona-home/model/pages'
import { resultOf, type Sources } from '../src/widgets/global-search/model/rows'
import { pageScreens, type Screen } from '../src/widgets/global-search/model/screens'
import { docsOf } from '../src/widgets/global-search/model/useDocs'
import { rowsIn } from '../src/widgets/global-search/model/useFind'
import { vaultOf } from '../src/widgets/global-search/model/useVault'

const MARK = '표식이름'
const MINE = 'b-ccccccc1'
const OTHER = 'b-wwwwwww1'
const LIST: PageList = { status: 'ready', list: [{ id: MINE, owner: 'ceo', label: `${MARK} 하나` }, { id: OTHER, owner: 'writer', label: `${MARK} 남의 것` }], reload: () => undefined }
const NO_ANSWER: PageList = { status: 'error', list: [], reload: () => undefined }
const card = (to: string, title = PAGE_TITLE): HomeCard => ({ id: 'go', title, weight: 'normal', source: { kind: 'shortcut', ref: '내 카드', to }, empty: '', mine: true, go: { kind: 'screen', to } }) as HomeCard

describe('바로가기 (FP20)', () => {
  it('b/<id>는 꼴이 꼭 맞을 때만 받는다. 앞부분만 맞거나 상황의 id면 까닭이다', () => {
    const problems = (persona: string, to: string) => bindProblems({ id: 'go', title: '페이지', weight: 'normal', source: { kind: 'shortcut', ref: '내 카드', to }, empty: '' } as HomeSection, bindContext(persona, [], [], `${persona}.home`))
    expect(pageIdOf(`b/${MINE}`)).toBe(MINE)
    for (const persona of ['ceo', 'writer', 'p-aaaaaaaa']) expect(problems(persona, `b/${MINE}`)).toEqual([])
    for (const to of [`b/${MINE}/x`, 'b/../links', 'b/s-7f3k2a', `b/${MINE} `, `/b/${MINE}`, `b/${MINE.toUpperCase()}`, 'b/', `x/b/${MINE}`]) {
      expect([to, pageIdOf(to)]).toEqual([to, null])
      expect([to, problems('ceo', to).length]).toEqual([to, 1])
    }
  })
  it('상황의 홈에는 놓지 못한다', () => {
    const got = bindProblems({ id: 'go', title: '페이지', weight: 'normal', source: { kind: 'shortcut', ref: '내 카드', to: `b/${MINE}` }, empty: '' } as HomeSection, bindContext('s-aaaaaa', [], [], 's-aaaaaa.home'))
    expect(got.length).toBe(1)
  })
  it('서버는 이름을 모른다: 갈 곳에는 카드에 적힌 것만 있고 링크를 읽지 않는다', async () => {
    let read = 0
    const home = { id: 'ceo.home', persona: 'ceo', route: '', title: '홈', view: 'home', sections: [card(`b/${MINE}`)] } as unknown as HomeView
    const got = await withGoes(home, async () => (read++, []))
    expect([got.sections[0].go, got.sections[0].title, read]).toEqual([{ kind: 'screen', to: `b/${MINE}` }, PAGE_TITLE, 0])
  })
  it('화면이 목록에서 지금 이름을 얹는다. 손으로 지은 이름은 그대로다', () => {
    expect(withPage(card(`b/${MINE}`), 'ceo', LIST)).toMatchObject({ title: `${MARK} 하나`, go: { kind: 'screen', to: `b/${MINE}` } })
    expect(withPage(card(`b/${MINE}`, '내가 지은 이름'), 'ceo', LIST).title).toBe('내가 지은 이름')
    expect(withPage(card('links', '링크'), 'ceo', LIST)).toEqual(card('links', '링크'))
  })
  it('다른 주인의 것 · 없는 것은 열리지 않고 이름도 나오지 않는다. 목록을 못 읽으면 그렇게 말한다', () => {
    const [other, gone] = [withPage(card(`b/${OTHER}`), 'ceo', LIST), withPage(card('b-zzzzzzz1'.replace(/^/, 'b/')), 'ceo', LIST)]
    expect([other.go!.kind, JSON.stringify(other).includes(MARK)]).toEqual(['none', false])
    expect(gone.go).toEqual(other.go)
    expect(pageGo(`b/${MINE}`, 'ceo', NO_ANSWER)).toEqual({ kind: 'none', why: '페이지의 목록을 읽지 못했다' })
  })
  it('화면에서 고른 것도 같은 판정을 지난다', () => {
    const goTo = goToOf(() => ({ kind: 'none', why: '링크' }), (to) => pageGo(to, 'ceo', LIST))
    expect([goTo(`b/${MINE}`).kind, goTo(`b/${OTHER}`).kind, goTo('links').kind]).toEqual(['screen', 'none', 'screen'])
  })
  it('갈무리 보기: 이름도 갈 곳도 싣지 않는다', () => {
    const got = withPage(coverMine(card(`b/${MINE}`)), 'ceo', LIST)
    expect([got.title, got.go!.kind, JSON.stringify(got).includes(MINE)]).toEqual(['내 카드', 'none', false])
  })
})

describe('찾기 (FP19)', () => {
  const ceo = { id: 'ceo', label: 'CEO', base: '/cns/ceo' } as Parameters<typeof pageScreens>[1]
  const pages = pageScreens(LIST, ceo, `/cns/ceo/b/${MINE}`)
  const at = (text: string, more: Partial<Sources> = {}) => resultOf(text, false, { scoped: { keywords: [], links: [] }, screens: [], docs: null, board: '/cns/ceo/keywords', pages, ...more })
  const mine = (text: string, more?: Partial<Sources>) => at(text, more).rows.filter((r) => r.group === '내 페이지').map((r) => r.goal)
  it('지금 페르소나의 것만 이름으로 나오고 그 주소로 간다', () => {
    expect(mine(MARK)).toEqual([{ kind: 'route', to: `/cns/ceo/b/${MINE}` }])
    expect(mine('남의 것')).toEqual([])
    expect(pageScreens(LIST, null, '/')).toEqual([]) // 지금 페르소나를 아직 모른다
  })
  it('한 글자면 똑같은 것만. 붙여 넣은 주소에는 없다', () => {
    expect(mine('표')).toEqual([])
    expect(mine('https://example.com/x')).toEqual([])
  })
  it('키워드 · 링크를 못 읽어도 나온다. 페이지를 못 읽으면 말하고 나머지는 찾는다', () => {
    expect(mine(MARK, { scoped: null }).length).toBe(1)
    const bad = at('지어낸', { pages: [], pagesBad: true })
    expect([bad.say.includes('내 페이지의 목록을 읽지 못함'), bad.rows.length > 0]).toEqual([true, true])
  })
  it('화면으로 가는 모드(>)에도 있다. 이름 없이는 여덟까지', () => {
    const many: Screen[] = Array.from({ length: 12 }, (_, i) => ({ ...pages[0], key: `p${i}`, label: `지어낸 ${i}`, names: [`지어낸 ${i}`] }))
    expect(at(`>${MARK}`, { screens: pages }).rows.map((r) => r.goal)).toEqual([{ kind: 'route', to: `/cns/ceo/b/${MINE}` }])
    expect(at('>', { screens: many }).rows.length).toBe(8)
  })
})

describe('이상한 답에 멈추지 않는다 (이슈 #258)', () => {
  it('키워드 · 링크의 답이 목록이 아니면 못 읽은 것이고, 틀린 줄은 그 줄만 빠진다', () => {
    for (const answer of [{}, null, 'x', { rows: [] }]) expect(() => rowsIn(answer, () => true)).toThrow('답의 꼴이 다르다')
    expect(rowsIn<{ id: number }>([null, 1, { id: 'x' }, { id: 2 }], (r) => typeof r.id === 'number')).toEqual([{ id: 2 }])
  })
  it('문서 · 볼트의 답이 다른 꼴이면 못 찾은 것이 된다', () => {
    for (const answer of [{}, null, [], 'x', { hits: {} }, { hits: [null], total: { lines: 1, files: 1 } }]) {
      expect(docsOf(answer).state).toBe('error')
      expect(vaultOf(answer).state).toBe('error')
    }
    expect(docsOf({ hits: [], total: { lines: 0, files: 0 } }).state).toBe('ready')
    expect(vaultOf({ status: 'ready', note: '', hits: [], total: 0, approx: false, vaults: [] }).state).toBe('ready')
  })
})
