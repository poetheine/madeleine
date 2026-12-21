import { SideGroup, SideLink } from '@madeleine/shell'
import type { SideGroupTo } from './side-panel'

// 옆 패널의 몸 = 묶음들 (고리는 이미 앞머리를 채운 주소). 지금 주소와 같은 고리가 활성.
// 화면이 준 묶음(side-panel.ts screenSideOf, #201)과 데이터로 만드는 페르소나의 몸(personas/spec/fromSpec.tsx)이 같이 쓴다
export function SideGroups({ groups, pathname }: { groups: SideGroupTo[]; pathname: string }) {
  return (
    <>
      {groups.map((g) => (
        <SideGroup key={g.label} label={g.label}>
          {g.items.map((i) => (
            <SideLink key={i.to} to={i.to} active={pathname === i.to}>
              {i.label}
            </SideLink>
          ))}
        </SideGroup>
      ))}
    </>
  )
}
