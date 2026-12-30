// 홈 카드의 판정 가운데 화면도 같이 쓰는 것 — DB도 파일도 읽지 않는다 (화면은 @madeleine/db/home으로. 서버가 다시 본다)
import type { HomeGo, HomeKeyword } from '../../../schemas/home-cards.ts'
import type { HomeSource } from '../../../schemas/page-schema.ts'
import { isFreePageId } from '../../../schemas/my-persona-schema.ts'
import { classifyLink } from './app-links.ts'
import { cleanCueText, lensShows, parseRef } from './cue.ts'

// 저장된 링크의 번호 (link:40). 다른 표 · 0 · 꼴이 다르면 null
export function linkIdOf(to: string | undefined): number | null {
  const ref = parseRef(to)
  return ref?.table === 'link' ? ref.id : null
}

// 자유 페이지로 가는 바로가기 (b/b-7f3k2a9c → b-7f3k2a9c). 꼴로만 본다 — 앞부분만 맞거나 뒤가 더 있으면 null.
// 그 페이지가 있는지 · 주인이 같은지는 화면이 목록에서 본다. 이름은 카드에도 홈의 답에도 싣지 않는다 (docs/security/security-free-pages.md FP20)
export function pageIdOf(to: string | undefined): string | null {
  const id = to?.startsWith('b/') ? to.slice(2) : ''
  return isFreePageId(id) ? id : null
}

// 거름 keyword가 가리키는 키워드의 번호 (keyword:12). 없거나 꼴이 다르면 null
export function keywordRefId(value: string | undefined): number | null {
  const ref = parseRef(value)
  return ref?.table === 'keyword' ? ref.id : null
}
export const keywordIdOf = (s: Pick<HomeSource, 'filter'>): number | null => keywordRefId(s.filter?.find((f) => f.is === 'keyword')?.value)
export type KeywordRow = { id: number; term: string; deletedAt: Date | string | null; lens?: readonly string[] | null }
// 번호 → 지금의 이름이나 까닭. 까닭에는 번호만 — 휴지통에 있는 키워드의 이름을 싣지 않는다
// lens = 홈이 렌즈를 따르는 페르소나 (home-reads.ts homeLensOf). 그 페르소나에 보이지 않는 키워드도 까닭으로 — 빈 카드로 두지 않는다
export function keywordOf(id: number, row: KeywordRow | undefined, lens?: string): HomeKeyword {
  if (!row) return { id, why: `가리키던 키워드(keyword:${id})가 없다 — 카드를 고친다` }
  if (!row.deletedAt && lens !== undefined && !lensShows(row.lens, lens)) return { id, why: `가리키던 키워드(keyword:${id})는 이 페르소나에 보이지 않는 것이다 — 키워드의 "보이는 페르소나"나 카드를 고친다` }
  return row.deletedAt ? { id, why: `가리키던 키워드(keyword:${id})가 휴지통에 있다 — 되살리거나 카드를 고친다` } : { id, term: row.term }
}

// 카드의 글 칸 (docs/security/security-home-cards.md F1). 글자는 Cue 칸과 같은 규칙 — 보이지 않는 글자 · 제어 글자 · 방향 바꿈 거절, 줄바꿈은 메모만
export function textProblem(v: string, max: number, multiline = false): string | null {
  const r = cleanCueText(v.normalize('NFC'), '글', max, { multiline })
  if (r.ok) return null
  return r.reason.includes('받지 않는 글자') ? `받지 않는 글자가 있다 (보이지 않는 글자 · 제어 글자${multiline ? '' : ' · 줄바꿈'} · 하트처럼 꼴 고름 글자가 든 일부 이모지)` : `${max}자까지`
}

// 이름 없는 링크가 보일 글: 호스트와 길. 물음과 조각은 빼고, %로 적힌 글자는 풀지 않는다 (보이지 않는 글자가 되살아난다)
export function webPlaceOf(url: string): string {
  if (!URL.canParse(url)) return ''
  const u = new URL(url)
  return `${u.host}${u.pathname.replace(/\/$/, '')}`
}

// 바로가기가 가리키는 링크 → 갈 곳 (HC27 ~ HC30). 그릴 때마다 다시 판정하고, 판정이 돌려준 href만 쓴다
export type LinkRow = { id: number; url: string; origin: string; deletedAt: Date | string | null }
const none = (why: string): HomeGo => ({ kind: 'none', why })
export function goOf(row: LinkRow | undefined): HomeGo {
  if (!row) return none('가리키던 링크가 없다')
  if (row.deletedAt) return none('가리키던 링크가 휴지통에 있다 — 링크를 되살리거나 카드를 고친다')
  const v = classifyLink(row.url)
  if (v.kind === 'blocked') return none('가리키던 링크의 주소를 열 수 없다 — 링크 화면에서 고친다')
  const received = row.origin === 'received' ? { received: true as const } : {}
  if (v.kind === 'app') return { kind: 'app', href: v.href, place: v.appName, ...received }
  const u = new URL(v.href)
  if (u.username || u.password) return none('주소에 사용자 이름이나 비밀번호가 들어 있어 열지 않는다')
  return { kind: 'web', href: v.href, place: u.host, ...received }
}
