import { MASK, mockSessionRoot } from '@madeleine/foundry/lib'
import { CaptureHidden } from '@madeleine/foundry/ui'
import type { SessionInfo } from '../model/types'
import { rangeText, sizeText } from './parts'

// 갈무리 보기의 고른 세션 (plan-capture-safe 걸음 3 · 정한 것 6 · 8): 머리는 가림 글자 id · 목업 등록 이름 · 때 · 크기, 본문은 숨김 한 줄.
// 세션 줄을 읽지 않는다 (useSessionWindow를 부르지 않음) — 받아 놓고 가리지 않고, 처음부터 요청하지 않는다
export function SessionCaptureView({ session, seed }: { session: SessionInfo; seed: number }) {
  return (
    <article className="sessions__view" aria-label={`세션 ${MASK}`}>
      <header className="sessions__view-head">
        <h3 className="sessions__view-title">
          <code title={MASK}>{MASK}</code>
          <span className="muted"> · {mockSessionRoot(seed, session.root)}</span>
        </h3>
        <p className="sessions__view-meta">
          <span>{rangeText(session.first, session.last)}</span>
          <span>{sizeText(session.size)}</span>
        </p>
      </header>
      <CaptureHidden what="세션 본문" />
    </article>
  )
}
