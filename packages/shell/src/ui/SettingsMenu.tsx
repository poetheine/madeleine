import { Icon, type IconName } from '@madeleine/icons'
import type { ReactNode } from 'react'
import { useLocation } from '../router'
import { Menu } from './Menu'

// 톱니 메뉴 (plan-shell-package.md 3-2 #15): 활동 막대 맨 아래, 아이콘 오른쪽으로 펼침.
// 셸은 메뉴 틀 · 펼치는 자리 · 밝게 규칙만 — 항목은 앱이 준다 (Madeleine: 설정… · 페르소나 관리 · 집중 모드 배경 영상 · 자리만인 두 줄)

// 항목 셋: 보통(고르면 onSelect, disabled면 자리만) · 체크(켬 · 끔 표시 note) · 가름줄
export type ShellMenuEntry =
  | { kind: 'item'; key: string; icon?: IconName; label: string; onSelect?: () => void; disabled?: boolean }
  | { kind: 'check'; key: string; icon?: IconName; label: string; checked: boolean; onSelect: () => void; note?: ReactNode }
  | { kind: 'separator'; key: string }

export type ShellSettings = {
  label?: string // 메뉴 머리 · 단추 이름표 (기본 "설정")
  items: ShellMenuEntry[]
  onOpen?: () => void // 메뉴를 열 때마다 (항목에 쓸 것을 그때 읽는다)
  activePaths?: string[] // 이 주소에 있으면 톱니를 밝게 (Madeleine: 설정 · 페르소나 관리 화면)
}

export function SettingsMenu({ label = '설정', items, activePaths, onOpen }: ShellSettings) {
  const active = !!activePaths?.includes(useLocation().pathname)
  return (
    <Menu
      heading={label}
      side="right"
      onOpen={onOpen}
      button={{ className: `nav__settings${active ? ' active' : ''}`, label, title: label, face: <Icon name="settings" grid={20} /> }}
      entries={items.map((e) =>
        e.kind === 'separator'
          ? e
          : {
              ...e,
              body: (
                <>
                  {e.icon && <Icon name={e.icon} />}
                  {e.label}
                  {e.kind === 'check' && e.note != null && <span className="side-title__note">{e.note}</span>}
                </>
              ),
            },
      )}
    />
  )
}
