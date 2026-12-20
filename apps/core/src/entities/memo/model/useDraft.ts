import { useMock } from '@madeleine/foundry/lib'
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { flushDraft, useDraft } from '@/shared/draft'
import { draftKey, moveLegacyDraft } from './draft'
import { addMemo, byNew, forget, goneOf, hasMemos, KEPT_PREFIX, listMemos, saveMemo, type Memo, type Saved } from './kept'
import { moveNow, moveSoon, openMove, watchMove, type MoveState } from './move'

// 같은 화면 안에서 남긴 메모가 바뀌었음을 알린다 (storage 사건은 다른 탭에만 온다). 글은 싣지 않는다
const watchers = new Set<() => void>()
const tell = () => watchers.forEach((f) => f())
export const tellKept = () => {
  tell()
  moveSoon()
}
watchMove(tell) // 옮기기가 바꾼 것도 같은 길로

// 남긴 메모 (페르소나 · 공통 메모). 여럿을 주면 한 목록으로. 다른 탭이 바꾼 것도 따라온다
export function useKeptMemos(...personas: string[]): Memo[] {
  const read = () => personas.flatMap((p) => listMemos(p)).sort(byNew)
  const [memos, setMemos] = useState(read)
  useKeptChange(() => setMemos(read()))
  return memos
}
// 이 입력부가 떠 있는 동안 남긴 메모를 뒤에서 옮긴다. 갈무리 보기를 켜면 멈춘다
export function useMemoMove(...personas: string[]): MoveState {
  const { on } = useMock()
  const key = personas.join(' ')
  useLayoutEffect(() => (on ? undefined : openMove(key.split(' '))), [on, key])
  return useSyncExternalStore(watchMove, moveNow)
}
// 남긴 것이 이 브라우저에만 있나 (옮길 곳이 없는 사이트)
export const useOnlyHere = () => useSyncExternalStore(watchMove, () => moveNow().reach === 'here')
// 누구의 것이든 남긴 메모가 있나 (첫 화면의 안내)
export function useHasMemos(): boolean {
  const [has, setHas] = useState(() => hasMemos())
  useKeptChange(() => setHas(hasMemos()))
  return has
}
function useKeptChange(onChange: () => void) {
  const now = useRef(onChange)
  now.current = onChange
  useEffect(() => {
    const read = () => now.current()
    const onStorage = (e: StorageEvent) => {
      const gone = e.key !== null && e.newValue !== null ? goneOf(e.key) : null
      if (gone) forget(gone) // 다른 탭이 지웠다
      if (gone || e.key === null || e.key.startsWith(KEPT_PREFIX)) read()
    }
    watchers.add(read)
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', read)
    window.addEventListener('focus', read)
    return () => {
      watchers.delete(read)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('pageshow', read)
      window.removeEventListener('focus', read)
    }
  }, [])
}

// 메모의 쓰다 만 글 — 홈 · `/memo` · 공통 메모 서랍이 같이 쓴다. 글을 지키는 일은 shared/draft가, 남기기와 갈라진 글이 갈 곳(새 메모 줄)은 여기가 맡는다.
// 처음 그릴 때의 페르소나로 박는다 — 바뀌면 부르는 쪽이 key로 다시 그린다
export function useMemoDraft(persona: string) {
  useState(() => {
    flushDraft(draftKey(persona))
    moveLegacyDraft(persona) // 나누기 전의 옛 글 하나. 두 번 불려도 같다 (StrictMode)
  })
  const row = useRef<Memo | null>(null) // 다른 탭과 갈라져 새 줄로 남긴 이 칸의 글
  const save = (text: string, otherTab: boolean) => (row.current ? saveMemo(row.current, text) : addMemo(persona, text, otherTab))
  const { clear, ...draft } = useDraft(draftKey(persona), {
    split(text) {
      const saved = save(text, true)
      if (!saved.ok) return saved.why
      row.current = saved.memo
      tellKept()
      return null
    },
    has: (text) => listMemos(persona).some((m) => m.text === text),
  })

  function empty() {
    row.current = null
    clear()
  }
  // 정말 남았을 때만 칸을 비운다
  function keep(text: string): Saved {
    const saved = save(text, false)
    if (saved.ok) {
      empty()
      tellKept()
    } else if (text !== draft.text) draft.onText(text)
    return saved
  }
  return { ...draft, clear: empty, keep }
}
