// 컨베이어 목록의 셈 시험 (docs/plan/plan-conveyor-list.md 11-1절 정한 것, 걸음 1 키워드). 돌리는 길은 paging.test.ts와 같다
import { byHost, linkRows, placeOf } from '../src/entities/keyword/model/link-list'
import type { Link } from '../src/entities/keyword/model/types'
import { bandText, holdOnClick, move, pageOf, pickText, rotate, topOf } from '../src/widgets/schema-views/paging'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void }

const IDS = Array.from({ length: 45 }, (_, i) => i + 1)
const order = (items: number[], top: number) => {
  const c = rotate(items, top)
  return [c.ahead.map((r) => r.item), c.passed.map((r) => r.item)]
}

describe('돌림', () => {
  it('고른 줄부터 쪽 끝까지, 그 뒤에 쪽 처음부터 고른 줄 앞까지', () => {
    expect(order([1, 2, 3, 4, 5], 2)).toEqual([[3, 4, 5], [1, 2]])
    expect(rotate([1, 2, 3, 4, 5], 2).passed[0].inPage).toBe(0) // 쪽의 처음 표시를 다는 줄
    expect(rotate([1, 2, 3, 4, 5], 2).ahead[0].inPage).toBe(2)
  })
  it('처음이면 돌지 않고, 끝이면 지나온 줄이 쪽 전부 빼기 하나', () => {
    expect(order([1, 2, 3], 0)).toEqual([[1, 2, 3], []])
    expect(order([1, 2, 3], 2)).toEqual([[3], [1, 2]])
  })
  it('끝을 넘는 자리는 안으로 · 빈 쪽', () => {
    expect(order([1, 2, 3], 9)).toEqual([[3], [1, 2]])
    expect(order([1, 2, 3], -4)).toEqual([[1, 2, 3], []])
    expect(order([], 3)).toEqual([[], []])
  })
  it('줄 수는 늘 쪽의 줄 수 (칸이 늘 참)', () => {
    const page = pageOf(IDS, 1, 30).items
    for (const top of [0, 11, 29]) {
      const c = rotate(page, top)
      expect(c.ahead.length + c.passed.length).toBe(30)
    }
  })
})

describe('키 하나가 갈 곳', () => {
  it('쪽 안에서는 한 줄씩', () => {
    expect(move('down', 4, 30, 1, 2)).toEqual({ page: 1, index: 5 })
    expect(move('up', 4, 30, 1, 2)).toEqual({ page: 1, index: 3 })
  })
  it('쪽 끝에서 ↓ → 다음 쪽 첫 줄, 쪽 처음에서 ↑ → 앞 쪽 마지막 줄', () => {
    expect(move('down', 29, 30, 1, 2)).toEqual({ page: 2, index: 0 })
    expect(move('up', 0, 15, 2, 2)).toEqual({ page: 1, index: 'last' })
  })
  it('마지막 쪽 끝 · 1쪽 처음에서는 그대로', () => {
    expect(move('down', 14, 15, 2, 2)).toEqual({ page: 2, index: 14 })
    expect(move('up', 0, 30, 1, 2)).toEqual({ page: 1, index: 0 })
    expect(move('down', 0, 1, 1, 1)).toEqual({ page: 1, index: 0 })
  })
  it('PageDown · PageUp = 다음 · 앞 쪽 첫 줄, 끝에서는 그대로', () => {
    expect(move('pageDown', 12, 30, 1, 2)).toEqual({ page: 2, index: 0 })
    expect(move('pageDown', 3, 15, 2, 2)).toEqual({ page: 2, index: 3 })
    expect(move('pageUp', 3, 15, 2, 2)).toEqual({ page: 1, index: 0 })
    expect(move('pageUp', 3, 30, 1, 2)).toEqual({ page: 1, index: 3 })
  })
  it('Home · End = 이 쪽의 처음 · 끝', () => {
    expect(move('home', 12, 30, 1, 2)).toEqual({ page: 1, index: 0 })
    expect(move('end', 12, 30, 1, 2)).toEqual({ page: 1, index: 29 })
  })
  it('1쪽의 새 줄까지 31줄이어도 쪽 끝은 31째', () => {
    expect(move('down', 29, 31, 1, 2)).toEqual({ page: 1, index: 30 })
    expect(move('down', 30, 31, 1, 2)).toEqual({ page: 2, index: 0 })
  })
  it('↓ 서른 번이면 2쪽 첫 줄 (1번에서 시작)', () => {
    let at = { page: 1, index: 0 as number | 'last' }
    for (let n = 0; n < 30; n++) at = move('down', at.index as number, 30, at.page, 2)
    expect(at).toEqual({ page: 2, index: 0 })
  })
})

describe('쪽 끝 띠', () => {
  it('다음 쪽 · 지나온 줄 수', () => {
    expect(bandText(pageOf(IDS, 1, 30), 11)).toBe('1쪽 끝 · ↓ 다음은 2쪽 31번부터 · 아래는 지나온 줄 11개')
    expect(bandText(pageOf(IDS, 1, 30), 0)).toBe('1쪽 끝 · ↓ 다음은 2쪽 31번부터')
  })
  it('마지막 쪽', () => {
    expect(bandText(pageOf(IDS, 2, 30), 2)).toBe('2쪽 끝 · ↓ 마지막 쪽 — 더 없음 · 아래는 지나온 줄 2개')
    expect(bandText(pageOf(IDS.slice(0, 6), 1, 30), 0)).toBe('1쪽 끝 · ↓ 마지막 쪽 — 더 없음')
  })
})

describe('누르기 — 그 자리에서 고르고 다음 키에 굴림', () => {
  const keys = ['1', '2', '3', '4', '5']
  it('누르면 누르기 전의 맨 위 줄이 남는다', () => {
    const held = holdOnClick(null, '1') // 맨 위가 1일 때 4를 누름
    expect(held).toBe('1')
    expect(topOf(keys, 3, held)).toBe(0) // 고른 줄은 4지만 맨 위는 1 그대로
  })
  it('이어 눌러도 처음 붙든 줄 그대로', () => {
    const held = holdOnClick(holdOnClick(null, '1'), '1')
    expect(holdOnClick(held, '4')).toBe('1')
  })
  it('다음 키에서 놓으면 고른 줄이 맨 위', () => {
    expect(topOf(keys, 4, null)).toBe(4)
  })
  it('붙든 줄이 이 쪽에 없으면 고른 줄', () => {
    expect(topOf(keys, 2, '99')).toBe(2)
  })
})

// 걸음 2 링크 (정한 것 10): 호스트 차례 그대로 돌리면 묶음이 쪼개진다 → 묶음 머리 없이 줄마다 호스트. 주소 · 이름은 지어낸 것
describe('링크 — 줄마다 호스트', () => {
  const HOSTS = ['docs.example.com', 'git.example.org', 'blog.example.net', 'news.example.io']
  const links: Link[] = Array.from({ length: 45 }, (_, i) => ({ id: i + 1, url: `https://${HOSTS[i % HOSTS.length]}/guide/page-${i + 1}`, label: `문서 ${i + 1}`, origin: 'hand', fetchedAt: null }))
  const all = byHost(linkRows(links, [], []), null)
  it('돌린 쪽의 모든 줄이 제 호스트를 진다 — 묶음이 쪼개져도', () => {
    const page = pageOf(all, 1, 30)
    const c = rotate(page.items, 17) // 한 호스트의 가운데에서 돌림
    const rows = [...c.ahead, ...c.passed].map((r) => r.item)
    expect(rows.length).toBe(30)
    expect(rows.every((r) => placeOf(r, 64).host === new URL(r.link.url).host)).toBe(true)
    // 첫 줄과 띠 아래 첫 줄(쪽의 처음)이 같은 호스트여도 둘 다 호스트를 적는다
    expect(placeOf(c.ahead[0].item, 64).host).toBe(c.ahead[0].item.host)
    expect(placeOf(c.passed[0].item, 64).host).toBe(c.passed[0].item.host)
  })
  it('경로는 줄인 경로, 첫 화면은 /', () => {
    expect(placeOf(all[0], 64)).toEqual({ host: all[0].host, path: new URL(all[0].link.url).pathname })
    const home = linkRows([{ id: 99, url: 'https://docs.example.com/', label: '', origin: 'hand', fetchedAt: null }], [], [])[0]
    expect(placeOf(home, 64)).toEqual({ host: 'docs.example.com', path: '/' })
  })
  it('주소가 비면 호스트 자리에 "호스트 없음" (묶음 머리와 같은 말)', () => {
    const bad = linkRows([{ id: 98, url: '', label: '', origin: 'hand', fetchedAt: null }], [], [])[0]
    expect(placeOf(bad, 64).host).toBe('호스트 없음')
  })
  it('쪽 끝에서 ↓ → 2쪽 31번 (링크도 같은 셈)', () => {
    expect(move('down', 29, pageOf(all, 1, 30).items.length, 1, pageOf(all, 1, 30).pages)).toEqual({ page: 2, index: 0 })
    expect(pageOf(all, 2, 30).from).toBe(31)
  })
})

describe('읽어 줄 글', () => {
  it('쪽 안 자리 · 쪽 · 전체 자리, 넘어가면 그 말', () => {
    expect(pickText('열쇠', 11, 30, 1, false, 11, 45)).toBe('열쇠 — 12 / 30, 1쪽. 전체 12 / 45')
    expect(pickText('그물', 0, 15, 2, true, 30, 45)).toBe('그물 — 1 / 15, 2쪽으로 넘어감. 전체 31 / 45')
  })
})
