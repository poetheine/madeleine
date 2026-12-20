import { memo, startTransition, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { cachedRuns, requestRuns, watchNear } from './code-color'
import { colorableLang } from './code-lang'
import { matchRanges, splitCode, type CodePiece, type CodeRuns } from './code-runs'

// 코드 블록 속 글 (spec-conversation-viewers 16절): 화면 가까이 오면 색을 부탁하고, 오기 전 · 실패하면 글 그대로.
// 색 조각은 React 요소로만 그린다 (HTML로 끼워 넣지 않음). 글자색만 바꾼다 — 굵기 · 기울임을 바꾸지 않아 글 폭과 높이가 그대로

const SETTLE_MS = 400 // 이미 색이 있는 글이 바뀌면 (흘러 들어오는 글) 이만큼 멎은 뒤에 다시 부탁한다

const NO_RUNS: CodeRuns = { styles: [], runs: [] }

function Pieces({ pieces, styles }: { pieces: CodePiece[]; styles: CodeRuns['styles'] }) {
  return pieces.map((p) =>
    p.style < 0 ? (
      p.text
    ) : (
      <span key={p.start} className="rich-text__tok" style={{ '--tok-light': styles[p.style][0], '--tok-dark': styles[p.style][1] } as CSSProperties}>
        {p.text}
      </span>
    ),
  )
}

export const CodeText = memo(function CodeText({ lang: name, text, pattern }: { lang: string; text: string; pattern: RegExp | null }) {
  const ref = useRef<HTMLElement>(null)
  const lang = useMemo(() => colorableLang(name, text), [name, text])
  const [got, setGot] = useState<{ lang: string; text: string; runs: CodeRuns } | null>(() => {
    const hit = lang && cachedRuns(lang, text)
    return lang && hit ? { lang, text, runs: hit } : null
  })
  // 글이 뒤에 더 붙은 동안에는 앞의 색을 그대로 쓴다 (나머지는 기본 글자색)
  const runs = got && got.lang === lang && text.startsWith(got.text) ? got.runs : null
  const fresh = runs !== null && got?.text === text
  const colored = useRef(false)
  colored.current = got !== null

  useEffect(() => {
    const el = ref.current
    if (!lang || fresh || !el) return
    let cancel: (() => void) | undefined
    const ask = () => {
      cancel = requestRuns(lang, text, (r) => {
        stop()
        if (r) startTransition(() => setGot({ lang, text, runs: r }))
      })
    }
    const stop = watchNear(el, (near) => {
      cancel?.()
      cancel = undefined
      if (!near) return
      if (!colored.current) return ask()
      const t = window.setTimeout(ask, SETTLE_MS)
      cancel = () => window.clearTimeout(t)
    })
    return () => {
      stop()
      cancel?.()
    }
  }, [lang, text, fresh])

  const segments = useMemo(() => splitCode(text, (runs ?? NO_RUNS).runs, matchRanges(text, pattern)), [text, runs, pattern])
  const styles = (runs ?? NO_RUNS).styles
  return (
    <code ref={ref} data-colored={fresh || undefined}>
      {segments.map((s) =>
        s.mark ? (
          <mark key={s.start} className="rich-text__mark">
            <Pieces pieces={s.pieces} styles={styles} />
          </mark>
        ) : (
          <Pieces key={s.start} pieces={s.pieces} styles={styles} />
        ),
      )}
    </code>
  )
})
