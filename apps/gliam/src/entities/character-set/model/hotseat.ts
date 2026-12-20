import { knowledgeAt, knownCount, valueAt } from './select'
import type { CharacterSet, Interview, Question, QuestionKind, SceneOrder } from './types'

// 핫시팅 기록 (이슈 #85 걸음 2, docs/plan/plan-character-set.md 3절 · 5절 5): 작가가 묻고 작가가 인물이 되어 대답을 쓴다. 모델 없음 — 순수 함수만

export const QUESTION_KIND_LABEL: Record<QuestionKind, string> = { who: '누구', where: '어디', why: '왜 여기', body: '몸', secret: '숨긴 것', other: '다른 인물이 묻기' }

/** 세트 노트에 questions 칸이 없을 때 쓰는 기본 질문 (기획안 3절의 핫시팅 질문 갈래: 누구 · 어디 · 왜 여기 · 몸 · 숨긴 것) */
export const BASE_QUESTIONS: Question[] = [
  { id: 'q-base-who', kind: 'who', text: '너는 누구인가? 스스로를 한 줄로 말하면' },
  { id: 'q-base-where', kind: 'where', text: '지금 어디에 서 있고, 무엇이 보이고 들리나?' },
  { id: 'q-base-why', kind: 'why', text: '왜 지금 여기에 있나? 다른 데 있을 수도 있었는데' },
  { id: 'q-base-body', kind: 'body', text: '오늘 무엇을 먹었고, 지금 몸 어디가 불편한가?' },
  { id: 'q-base-secret', kind: 'secret', text: '아무에게도 말하지 않은 것 하나는?' },
]

/** 질문 목록: 세트 노트의 질문(없으면 기본 질문) + 작가가 이 화면에서 더한 질문. 글이 같은 질문은 한 번만 */
export function questionList(set: CharacterSet, added: string[]): { questions: Question[]; fromSet: boolean } {
  const fromSet = set.questions.length > 0
  const seen = new Set<string>()
  const questions: Question[] = []
  const base = fromSet ? set.questions : BASE_QUESTIONS
  const extra = added.map((text, i): Question => ({ id: `q-add-${i + 1}`, text: text.trim() }))
  for (const q of [...base, ...extra]) {
    const key = q.text.trim().normalize('NFC')
    if (!key || seen.has(key)) continue
    seen.add(key)
    questions.push(q)
  }
  return { questions, fromSet }
}

/** 이 인물의 지난 인터뷰 (새것 먼저 — API가 이미 그 순서로 준다) */
export const interviewsOf = (set: CharacterSet, who: string): Interview[] => set.interviews.filter((iv) => iv.character === who)

/** 같은 노트는 한 번만 (방금 저장해 화면이 들고 있는 것 + 다시 읽은 것) — 새것 먼저 */
export function mergeInterviews(read: Interview[], saved: Interview[]): Interview[] {
  const seen = new Set(read.map((iv) => iv.note))
  const out = [...saved.filter((iv) => !seen.has(iv.note)), ...read]
  // API(sets/read.ts newestFirst)와 같은 규칙: 날짜가 늦은 것 → 같은 날은 노트 이름을 숫자로 견줘 뒤의 것
  return out.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.id.localeCompare(a.id, 'ko', { numeric: true })))
}

/** 나중에 모델을 붙이면 넘길 것 / 넘기지 않을 것의 수 (기획안 4절 "모델을 붙일 때"). 지금은 화면에 보이기만 한다 */
export function feedOf(set: CharacterSet, who: string, order: SceneOrder) {
  const c = set.characters.find((x) => x.id === who)
  const k = knowledgeAt(set, who, order)
  return {
    known: knownCount(k),
    common: k.common.length,
    own: k.own.length,
    hidden: k.othersOnly.length,
    later: set.scenes.filter((s) => s.order > order).length,
    goal: c ? (valueAt(c.goal, order)?.value ?? '') : '',
    knowledge: k,
  }
}
