// 쓰다 만 글 하나의 꼴과 쓰는 규칙. 무엇의 글인지는 모른다 — 열쇠는 놓인 자리가 준다
import { drop, local, newId, put, readRaw, type Area, type Why } from './store'

// rev = 이 저장의 이름, over = 이 저장이 덮은 것의 이름 (다른 탭이 내 글을 보고 썼는지 가른다). 옛 글에는 둘 다 없다
export type Draft = { text: string; savedAt: string; rev?: string; over?: string }
type DraftArea = Area<'getItem' | 'setItem' | 'removeItem'>
export type Put = { raw: string | null; why: Why | null }

export function parseDraft(raw: string | null): Draft | null {
  try {
    const v = JSON.parse(raw ?? 'null') as Draft | null
    if (v && typeof v === 'object' && typeof v.text === 'string' && v.text !== '' && typeof v.savedAt === 'string') return v
  } catch {
    // 꼴이 다르면 없는 것으로 (지우지는 않는다 — 다음 저장이 덮어쓴다)
  }
  return null
}

// 견주지 않고 쓴다. 빈 글이면 열쇠를 지운다 — 빈 값을 남기지 않게
export function putDraft(key: string, text: string, area: DraftArea = local): Put {
  if (text === '') return { raw: null, why: drop(key, area) }
  const over = parseDraft(readRaw(key, area))?.rev
  const raw = JSON.stringify({ text, savedAt: new Date().toISOString(), rev: newId(), ...(over && { over }) } satisfies Draft)
  return { raw, why: put(key, raw, area) }
}

// 쓰기 바로 앞에 다시 읽어 견준다. seen = 이 탭이 마지막으로 읽거나 쓴 날 글. 그사이 다른 글이 들어왔으면 덮지 않고 'other'.
// 저장된 것이 사라졌으면(다른 탭이 비움) 덮을 것이 없으니 그대로 쓴다
export function commitDraft(key: string, text: string, seen: string | null, area: DraftArea = local): Put | 'other' {
  const now = readRaw(key, area)
  const theirs = now === seen ? null : parseDraft(now)
  if (theirs?.text === text) return { raw: now, why: null }
  return theirs ? 'other' : putDraft(key, text, area)
}
