import type { ReactNode } from 'react'
import { StatusBar } from '@madeleine/shell'
import { CapturePill } from '@madeleine/foundry/capture-view'
import { SITE } from '@/shared/config'
import { usePersona } from '@madeleine/foundry/persona'

// Madeleine 상태바의 내용 (틀은 @madeleine/shell의 StatusBar, docs/plan/plan-shell-package.md 3-5 #30 ~ #32):
// 왼쪽 칸들(페르소나 칸 · 원천)과 오른쪽 끝 값은 지금 페르소나 정의가 주고, 표시(marks)는 갈무리 보기 알약 · 개발 사이트 표지.
// 옛 "목업 표시 중" 한 줄 알림은 갈무리 보기 알약으로 합쳤다 (plan-capture-safe 정한 것 2 · 15 — 값이 앱 전체에 하나라 페르소나와 상관없이 보인다)
// children = 묶음이 끼우는 칸 (app/part.ts Pieces.status): 맨 오른쪽이라 페르소나가 바뀌어도 자리가 같다
export function PersonaStatusBar({ children }: { children?: ReactNode }) {
  const { StatusItems, statusEnd } = usePersona()
  return (
    <StatusBar
      items={<StatusItems />}
      marks={
        <>
          <CapturePill />
          {/* 개발 사이트에만: 쓰는 사이트(43712)와 헷갈리지 않게 (docs/spec/spec-two-sites.md) */}
          {SITE.id === 'team' && <span className="status-bar__item status-bar__note">개발 {SITE.web}</span>}
        </>
      }
      end={statusEnd ?? `localhost:${SITE.web}`}
      last={children}
    />
  )
}
