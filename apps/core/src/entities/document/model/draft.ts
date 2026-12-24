import { browserKey } from '@madeleine/browser-keys'
import { drop, heldAt, keysOf, local, newId, put, readRaw, type Why } from '@/shared/draft'

// 저장하지 않은 글을 이 브라우저에 지킨다 (docs/security/security-documents.md DC17 ~ DC19). 글과 함께 **처음 본 파일의 지문**(base)을 남긴다 —
// 되살린 옛 글이 그사이 바뀐 파일을 말없이 덮지 않게. 저장됨 · 파일과 같아짐 · 버리기에서만 걷고, 저절로 지우는 날수는 없다.
// 열쇠는 쓰는 자리마다 하나다: 다른 탭이 먼저 고친 열쇠는 덮지 않고 새 열쇠에 쓴다. 남은 것은 다음에 열 때 새것부터 되살아난다
export type DocDraft = { key: string; raw: string; text: string; base: string | null; savedAt: string }
type Area = NonNullable<Parameters<typeof keysOf>[1]> & typeof local

const prefix = (name: string) => browserKey(`document.draft.${name}.`)

function parse(key: string, raw: string | null): DocDraft | null {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<DocDraft> | null
    if (raw !== null && v && typeof v.text === 'string' && (v.base === null || typeof v.base === 'string') && typeof v.savedAt === 'string') return { key, raw, text: v.text, base: v.base, savedAt: v.savedAt }
  } catch {
    // 꼴이 다르면 없는 것으로 (지우지 않는다)
  }
  return null
}

// 저장소에 남기지 못한 글이 드는 이 탭의 기억의 이름 — 치던 글 · 옆에 둔 글들
export const memoryOf = (name: string) => `document:${name}`
export const besideOf = (name: string) => `${memoryOf(name)}:beside`

const draftsOf = (name: string, area: Area = local) => keysOf(prefix(name), area).flatMap((k) => parse(k, readRaw(k, area)) ?? [])

// 파일과 다른 쓰다 만 글이 하나라도 있나: 이 브라우저에 남은 것 모두와 이 탭의 기억에만 있는 것 (DC29). 보기만 한다
export function hasUnsaved(name: string, fileText: string): boolean {
  const held = heldAt<{ text: string }>(memoryOf(name))
  return [...draftsOf(name), ...(held ? [held] : []), ...(heldAt<{ text: string }[]>(besideOf(name)) ?? [])].some((d) => d.text !== fileText)
}

export function newestDraft(name: string, area: Area = local): DocDraft | null {
  return draftsOf(name, area).reduce<DocDraft | null>((best, d) => (best === null || d.savedAt > best.savedAt ? d : best), null)
}

// 지금 글이 정말 남아 있나. 앞의 글이 남은 것 · 다른 탭이 버리거나 고친 것은 남은 것이 아니다
export const isKept = (was: DocDraft | null, text: string, base: string | null, area: Area = local) => was !== null && was.text === text && was.base === base && readRaw(was.key, area) === was.raw

// was = 이 자리가 마지막으로 읽거나 쓴 것 (없으면 새 열쇠)
export function keepDraft(name: string, was: DocDraft | null, text: string, base: string | null, area: Area = local): { draft: DocDraft; why: null } | { draft: null; why: Why } {
  const now = was && readRaw(was.key, area)
  const key = was && (now === null || now === was.raw) ? was.key : prefix(name) + newId()
  const savedAt = new Date().toISOString()
  const raw = JSON.stringify({ text, base, savedAt })
  const why = put(key, raw, area)
  return why ? { draft: null, why } : { draft: { key, raw, text, base, savedAt }, why: null }
}

// 그사이 다른 탭이 쓴 것은 지우지 않는다
export function dropDraft(was: DocDraft | null, area: Area = local) {
  if (was && readRaw(was.key, area) === was.raw) drop(was.key, area)
}
