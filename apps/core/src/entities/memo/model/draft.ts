// 메모의 쓰다 만 글이 사는 열쇠 (docs/plan/plan-memo-module.md 11절 · docs/plan/plan-memo-list.md 5-2절). 이 브라우저의 localStorage, 페르소나마다 하나
// (madeleine.memo.draft.<페르소나 id>) — 서버 · DB에 가지 않는다. 글의 꼴과 쓰는 규칙은 shared/draft (무엇의 글인지 모른다)
// 메모 `/memo`와 페르소나 홈의 메모 자리(plan-persona-home.md 6절)가 같은 글을 본다 — 그래서 페이지 밖(entities)에 둔다
import { browserKey } from '@madeleine/browser-keys'
import { drop, local, parseDraft, put, putDraft, readRaw, type Area, type Draft } from '@/shared/draft'

const LEGACY_KEY = browserKey('memo.draft') // 페르소나로 나누기 전의 글 하나
// 껍데기 위젯 막대의 공통 메모 (docs/spec/spec-top-header.md 6-1절 3). 페르소나 id의 꼴(소문자 · 숫자 · -)이 아닌 글자를 넣어 어느 페르소나와도 겹치지 않는다
export const WIDGET_MEMO_ID = '@widget-bar'
// 커맨드 센터의 띠에 쓰던 글 하나 (docs/plan/plan-command-memo.md 3-2절). 누구의 것도 아니다 — 남길 때 고른 사람의 것이 된다. 홈과 같은 글을 함께 쓰면 한 화면의 두 칸이 서로의 고침을 모른다
const STRIP_ID = '@command-center'

export const draftKey = (personaId: string) => `${LEGACY_KEY}.${personaId}`
export const STRIP_DRAFT_KEY = draftKey(STRIP_ID)

type DraftArea = Area<'getItem' | 'setItem' | 'removeItem'>
export type MemoDraft = Draft

export const readDraft = (personaId: string, area: DraftArea = local): MemoDraft | null => parseDraft(readRaw(draftKey(personaId), area))
export const writeDraft = (personaId: string, text: string, area: DraftArea = local) => putDraft(draftKey(personaId), text, area).why

// 옛 글 하나를 처음 연 탭의 페르소나 글로 옮긴다 (plan-memo-list.md 5-5절, 정할 것 15-(가)). 글을 잃지 않는 차례:
//   새 키에 그대로 쓴다(저장한 때까지) → 다시 읽어 같은지 본다 → 그때만 옛 키를 걷는다. 중간에 실패하면 옛 키가 남아 다음에 다시
// 새 키에 이미 값이 있으면 덮지 않는다: 글이 똑같으면 옛 키만 걷고, 다르면 옛 키를 그대로 둔다 (다음에 빈 칸으로 열리는 페르소나가 받는다)
export function moveLegacyDraft(personaId: string, area: DraftArea = local): 'none' | 'moved' | 'same' | 'kept' {
  if (personaId === WIDGET_MEMO_ID) return 'none' // 페르소나의 글이다 — 공통 메모가 가로채지 않는다
  try {
    const raw = area().getItem(LEGACY_KEY)
    const legacy = parseDraft(raw)
    if (raw === null || legacy === null) return 'none'
    const key = draftKey(personaId)
    const present = area().getItem(key)
    if (present === null && put(key, raw, area)) return 'kept'
    if (present !== null && parseDraft(present)?.text !== legacy.text) return 'kept'
    drop(LEGACY_KEY, area)
    return present === null ? 'moved' : 'same'
  } catch {
    return 'kept'
  }
}
