import { useCallback, useEffect, useRef, useState } from 'react'
import { besideOf, dropDraft, getDocument, isKept, keepDraft, memoryOf, newestDraft, putDocument, type DocDraft, type DocView } from '@/entities/document'
import { heldAt, hold, release, type Why } from '@/shared/draft'

// 문서 하나를 열고 고치는 동안의 상태 (docs/spec/spec-document-card.md 5절 · docs/security/security-documents.md DC6 · DC17 ~ DC19).
// 지키는 것 하나: 친 글은 사람이 버리기 전까지 파일 · 이 브라우저 · 화면 가운데 한 곳에 늘 있다 (apps/core/test/document-random.test.ts).
// base = 이 글을 쓰기 시작할 때 본 파일의 지문. 저장은 늘 이것으로 보내고, 사람이 "내 글로 저장"을 고를 때만 새로 본 지문으로 보낸다
const SAVE_AFTER_MS = 400

const printOf = (v: DocView) => (v.state === 'ready' ? v.print : null)
const textOf = (v: DocView) => (v.state === 'ready' ? v.text : '')

// 내 글 하나. draft = 이 브라우저에 마지막으로 남긴 것 — 지금 글보다 앞의 것일 수 있다. 남았는지는 늘 isKept로 본다
type Mine = { text: string; base: string | null; draft: DocDraft | null }
export type Aside = Mine & { why: Why | null } // 파일의 글을 열면서 옆에 둔 내 글. why = 이 브라우저에 남기지 못한 까닭
export type Doc = {
  file: DocView
  text: string
  base: string | null
  restoredAt: string | null // 되살린 글이 남은 때
  conflict: DocView | null // 본 것과 다른 지금의 파일
  asides: Aside[]
}
const diskOf = (d: Doc) => d.conflict ?? d.file // 아는 것 가운데 가장 새것
const changedIn = (d: Doc) => d.text !== textOf(diskOf(d))

export function useDocument(name: string) {
  const [doc, setDoc] = useState<Doc | null>(null)
  const [failed, setFailed] = useState('') // 처음 읽기를 못 한 까닭
  const [tick, setTick] = useState(0)
  const [unkept, setUnkept] = useState<Why | null>(null) // 브라우저에 남기지 못한 까닭
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  // turn = 저장하거나 다른 글을 연 횟수. 그사이에 물은 "다시 읽기"의 답은 낡은 것이다
  const now = useRef({ doc: null as Doc | null, draft: null as DocDraft | null, alive: true, turn: 0, saving: false, again: false })
  const memory = memoryOf(name) // 저장소에 남기지 못한 글은 이 문서의 기억에. 덮개가 섰다 걷혀도 남고, 닫을 때 브라우저가 묻는다
  const besideMemory = besideOf(name)

  const set = useCallback((next: Doc) => {
    now.current.doc = next
    setDoc(next)
  }, [])

  // 지금의 글과 옆의 글이 이 브라우저에 있나 보고, 없으면 쓴다. 파일과 같은 글은 걷는다. 다 있으면 참
  const keep = useCallback((): boolean => {
    const s = now.current
    if (!s.doc) return true
    const { text, base, asides } = s.doc
    let why: Why | null = null
    if (!changedIn(s.doc) && diskOf(s.doc).state !== 'unreadable') {
      dropDraft(s.draft)
      s.draft = null
    } else if (!isKept(s.draft, text, base)) {
      const kept = keepDraft(name, s.draft, text, base)
      if (kept.draft) s.draft = kept.draft
      why = kept.why
    }
    if (why) hold(memory, { text, base, draft: s.draft } satisfies Mine)
    else release(memory)
    setUnkept(why)

    const beside = asides.map((a): Aside => {
      if (isKept(a.draft, a.text, a.base)) return a.why ? { ...a, why: null } : a
      const kept = keepDraft(name, a.draft, a.text, a.base)
      return { ...a, draft: kept.draft ?? a.draft, why: kept.why }
    })
    const lost = beside.filter((a) => a.why)
    if (lost.length) hold(besideMemory, lost)
    else release(besideMemory)
    if (beside.some((a, i) => a !== asides[i])) set({ ...s.doc, asides: beside })
    return !why && !lost.length
  }, [name, memory, besideMemory, set])

  useEffect(() => {
    const stop = new AbortController()
    const asked = now.current.turn
    setFailed('')
    getDocument(name, stop.signal).then(
      (file) => {
        const s = now.current
        if (stop.signal.aborted || s.turn !== asked) return
        if (s.doc) {
          // 다시 읽기: 칸의 글은 그대로 두고 파일만 새로 안다. 다른 탭이 남긴 글로 바꾸지 않는다
          const d = s.doc
          const same = file.state !== 'unreadable' && d.text === textOf(file)
          if (!changedIn(d) || same) set({ ...d, file, text: textOf(file), base: printOf(file), conflict: null, restoredAt: null })
          else set({ ...d, file, conflict: file.state === 'unreadable' || d.base !== printOf(file) ? file : null })
          return void keep()
        }
        const left = heldAt<Mine>(memory)
        let draft = left ? left.draft : newestDraft(name)
        // 파일과 같아진 글은 걷는다
        while (!left && draft && file.state !== 'unreadable' && draft.text === textOf(file)) {
          dropDraft(draft)
          const next = newestDraft(name)
          draft = next?.key === draft.key ? null : next
        }
        s.draft = draft
        const mine = left ?? draft
        const conflict = mine && (file.state === 'unreadable' || mine.base !== printOf(file)) ? file : null
        set({ file, text: mine?.text ?? textOf(file), base: mine ? mine.base : printOf(file), restoredAt: draft?.savedAt ?? null, conflict, asides: heldAt<Aside[]>(besideMemory) ?? [] })
      },
      (e: unknown) => {
        if (stop.signal.aborted) return
        const why = e instanceof Error ? e.message : '까닭 모름'
        if (now.current.doc) setNote(`다시 읽지 못했다 — ${why}`)
        else setFailed(why)
      },
    )
    return () => stop.abort()
  }, [name, tick, memory, besideMemory, set, keep])

  useEffect(() => {
    const t = window.setTimeout(keep, SAVE_AFTER_MS)
    return () => window.clearTimeout(t)
  }, [doc?.text, keep])
  useEffect(() => {
    const s = now.current
    s.alive = true
    window.addEventListener('pagehide', keep)
    return () => {
      s.alive = false
      window.removeEventListener('pagehide', keep)
      keep() // 떠날 때 · 덮개가 설 때
    }
  }, [keep])

  function onText(text: string) {
    const s = now.current
    if (!s.doc) return
    setNote('')
    set({ ...s.doc, text })
  }

  // over = 사람이 지금 파일을 보고 "내 글로 저장"을 골랐다 → 그 파일의 지문으로.
  // 저장하는 중이면 답이 온 뒤 그때의 글로 이어서 저장한다
  async function save(text: string, over = false): Promise<boolean> {
    const s = now.current
    if (!s.doc) return false
    if (s.doc.text !== text) set({ ...s.doc, text })
    keep()
    if (s.saving) {
      s.again = true
      return false
    }
    const base = over && s.doc.conflict ? printOf(s.doc.conflict) : s.doc.base
    s.saving = true
    s.again = false
    s.turn++
    setBusy(true)
    const r = await putDocument(name, text, base)
    s.saving = false
    s.turn++
    const again = s.again
    s.again = false
    // 다른 곳에서 같은 글로 저장했으면 저장된 것과 같다
    const file: DocView | null = r.state === 'saved' ? { state: 'ready', text, ...r.saved } : r.state === 'changed' && r.now.state === 'ready' && r.now.text === text ? r.now : null
    if (file) set({ ...s.doc, file, base: printOf(file), conflict: null, restoredAt: null })
    else if (r.state === 'changed') set({ ...s.doc, conflict: r.now })
    keep() // 답을 보고 걷는다. 기다리는 사이에 더 친 글은 새 지문과 함께 남는다
    if (!s.alive) return file !== null
    setBusy(false)
    const more = changedIn(s.doc)
    if (file && more && again) return save(s.doc.text)
    setNote(file ? (more ? '누른 때의 글까지 저장했다. 그 뒤에 친 글은 아직 저장하지 않았다' : '저장했다') : r.state === 'failed' ? `저장하지 못했다 — ${r.why}. 글은 칸에 그대로 있다` : '')
    return file !== null
  }

  // 파일의 글을 연다. 내 글은 옆에 두고, 버리기 전에는 이 브라우저에서도 걷지 않는다
  function openFile() {
    const s = now.current
    if (!s.doc?.conflict || s.saving) return // 저장의 답이 이 글 위에 얹히지 않게
    const { conflict, text, base, asides } = s.doc
    const mine: Aside[] = changedIn(s.doc) ? [{ text, base, draft: s.draft, why: null }] : []
    if (!mine.length) dropDraft(s.draft)
    s.draft = null
    s.turn++
    setNote('')
    set({ file: conflict, text: textOf(conflict), base: printOf(conflict), restoredAt: null, conflict: null, asides: [...mine, ...asides] })
    keep()
  }
  // 옆에 둔 글을 버린다
  function dropAside(at: Aside) {
    const s = now.current
    if (!s.doc) return
    dropDraft(at.draft)
    set({ ...s.doc, asides: s.doc.asides.filter((a) => a !== at) })
    keep()
  }
  // 저장하지 않은 글을 버리고 파일의 글로
  function discard() {
    const s = now.current
    if (!s.doc || s.saving) return
    const file = diskOf(s.doc)
    dropDraft(s.draft)
    s.draft = null
    s.turn++
    setNote('')
    set({ ...s.doc, file, text: textOf(file), base: printOf(file), restoredAt: null, conflict: null })
    keep()
  }
  function discardAll() {
    discard()
    for (const a of now.current.doc?.asides ?? []) dropAside(a)
  }

  function reload() {
    keep()
    setTick((n) => n + 1)
  }

  const changed = !!doc && changedIn(doc)
  return { doc, failed, reload, changed, dirty: changed || !!doc?.asides.some((a) => a.why), unkept, note, busy, onText, save, keep, openFile, dropAside, discard, discardAll }
}
