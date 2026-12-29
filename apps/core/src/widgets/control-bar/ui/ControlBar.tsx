import { OpenTabs, openTabId, PageDrawer } from '@madeleine/shell'
import { useId, useRef, useState } from 'react'
import { CaptureCover } from '@madeleine/foundry/capture-view'
import { useMock, useRect } from '@madeleine/foundry/lib'
import { usePersona } from '@madeleine/foundry/persona'
import { sizeMemory } from '@/shared/size-memory'

const HEIGHT = sizeMemory('top-drawer.height') // 칸 · 페르소나로 나누지 않는다

// 위 탭 줄 (본문 오른쪽 위).
// 탭을 누르면 탭 줄 바로 아래에서 Drawer가 내려온다. 같은 탭 = 닫기, 다른 탭 = 그 칸.
// 칸은 지금 페르소나 정의의 tabs (작가: 수집 · 이슈 · 빌드, 트레이더: 봇 상태 넷). 연결 안 된 칸은 막혀 있다 (ready: false).
// 서랍은 위 줄 안에 그린다 — 위 줄이 숨는 화면(집중 모드 · 에이전트 공간)에서는 함께 숨는다
export function ControlBar() {
  const SLOTS = usePersona().tabs
  const mock = useMock()
  const covered = mock.on && !mock.forced // 갈무리 보기: 칸의 몸(수집 · 이슈 · 빌드 …)은 아직 갈무리 준비가 안 됐다 — 덮개 (app/capture-ready.ts와 같은 규칙)
  const id = useId()
  const barRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState<string | null>(null)
  const slot = SLOTS.find((s) => s.key === open)

  // Drawer는 탭 줄 바로 아래에서 열림 (탭 줄이 스크롤로 올라가도 헤더 밑으로는 들어가지 않게)
  const edge = useRect(barRef, open !== null)
  const top = edge ? `max(var(--app-top), ${edge.bottom + 4}px)` : null

  if (!SLOTS.length) return null // 칸이 없는 판에는 줄도 없다
  return (
    <>
      <div ref={barRef} className="control-bar">
        <OpenTabs
          id={id}
          label="작업 칸"
          tabs={SLOTS.map((s) => ({ key: s.key, face: s.name, disabled: !s.ready, label: s.ready ? undefined : `${s.name} (준비 중)`, title: s.ready ? undefined : `${s.name} — 준비 중` }))}
          open={open}
          onOpen={setOpen}
        />
      </div>
      <PageDrawer
        open={!!slot}
        from="top"
        name={slot?.name ?? ''}
        buttonId={openTabId(id, open ?? '')}
        onClose={() => setOpen(null)}
        backdrop
        height={HEIGHT}
        style={top === null ? undefined : { top, maxHeight: `min(var(--top-drawer-max-h), calc(100vh - ${top} - var(--app-bottom) - 8px))` }}
      >
        {covered ? <CaptureCover /> : slot?.body}
      </PageDrawer>
    </>
  )
}
