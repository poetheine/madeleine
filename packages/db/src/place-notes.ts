// 자리 메모 Cue(portal.place_notes)의 서버 규칙 (이슈 #116 덩이 2, docs/plan/plan-cue-store.md 4-3 · 4-5절, docs/security/security-cue-store.md C12 ~ C14)
// 데이터 길(data.ts)이 넣기 · 고치기 앞에 부른다 (keywords.ts의 TABLE_RULES가 이어 붙인다)
// - what: 한 줄 칸 · 200자 / where: 여러 줄 칸 · 500자 / note: 여러 줄 칸 · 500자 — 줄바꿈은 \n만, 보이지 않는 글자(hasBadChar + Cue 덧 목록)는 400
// - 길이는 코드 포인트 (C13) · DB check가 둘째 벽
// - C14: 까닭 글에 받은 값을 넣지 않는다 — 칸 이름과 상한만 (cleanCueText). DB 오류는 data.ts friendly가 SQLSTATE 낱말로만 바꾼다 (QUIET_ERROR_TABLES)
// - 고친 기록에는 다른 표처럼 값을 남긴다 (plan-cue-store.md 11-6의 26 (나) — C3을 풂)
// - 같은 것이 두 곳에 있을 수 있어 겹침 검사는 없다
import { cleanCueText, cleanLens, CUE_NAME_MAX, CUE_NOTE_MAX, PLACE_WHERE_MAX } from './cue.ts'
import { EditError } from './edit-error.ts'

type Values = Record<string, unknown>

export function checkPlaceNoteValues(values: Values, before: Values | null): Values {
  const out = { ...values }
  const isNew = before === null
  const take = (key: 'what' | 'where' | 'note', label: string, max: number, opts: { multiline?: boolean; required?: boolean }) => {
    if (!isNew && !(key in out)) return
    if (isNew && !(key in out) && !opts.required) return
    const r = cleanCueText(out[key], label, max, opts)
    if (!r.ok) throw new EditError(400, r.reason)
    out[key] = r.text
  }
  take('what', '무엇', CUE_NAME_MAX, { required: true })
  take('where', '어디', PLACE_WHERE_MAX, { multiline: true, required: true })
  take('note', '메모', CUE_NOTE_MAX, { multiline: true })
  if ('lens' in out) {
    const r = cleanLens(out.lens)
    if (!r.ok) throw new EditError(400, r.reason)
    out.lens = r.lens
  }
  return out
}

// portal.place_notes: 새 줄이면 before = null (DB에 묻는 것이 없다 — 꼴을 TABLE_RULES에 맞춤)
export async function placeNoteRules(_tx: unknown, values: Values, before: Values | null): Promise<Values> {
  return checkPlaceNoteValues(values, before)
}
