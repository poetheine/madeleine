// 페르소나 id → 옆 패널 고리 (선언의 sideLinks). 묶음(assembly.ts)이 다 모은 뒤 한 번 적는다 — 넘기는 자리(hops.tsx)가 묶음을 바로 부르면 고리가 돌아 이 자리를 둔다
import type { PartPersona, SideLinkTo } from '@madeleine/foundry/part'

let list: readonly PartPersona[] = []
export const keepSideLinks = (personas: readonly PartPersona[]) => {
  list = personas
}
export const sideLinksOf = (id: string): ((scope: string) => SideLinkTo[]) | undefined => list.find((p) => p.def.id === id)?.sideLinks
