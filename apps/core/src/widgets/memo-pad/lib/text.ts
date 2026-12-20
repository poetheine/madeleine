import { isMoved, type Memo, type MoveState } from '@/entities/memo'
import { countChars } from '@/widgets/input-module'

export const COMMAND_ENTER = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘+Enter' : 'Ctrl+Enter' // 단추 옆의 글쇠 표시

export function when(iso: string) {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

// 한 줄 제목: 글이 있는 첫 줄과 나머지 줄 수 (plan-memo-pruning.md 12절 "제안대로 두고 시작"). 넘치는 끝은 CSS가 줄인다
// 글 방향을 바꾸는 글자와 폭 없는 글자는 뺀다 — 보이는 것과 다른 글로 읽히지 않게. 이모지를 잇는 U+200D는 둔다. 저장한 글과 복사는 그대로다
const UNSEEN = /[\u061c\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g
export function titleOf(text: string): { title: string; more: number } {
  const lines = text.split(/\r?\n/).map((l) => l.replace(UNSEEN, '').trim()).filter(Boolean)
  return { title: lines[0] ?? '(빈 메모)', more: Math.max(0, lines.length - 1) }
}

// 남긴 글이 지금 어디에 있나. 모두 옮겼거나 아직 묻는 중이면 빈 글 — 잘된 것은 말하지 않는다. 앱은 여러 운영체제에서 돈다 — 기계의 이름을 적지 않는다
export function placeOf(reach: MoveState['reach'], memos: Memo[]): string {
  if (reach === 'here') return '이 브라우저에만'
  const left = memos.filter((m) => !isMoved(m)).length
  const away = reach === 'away' ? ' · 저장하는 프로그램에 닿지 않는다' : ''
  if (left > 0) return `이 컴퓨터에 아직 안 옮김 ${left}${away}`
  return reach === 'away' ? `이 브라우저의 사본${away}` : ''
}

// 클립보드로. 돌려주는 것은 알림 한 줄
export async function copyText(text: string, what = ''): Promise<string> {
  if (text === '') return '비어 있어 복사하지 않았다'
  try {
    if (!navigator.clipboard?.writeText) throw new Error('이 주소에서는 클립보드를 쓸 수 없다')
    await navigator.clipboard.writeText(text)
    return `복사함 — ${what}${countChars(text).toLocaleString()}자`
  } catch (e) {
    return `복사하지 못했다 — ${e instanceof Error ? e.message : String(e)}`
  }
}
