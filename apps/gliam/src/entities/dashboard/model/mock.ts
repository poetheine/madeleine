import { loremSentence, loremTitle, mockDate, rngFor } from '@madeleine/foundry/lib'
import type { Choice, Dashboard, Part } from './types'

// 갈무리 보기의 진척 자료 (docs/security/security-book-dashboard.md BD10): 파일이 지은 글은 이름표까지 모두 바꾼다. 개수 · 막대의 길이 · 이슈 번호만 그대로.
// 단계의 key는 셈이 쓰므로 둔다 — 화면에 그리지 않는 값이다 (남는지는 test/book-main-page.test.tsx가 outerHTML 전체로 본다)
// publicTitle: 글 key → 공개된 글의 제목 (매니페스트에서). 그 제목만 그대로 보인다 — post 번호가 있다는 것만으로는 공개로 치지 않는다
export function mockDashboard(d: Dashboard, seed: number, publicTitle: (key: string) => string | null): Dashboard {
  const r = rngFor(seed, 'dashboard')
  const title = () => loremTitle(r, 1, 3)
  const names = new Map<string, string>()
  // 같은 갈래 · 묶음은 같은 가짜 이름, 다른 것은 다른 이름 — 겹치면 갈래가 하나로 합쳐져 개수가 바뀐다
  const same = (name: string) => {
    const now = names.get(name)
    if (now) return now
    let fake = title()
    while ([...names.values()].includes(fake)) fake = `${fake} ${title()}`
    names.set(name, fake)
    return fake
  }
  return {
    updated: d.updated && mockDate(r).slice(0, 10),
    note: d.note && loremSentence(r),
    issueBase: null, // 주소에 저장소 이름이 있다
    facts: d.facts.map(() => ({ label: loremTitle(r, 1, 1), value: title() })),
    gates: d.gates.map((g, i) => ({ ...g, id: String(i + 1), title: loremTitle(r, 2, 4), state: g.state && title() })),
    postSteps: d.postSteps.map((s) => ({ ...s, label: loremTitle(r, 1, 1) })),
    posts: d.posts.map((p, i) => ({ ...p, order: String(i + 1), series: p.series && same(p.series), title: (p.key && publicTitle(p.key)) || loremTitle(r, 2, 5) })),
    steps: d.steps.map((s) => ({ ...s, label: loremTitle(r, 1, 1) })),
    items: d.items.map((it) => ({ ...it, title: loremTitle(r, 2, 5), type: it.type && same(it.type) })),
    choices: mockChoices(d.choices, seed),
  }
}

// 작가가 고를 것 (BD20): 새 글은 모두 가짜로, 번호는 남은 것의 차례로. 걸린 글은 공개된 글이어도 없다 — 그 글에 물음이 있다는 말이 된다. 숨긴 것은 개수도 없다
function mockChoices(part: Part<Choice>, seed: number): Part<Choice> {
  if (part.state === 'none') return part
  if (part.state === 'bad') return { ...part, at: '' }
  const r = rngFor(seed, 'choices')
  const rows = part.rows.flatMap((c, i): Choice[] => {
    if (c.hidden) return []
    const nth = (key: string | null) => {
      const n = c.options.findIndex((o) => o.key === key)
      return n < 0 ? null : String(n + 1)
    }
    return [
      {
        hidden: false,
        id: String(part.rows.slice(0, i).filter((x) => !x.hidden).length + 1),
        title: loremTitle(r, 2, 4),
        posts: [],
        state: c.state,
        why: c.why && loremSentence(r),
        options: c.options.map((_, n) => ({ key: String(n + 1), label: loremSentence(r) })),
        pick: nth(c.pick),
        pickWhy: c.pickWhy && loremSentence(r),
        must: c.must,
        answer: c.answer && { key: nth(c.answer.key), label: loremSentence(r), date: c.answer.date && mockDate(r).slice(0, 10) },
      },
    ]
  })
  return { state: 'ok', rows, leftover: [] }
}
