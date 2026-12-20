// 세트 볼트 쓰기 스위치 (이슈 #85 걸음 2 — 인터뷰 노트 하나 새로 만들기 · 걸음 3 카드 노트 고치기). DB가 아니라 파일이라 DB 막이와 따로 켠다.
// 개발 사이트: MADELEINE_SET_WRITE가 정확히 'on'일 때만 (DB 쓰기 막이와 같은 결) · 쓰는 사이트: 늘 됨.
// 어느 사이트인지는 이 묶음이 셈하지 않는다 — core-api가 판정한 값(PartSite)을 묶음을 열 때 받는다 (이슈 #156 걸음 6에서 core-api gate/origin.ts에서 옮김)
import type { PartSite } from '@madeleine/gate'

export const setWriteOnOf = (site: PartSite, write: string | undefined) => site.id !== 'team' || write === 'on'
export const SET_WRITE_OFF_REASON = '개발 사이트는 세트 볼트에 쓰지 않는다 (쓰기 시험은 임시 세트 볼트에서, MADELEINE_SET_WRITE=on으로 API를 켠다)'
export const setWriteDenyReason = (on: boolean): string | null => (on ? null : SET_WRITE_OFF_REASON)
