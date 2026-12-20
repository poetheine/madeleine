// 단축키 Cue(portal.shortcuts)의 서버 규칙 (이슈 #116 덩이 2, docs/plan/plan-cue-store.md 4-3절 · 정한 것 6 · 7 · 8, docs/security/security-cue-store.md C11 ~ C13)
// 데이터 길(data.ts)이 넣기 · 고치기 앞에 부른다 (keywords.ts의 TABLE_RULES가 이어 붙인다). 화면이 막는 것만으로는 막지 않는다
// - app · action: 한 줄 칸 — hasBadChar + Cue 덧 목록에 걸리면 400 · 앞뒤 빈칸 지움 · 비면 400 · 길이(코드 포인트) 50 · 200 (C12 · C13)
// - note: 여러 줄 칸 (줄바꿈 \n만 더 받음), 500자
// - keys: normalizeKeys로 다듬은 값을 저장 — 날 값이 아니다 (C11). 운영체제가 바뀌면 넷째 꾸밈 글쇠 이름(Cmd · Win)도 다시 다듬는다
// - os: mac · windows · any (비면 mac)
// - app_key: 거절 검사 **뒤에** 같게 보는 규칙으로 서버가 씀 — 보이지 않는 글자로 같은 단축키 막기를 비켜 가지 못하게 (C12)
// - 같은 앱 · 같은 운영체제 · 같은 키면 409 (휴지통 줄 포함 — 유일 색인이 자리를 지키므로, 정한 것 8)
// 이 파일은 keywords.ts를 가져오지 않는다 (keywords.ts가 이 파일을 가져와 TABLE_RULES에 넣으므로 — 돌고 도는 가져오기를 막음)
import { and, eq, ne } from 'drizzle-orm'
import type { Exec } from './client.ts'
import {
  cleanCueText,
  cleanLens,
  CUE_NAME_MAX,
  CUE_NOTE_MAX,
  DEFAULT_SHORTCUT_OS,
  normalizeKeys,
  parseShortcutOs,
  SHORTCUT_APP_MAX,
  SHORTCUT_OS_LABEL,
  SHORTCUT_OSES,
  type ShortcutOs,
} from './cue.ts'
import { EditError } from './edit-error.ts'
import { normalizeName } from './labels.ts'
import { shortcuts } from './tables/portal/shortcuts.ts'

type Values = Record<string, unknown>

// 같게 보는 규칙 = keywords.ts normalizeTerm과 같은 규칙 (labels.ts normalizeName — 시험이 둘이 같은지 본다)
export const appKeyOf = (app: string) => normalizeName(app)

const sameKeys = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((k, i) => k === b[i])

export type ShortcutLike = { id: number; app: string; keys: readonly string[]; os: string; deletedAt?: Date | string | null }

// 같은 단축키 까닭 글: 무엇이 같은지 (단축키 값은 자리 메모와 달리 개인 정보 결이 옅어 보인다 — C14는 자리 메모만)
export function shortcutClashMessage(other: ShortcutLike): string {
  const os = SHORTCUT_OS_LABEL[(parseShortcutOs(other.os) ?? DEFAULT_SHORTCUT_OS) as ShortcutOs]
  const trashed = other.deletedAt ? ' — 그 줄은 휴지통에 있다 (휴지통에서 되살린다)' : ''
  return `같은 단축키가 이미 있다: 「${other.app}」 · ${os} · ${other.keys.join(' ')} (앱 이름의 대소문자 · 빈칸 · 전각 차이는 같게 본다)${trashed}`
}

// 값만 보는 검사 (DB 없이). 새 줄이면 before = null. 돌려주는 값에 appKey가 든다 (app이 바뀌었거나 새 줄일 때)
export function checkShortcutValues(values: Values, before: Values | null): Values {
  const out = { ...values }
  delete out.appKey // 화면이 보낸 값은 믿지 않는다
  const isNew = before === null
  const bad = (reason: string) => new EditError(400, reason)

  let os: ShortcutOs = parseShortcutOs(before?.os) ?? DEFAULT_SHORTCUT_OS
  if ('os' in out) {
    const o = parseShortcutOs(out.os)
    if (!o) throw bad(`운영체제는 ${SHORTCUT_OSES.join(' · ')} 가운데 하나`)
    out.os = o
    os = o
  }
  if (isNew || 'app' in out) {
    const r = cleanCueText(out.app, '앱 이름', SHORTCUT_APP_MAX, { required: true })
    if (!r.ok) throw bad(r.reason)
    out.app = r.text
    const key = appKeyOf(r.text) // 거절 검사 뒤에 (C12)
    if (!key) throw bad('앱 이름은 비울 수 없다')
    out.appKey = key
  }
  if (isNew || 'action' in out) {
    const r = cleanCueText(out.action, '할 일', CUE_NAME_MAX, { required: true })
    if (!r.ok) throw bad(r.reason)
    out.action = r.text
  }
  if ('note' in out) {
    const r = cleanCueText(out.note, '메모', CUE_NOTE_MAX, { multiline: true })
    if (!r.ok) throw bad(r.reason)
    out.note = r.text
  }
  if ('lens' in out) {
    const r = cleanLens(out.lens)
    if (!r.ok) throw bad(r.reason)
    out.lens = r.lens
  }
  // 키: 보냈거나 새 줄이거나 운영체제가 바뀌었으면 다듬는다 (Cmd ↔ Win)
  if (isNew || 'keys' in out || 'os' in out) {
    const r = normalizeKeys('keys' in out ? out.keys : before?.keys, os)
    if (!r.ok) throw bad(r.reason)
    out.keys = r.keys
  }
  return out
}

// portal.shortcuts: 새 줄이면 before = null
export async function shortcutRules(tx: Exec, values: Values, before: Values | null): Promise<Values> {
  const out = checkShortcutValues(values, before)
  if (before !== null && !('appKey' in out) && !('os' in out) && !('keys' in out)) return out
  const appKey = String(out.appKey ?? before?.appKey ?? '')
  const os = String(out.os ?? before?.os ?? DEFAULT_SHORTCUT_OS)
  const keys = (out.keys ?? before?.keys ?? []) as string[]
  const same = await tx
    .select({ id: shortcuts.id, app: shortcuts.app, keys: shortcuts.keys, os: shortcuts.os, deletedAt: shortcuts.deletedAt })
    .from(shortcuts)
    .where(and(eq(shortcuts.appKey, appKey), eq(shortcuts.os, os), before ? ne(shortcuts.id, Number(before.id)) : undefined))
  const clash = same.find((o) => sameKeys(o.keys, keys))
  if (clash) throw new EditError(409, shortcutClashMessage(clash))
  return out
}
