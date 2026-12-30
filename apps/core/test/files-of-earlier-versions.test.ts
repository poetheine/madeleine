// 앞 판의 자료 폴더를 새 판에서 연다 (이슈 #260): 그 판이 남긴 글을 여기에 글자 그대로 굳혀 두고, 지금 코드가 까닭 없이 읽는지 본다.
// 굳힌 글은 고치지 않는다 — 떨어지면 사용자의 파일이 읽히지 않는 것이므로 코드를 고친다. 새 꼴이 생기면 판의 이름을 붙여 더한다.
// 이름과 글은 모두 지어낸 것이고, 임시 폴더에만 쓴다
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { loadPages } from '../../../packages/db/src/data'
import { freePageCards, readFreePages } from '../../../packages/db/src/free-page-file'
import { parseHome, withMyCards } from '../../../packages/db/src/home-file'
import { readPersonas } from '../../../packages/db/src/persona-file'
import { readSituations } from '../../../packages/db/src/situation-file'
import { myPersonaHome } from '../../../schemas/my-persona-home'
import type { HomePageSchema } from '../../../schemas/page-schema'
import { situationHome } from '../../../schemas/situation-home'

type Files = Record<string, string>
const { pages, homes } = loadPages()
const homeOf = (id: string): HomePageSchema => (id.startsWith('p-') ? myPersonaHome(id) : id.startsWith('s-') ? situationHome(id) : homes.find((h) => h.persona === id)!)
const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'earlier-')))
afterAll(() => rmSync(TMP, { recursive: true, force: true }))
const lay = (name: string, files: Files) => {
  for (const [at, text] of Object.entries(files)) {
    mkdirSync(dirname(join(TMP, name, at)), { recursive: true, mode: 0o700 })
    writeFileSync(join(TMP, name, at), text, { mode: 0o600 })
  }
  return (at: string) => join(TMP, name, at)
}

// ── 공개 열째 판 (2026-12-30) ──
const V10: Files = {
  // 12칸 격자, 카드의 꼴 모두, 감춤 · 배치 · 메모
  'home/ceo.json': `{
  "$schema": "../schemas/home-cards.schema.json",
  "persona": "ceo",
  "note": "지어낸 메모",
  "cards": [
    { "id": "count-8wm2xa", "title": "이번 주에 넣은 링크", "source": { "kind": "table", "table": "portal.links", "filter": [{ "field": "createdAt", "is": "week" }], "show": "count" } },
    { "id": "links-k3f9tq", "title": "가마 링크", "weight": "aside", "empty": "아직 없다", "note": "지어낸 메모", "source": { "kind": "table", "ref": "가마", "table": "portal.links", "order": ["-updatedAt"], "filter": [{ "field": "labelIds", "is": "label", "value": "가마" }], "row": { "text": "label", "meta": ["updatedAt"] } } },
    { "id": "words-2nq7ac", "title": "키워드 하나의 링크", "source": { "kind": "table", "table": "portal.links", "filter": [{ "field": "id", "is": "keyword", "value": "keyword:12" }], "row": { "text": "label" } } },
    { "id": "shortcut-p7d4hn", "title": "가마 온도표", "source": { "kind": "shortcut", "to": "link:40" }, "icon": { "pic": "chart" }, "color": "orange" },
    { "id": "shortcut-q9m3zt", "title": "낱말", "source": { "kind": "shortcut", "to": "keywords" }, "icon": { "text": "낱" } },
    { "id": "heading-m4x7ck", "title": "이번 주", "source": { "kind": "heading" } },
    { "id": "document-v5r8ye", "title": "일지", "source": { "kind": "document", "doc": "kiln-log", "from": "end" } },
    { "id": "notice-b6t2wd", "title": "적어 둘 것", "empty": "지어낸 안내", "source": { "kind": "spec", "ref": "아직 표가 없다" } }
  ],
  "hidden": ["keywords"],
  "layout": { "memo": [0, 0, 3, 6], "count-8wm2xa": [3, 0, 3, 2], "links-k3f9tq": [6, 0, 6, 6], "shortcut-p7d4hn": [3, 2, 1, 1], "heading-m4x7ck": [0, 6, 12, 1], "document-v5r8ye": [0, 7, 6, 20] }
}
`,
  // 24칸 격자, 그 페르소나의 자료
  'home/parent.json': `{"persona":"parent","grid":{"cols":24},"cards":[{"id":"meals-v6w2rd","title":"이번 주 끼니","source":{"kind":"table","table":"parent.meals","filter":[{"field":"date","is":"week"}],"order":["date","slot"],"row":{"label":"slot","text":"menu","meta":["date"]}},"area":"meals"}],"layout":{"memo":[0,0,7,12],"meals-v6w2rd":[7,0,17,9]}}`,
  'home/writer.json': `{"persona":"writer","cards":[{"id":"books-c4k8pm","title":"책의 수","source":{"kind":"table","table":"writer.books","show":"count"}}]}`,
  'home/p-h0xlgege.json': `{"persona":"p-h0xlgege","cards":[{"id":"sow-2vd8mk","title":"심을 것","source":{"kind":"table","table":"portal.links","row":{"text":"label"}}}],"layout":{"sow-2vd8mk":[6,0,6,5]}}`,
  'home/s-nszevj.json': `{"persona":"s-nszevj","cards":[{"id":"mine-4kq7zt","title":"이 상황의 링크","source":{"kind":"table","table":"portal.links","filter":[{"field":"situationIds","is":"situation"}],"row":{"text":"label"}}},{"id":"books-9xw3fr","title":"작가의 책","source":{"kind":"table","of":"writer","table":"writer.books","show":"count"}}]}`,
  'personas/p-h0xlgege.json': `{
  "id": "p-h0xlgege",
  "label": "정원사",
  "color": "grape"
}
`,
  'personas/p-7f3k2a9c.json': `{"$schema":"../schemas/my-persona.schema.json","id":"p-7f3k2a9c","label":"도예가","badge":"🏺","deleted":"2026-12-29T03:41:50.408Z"}`,
  'situations/s-nszevj.json': `{
  "id": "s-nszevj",
  "kind": "situation",
  "label": "겨울 원고",
  "draws": [
    "ceo",
    "writer"
  ]
}
`,
  'situations/s-52c3dr.json': `{"$schema":"../schemas/situation.schema.json","id":"s-52c3dr","kind":"situation","label":"봄 모종 준비","badge":"봄","app":"cns","draws":["p-h0xlgege"],"note":"지어낸 메모","away":"2026-12-28","deleted":"2026-12-29T00:00:00Z"}`,
}

describe('공개 열째 판의 자료 폴더', () => {
  const at = lay('v10', V10)
  const drawsOf = (id: string) => (id.startsWith('s-') ? ['ceo', 'writer'] : null)
  for (const who of ['ceo', 'parent', 'writer', 'p-h0xlgege', 's-nszevj'])
    it(`홈 카드: ${who}`, () => {
      const raw = JSON.parse(V10[`home/${who}.json`]) as { cards: { id: string; title: string }[]; layout?: Record<string, number[]>; hidden?: string[] }
      expect(parseHome(Buffer.from(V10[`home/${who}.json`]), who).state).toBe('ok')
      const my = withMyCards(homeOf(who), pages, at('home'), drawsOf(who))
      expect([my.problems, [...my.cardProblems.values()].flat()]).toEqual([[], []])
      const mine = my.home.sections.filter((s) => s.mine)
      expect(mine.map((s) => [s.id, s.title]).sort()).toEqual(raw.cards.map((c) => [c.id, c.title]).sort())
      for (const id of raw.hidden ?? []) expect(my.home.sections.some((s) => s.id === id)).toBe(false)
      if (raw.layout) expect(my.home.layout).toMatchObject(raw.layout)
    })
  it('만든 페르소나: 지운 것도 읽는다', () => {
    const { personas, wrong, problems } = readPersonas(at('personas'))
    expect([wrong, problems]).toEqual([0, []])
    expect(personas.map(({ id, label, badge, color, deleted }) => [id, label, badge, color, deleted]).sort()).toEqual([
      ['p-7f3k2a9c', '도예가', '🏺', undefined, '2026-12-29T03:41:50.408Z'],
      ['p-h0xlgege', '정원사', undefined, 'grape', undefined],
    ])
  })
  it('상황: 치운 것 · 지운 것도 읽는다', () => {
    const { situations, problems } = readSituations(at('situations'))
    expect(problems).toEqual([])
    expect(situations.map(({ id, label, draws, away, deleted }) => [id, label, draws, away, deleted]).sort()).toEqual([
      ['s-52c3dr', '봄 모종 준비', ['p-h0xlgege'], '2026-12-28', '2026-12-29T00:00:00Z'],
      ['s-nszevj', '겨울 원고', ['ceo', 'writer'], undefined, undefined],
    ])
  })
})

// ── 공개 열한째 판: 내 페이지가 처음 나간다 ──
const V11: Files = {
  'free-pages/b-7f3k2a9c.json': `{
  "id": "b-7f3k2a9c",
  "owner": "ceo",
  "label": "가마 일정",
  "order": 1024
}
`,
  'free-pages/b-2m8xq4tz.json': `{"$schema":"../schemas/free-page.schema.json","id":"b-2m8xq4tz","owner":"p-h0xlgege","label":"봄 화단","order":-512.5,"deleted":"2026-12-31T03:41:50.408Z"}`,
  'free-pages/b-7f3k2a9c/ceo.json': `{"persona":"ceo","grid":{"cols":24},"cards":[{"id":"links-k3f9tq","title":"가마 링크","source":{"kind":"table","table":"portal.links","row":{"text":"label"}}},{"id":"shortcut-p7d4hn","title":"온도표","source":{"kind":"shortcut","to":"link:40"}},{"id":"heading-m4x7ck","title":"이번 주","source":{"kind":"heading"}},{"id":"document-v5r8ye","title":"일지","source":{"kind":"document","doc":"kiln-log"}}],"layout":{"links-k3f9tq":[0,0,12,8]}}`,
  // 표 카드와 페이지로 가는 바로가기도 이 판에 처음 나간다
  'home/ceo.json': `{"persona":"ceo","cards":[{"id":"table-4kd8wq","title":"요즘 저장한 링크","source":{"kind":"table","table":"portal.links","order":["-createdAt"],"row":{"label":"url","text":"label","meta":["createdAt","labelIds"]},"show":"table"}},{"id":"table-7hx2rm","title":"키워드","source":{"kind":"table","table":"portal.keywords","row":{"text":"term","meta":["updatedAt"],"counts":[{"label":"링크","table":"portal.keyword_links","by":"keywordId","except":{"field":"role","values":["nav"]},"alive":{"field":"linkId","table":"portal.links"}}]},"show":"table"}},{"id":"shortcut-c8n2vy","title":"페이지","source":{"kind":"shortcut","to":"b/b-7f3k2a9c"}}],"layout":{"table-4kd8wq":[0,6,12,6],"shortcut-c8n2vy":[0,12,2,1]}}`,
}

describe('공개 열한째 판의 자료 폴더', () => {
  const at = lay('v11', V11)
  const dir = at('free-pages')
  it('홈 카드: 표 · 페이지로 가는 바로가기', () => {
    const my = withMyCards(homeOf('ceo'), pages, at('home'))
    expect([my.problems, [...my.cardProblems.values()].flat()]).toEqual([[], []])
    expect(my.home.sections.filter((s) => s.mine).map((s) => [s.id, s.source.show, s.source.to, s.source.row?.meta])).toEqual([
      ['table-4kd8wq', 'table', undefined, ['createdAt', 'labelIds']],
      ['table-7hx2rm', 'table', undefined, ['updatedAt']],
      ['shortcut-c8n2vy', undefined, 'b/b-7f3k2a9c', undefined],
    ])
  })
  it('내 페이지의 정의: 치운 것도 읽는다', () => {
    const { pages: mine, wrong, problems } = readFreePages(dir)
    expect([wrong, problems]).toEqual([0, []])
    expect(mine.map(({ id, owner, label, order, deleted }) => [id, owner, label, order, deleted])).toEqual([
      ['b-2m8xq4tz', 'p-h0xlgege', '봄 화단', -512.5, '2026-12-31T03:41:50.408Z'],
      ['b-7f3k2a9c', 'ceo', '가마 일정', 1024, undefined],
    ])
  })
  it('내 페이지의 카드', () => {
    const my = freePageCards(dir, { id: 'b-7f3k2a9c', owner: 'ceo' }, pages)
    expect([my.problems, [...my.cardProblems.values()].flat()]).toEqual([[], []])
    expect(my.home.sections.map((s) => s.id)).toEqual(['links-k3f9tq', 'shortcut-p7d4hn', 'heading-m4x7ck', 'document-v5r8ye'])
    expect([my.home.cols, my.home.layout]).toEqual([24, { 'links-k3f9tq': [0, 0, 12, 8] }])
  })
})
