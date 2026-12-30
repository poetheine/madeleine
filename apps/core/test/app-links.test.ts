// 링크로 앱 열기 시험 (#75, docs/security/security-app-links.md 7절 · 5-7절). 돌리는 길은 related.test.ts 머리 글과 같다
// 세 곳 — 서버 checkUrl(packages/db) · 고치기 칸 urlProblem · 그리기 safeHref — 이 같은 사례 표(app-links.cases.ts)를 돌려 같은 판정을 내는지 본다.
// 경로 · 볼트는 지어낸 것이다. 앱을 띄우지 않는다 (판정 · 글만)
import { EditError } from '../../../packages/db/src/edit-error.ts'
import { checkUrl } from '../../../packages/db/src/keywords.ts'
import { classifyLink, obsidianOpenHref } from '../../../packages/db/src/app-links.ts'
import { scopeTo, safeHref, vaultNoteHref } from '../src/entities/keyword/model/find'
import { urlProblem } from '../src/entities/keyword/model/link-edit'
import { byHost, linkRows, nameOf, shortPath } from '../src/entities/keyword/model/link-list'
import { hostOf, pathOf } from '../src/entities/keyword/model/match'
import type { Link } from '../src/entities/keyword/model/types'
import { resultOf } from '../src/widgets/global-search/model/rows'
import { LEAKY, LINK_CASES, TOGGLE_CASES, WITHOUT_SEARCH } from './app-links.cases'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void; toContain: (x: unknown) => void; not: { toContain: (x: unknown) => void } }

// 서버: 통과면 저장할 글, 거절이면 { status, reason }
function server(raw: string, enabled?: ReadonlySet<string>): { saved: string } | { status: number; reason: string } {
  try {
    return { saved: checkUrl(raw, enabled) }
  } catch (e) {
    if (e instanceof EditError) return { status: e.status, reason: e.message }
    throw e
  }
}

const byNo = new Map(LINK_CASES.map((c) => [c.no, c]))
const ch = (n: number) => String.fromCharCode(n) // 보이지 않는 글자는 숫자로

describe('서버가 저장하는 웹 주소', () => {
  it('보통 주소는 적은 그대로, 안에 줄바꿈이나 보이지 않는 글자가 있으면 브라우저가 읽은 주소로', () => {
    expect(server(' HTTPS://Example.com/가 나 ')).toEqual({ saved: 'HTTPS://Example.com/가 나' })
    expect(server('https://example.com/a\nb\tc')).toEqual({ saved: 'https://example.com/abc' })
    expect(server(`https://example.com/a${ch(0x202e)}b`)).toEqual({ saved: 'https://example.com/a%E2%80%AEb' })
    expect(server(`https://example.com/${ch(0x202e).repeat(300)}`)).toEqual({ status: 400, reason: '주소는 2000자까지' })
  })
})

describe('사례 표 52줄 — 세 곳이 같은 판정', () => {
  it('표는 52줄 (통과 13 · 거절 39)', () => {
    expect(LINK_CASES.length).toBe(52)
    expect(LINK_CASES.filter((c) => c.expect !== 'blocked').length).toBe(13)
    expect(LINK_CASES.filter((c) => c.expect === 'blocked').length).toBe(39)
  })
  for (const c of LINK_CASES)
    for (const [i, raw] of c.inputs.entries())
      it(`${c.no}${c.inputs.length > 1 ? `-${i + 1}` : ''} ${c.expect === 'blocked' ? '거절' : '통과'} — ${c.why}`, () => {
        const verdict = classifyLink(raw)
        const s = server(raw)
        const problem = urlProblem(raw)
        const href = safeHref(raw)
        expect(verdict.kind).toBe(c.expect)
        if (c.expect === 'blocked') {
          // 서버 400 · 고치기 칸 · 판정 함수가 같은 까닭, 그리기는 링크 없음
          const reason = verdict.kind === 'blocked' ? verdict.reason : ''
          expect(s).toEqual({ status: 400, reason })
          expect(problem).toBe(reason)
          expect(href).toBe(null)
          for (const leak of LEAKY) expect(reason).not.toContain(leak)
        } else {
          // 저장 · 그리기가 같은 다시 짠 주소 (웹은 지금처럼 다듬은 글을 저장)
          expect(problem).toBe(null)
          expect(href).toBe(c.href)
          expect(s).toEqual({ saved: c.expect === 'app' ? c.href : raw.trim() })
        }
      })
})

describe('켜고 끔 — 규칙은 같고 enabled만 고른다', () => {
  for (const t of TOGGLE_CASES) {
    const raw = byNo.get(t.no)!.inputs[0]
    it(`obsidian.search 끔: ${t.no} → ${t.expect === 'blocked' ? '거절' : '통과'}`, () => {
      const s = server(raw, WITHOUT_SEARCH)
      const problem = urlProblem(raw, WITHOUT_SEARCH)
      const href = safeHref(raw, WITHOUT_SEARCH)
      if (t.expect === 'blocked') {
        expect(s).toEqual({ status: 400, reason: t.reason })
        expect(problem).toBe(t.reason)
        expect(href).toBe(null)
      } else {
        expect(problem).toBe(null)
        expect(href).toBe(byNo.get(t.no)!.href)
        expect(s).toEqual({ saved: byNo.get(t.no)!.href })
      }
    })
  }
})

describe('그밖의 꼴', () => {
  it('빈 글 · 길이', () => {
    expect(urlProblem('  ')).toBe('주소는 비울 수 없다')
    expect(safeHref(`obsidian://open?vault=${'v'.repeat(101)}&file=b`)).toBe(null)
    expect(safeHref(`obsidian://open?vault=a&file=${'f'.repeat(1001)}`)).toBe(null)
    expect(safeHref(`obsidian://search?vault=a&query=${'q'.repeat(201)}`)).toBe(null)
    expect(safeHref(`obsidian://search?vault=a&query=${'q'.repeat(200)}`)).toBe(`obsidian://search?vault=a&query=${'q'.repeat(200)}`)
  })
  it('머리말 · 블록은 받고, paneType은 이번에는 뺀다', () => {
    expect(safeHref('obsidian://open?vault=a&file=b%23%5Eblock1')).toBe('obsidian://open?vault=a&file=b%23%5Eblock1')
    expect(safeHref('obsidian://open?vault=a&file=b&paneType=tab')).toBe(null)
  })
  it('방향 제어 · 빈칸 갈래 · 제어 글자는 거절 (날 글 · 푼 값 모두), 보통 빈칸만 받는다', () => {
    for (const n of [0x202e, 0x2066, 0x3000, 0x00a0, 0x2028, 0xfeff, 0x200d, 0x0009, 0x007f]) expect(safeHref(`obsidian://open?vault=a&file=b${ch(n)}c`)).toBe(null)
    expect(safeHref('obsidian://open?vault=a&file=b%E2%80%AEc')).toBe(null)
    expect(safeHref('obsidian://open?vault=a&file=b%C2%A0c')).toBe(null)
    expect(safeHref('obsidian://open?vault=a&file=b c')).toBe('obsidian://open?vault=a&file=b%20c')
  })
  it('VS Code: 줄만 · 줄 · 열, 조각 안의 /는 거절', () => {
    expect(safeHref('vscode://file/opt/example/a.ts:7')).toBe('vscode://file/opt/example/a.ts:7')
    expect(safeHref('vscode://file/opt/example/a%2Fb.ts')).toBe(null)
    expect(classifyLink('vscode://file/opt/example/a.ts:12:3')).toEqual({ kind: 'app', app: 'vscode', action: 'file', id: 'vscode.file', appName: 'VS Code', href: 'vscode://file/opt/example/a.ts:12:3', place: 'a.ts:12:3', name: 'a.ts' })
  })
  it('웹 주소는 지금 규칙 그대로', () => {
    expect(safeHref(' HTTP://A.example ')).toBe('http://a.example/')
    expect(server(' https://example.com ')).toEqual({ saved: 'https://example.com' })
  })
})

describe('볼트 결과 → obsidian://open (F1 ~ F4)', () => {
  it('볼트 이름 + 볼트 안 경로(.md 뺌), path= 없음', () => {
    expect(vaultNoteHref('mock-vault', 'Projects/Alpha.md')).toBe('obsidian://open?vault=mock-vault&file=Projects%2FAlpha')
    expect(vaultNoteHref('mock-vault', 'Welcome.md')).toBe('obsidian://open?vault=mock-vault&file=Welcome')
    expect(vaultNoteHref('테스트', '폴더/한글 노트.md')).toBe('obsidian://open?vault=%ED%85%8C%EC%8A%A4%ED%8A%B8&file=%ED%8F%B4%EB%8D%94%2F%ED%95%9C%EA%B8%80%20%EB%85%B8%ED%8A%B8')
    expect(vaultNoteHref('mock-vault', 'a b+c.md')).toBe('obsidian://open?vault=mock-vault&file=a%20b%2Bc')
  })
  it('파일 이름에 # ^ | [ ]가 있으면 짓지 않는다', () => {
    for (const bad of ['a#b.md', 'a^b.md', 'a|b.md', 'a[b].md', 'x/[y].md']) expect(vaultNoteHref('mock-vault', bad)).toBe(null)
  })
  it('볼트 이름 꼴이 맞지 않거나 앱 링크가 꺼지면 짓지 않는다', () => {
    for (const bad of ['', 'a/b', 'a\\b', `a${ch(0x0a)}b`]) expect(vaultNoteHref(bad, 'x.md')).toBe(null)
    expect(obsidianOpenHref('mock-vault', 'x.md', new Set(['obsidian.search']))).toBe(null)
  })
  it('결과 줄: 지을 수 있으면 앱 링크, 아니면 경로 복사', () => {
    const vault = {
      state: 'ready' as const,
      data: {
        status: 'ready',
        note: '',
        total: 2,
        approx: false,
        vaults: [{ name: 'mock-vault', status: 'ready', docs: 2, obsidian: true }],
        hits: [
          { vault: 'mock-vault', path: 'Projects/Alpha.md', folder: 'Projects', title: 'Alpha', snippet: 'lorem', score: 2 },
          { vault: 'mock-vault', path: 'Notes/a#b.md', folder: 'Notes', title: 'a#b', snippet: 'lorem', score: 1 },
        ],
      },
    }
    const r = resultOf('lorem', false, { scoped: { keywords: [], links: [] }, screens: [], docs: null, vault: vault as never, board: '/x/keywords' })
    const notes = r.rows.filter((x) => x.group === '볼트')
    expect(notes.map((x) => x.goal)).toEqual([
      { kind: 'app', to: 'obsidian://open?vault=mock-vault&file=Projects%2FAlpha', app: 'obsidian', appName: 'Obsidian', place: 'mock-vault · Projects/Alpha' },
      { kind: 'copy', text: 'Notes/a#b.md' },
    ])
    expect(notes.map((x) => x.end)).toEqual(['앱으로 열림 · Obsidian', '경로 복사'])
  })
})

describe('그리기 · 묶기 — 앱 이름으로, 옛 줄은 링크 없이 (B6 · E1)', () => {
  const link = (id: number, url: string, label = ''): Link => ({ id, url, label, origin: 'hand', fetchedAt: null })
  const links = [
    link(1, 'obsidian://open?vault=mock-vault&file=Projects/Alpha', '알파 노트'),
    link(2, 'vscode://file/opt/example/repo/a.ts:12:3'),
    link(3, 'https://example.com/a'),
    link(4, 'obsidian://new?vault=a&name=x&content=y'), // 옛 줄: 지금 규칙에 안 맞음
  ]
  it('호스트 대신 앱 이름 · 줄 글은 갈 곳', () => {
    expect(links.map((l) => hostOf(l.url))).toEqual(['Obsidian', 'VS Code', 'example.com', 'new'])
    expect(pathOf(links[0].url)).toBe('mock-vault · Projects/Alpha')
    expect(pathOf(links[1].url)).toBe('a.ts:12:3')
    expect(nameOf(links[1])).toBe('a.ts')
    expect(shortPath(`obsidian://open?vault=mock-vault&file=${'Deep/'.repeat(20)}Note`, 30).length).toBe(30)
  })
  it('묶음 차례가 앱 이름을 따른다', () => {
    const rows = byHost(linkRows(links, [], []), null)
    expect(rows.map((r) => r.host)).toEqual(['example.com', 'new', 'Obsidian', 'VS Code'])
  })
  it('옛 줄은 남고 판정은 막힘 + 까닭, 검색에는 나오지 않는다', () => {
    const rows = linkRows(links, [], [])
    const old = rows.find((r) => r.link.id === 4)!
    expect(old.verdict.kind).toBe('blocked')
    expect(old.verdict.kind === 'blocked' && old.verdict.reason).toBe('받지 않는 앱 링크 (obsidian://new) — obsidian://open · obsidian://search · vscode://file만')
    const found = scopeTo({ keywords: [], links, keywordLinks: [] }, 'ceo').links.map((f) => [f.link.id, f.verdict.kind, f.href])
    expect(found).toEqual([
      [1, 'app', 'obsidian://open?vault=mock-vault&file=Projects%2FAlpha'],
      [2, 'app', 'vscode://file/opt/example/repo/a.ts:12:3'],
      [3, 'web', 'https://example.com/a'],
    ])
  })
  it('통합 검색의 앱 링크 줄: 끝 칸은 "앱으로 열림 · 앱 이름", 갈 곳은 이름과 따로', () => {
    const s = scopeTo({ keywords: [], links, keywordLinks: [] }, 'ceo')
    const r = resultOf('알파', false, { scoped: s, screens: [], docs: null, board: '/x/keywords' })
    const row = r.rows.find((x) => x.key === 'l1')!
    expect(row.title).toBe('알파 노트')
    expect(row.end).toBe('앱으로 열림 · Obsidian')
    expect(row.why).toContain('mock-vault · Projects/Alpha')
    expect(row.goal).toEqual({ kind: 'app', to: 'obsidian://open?vault=mock-vault&file=Projects%2FAlpha', app: 'obsidian', appName: 'Obsidian', place: 'mock-vault · Projects/Alpha' })
  })
})
