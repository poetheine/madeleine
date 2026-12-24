import { matchPath } from 'react-router'
import { SLOT } from '@madeleine/foundry/part'
import { ASSEMBLY, pathsOf } from './assembly'

// 갈무리 보기의 "갈무리 준비됨" 화면 (plan-capture-safe 정한 것 12 · 13 — 걸음 4 덮개를 당김). 선언에 captureReady가 없는 화면은 켬일 때 본문 대신 덮개 한 줄이 선다 — 기본이 가림.
// 표시를 선언에 두는 까닭: 덮인 화면은 그리지 않아야(요청도 안 나가야) 하는데, 화면이 스스로 표시를 올리려면 먼저 그려져야 한다 — 그래서 그리기 전에 주소로 가른다
const READY = ASSEMBLY.screens.filter((s) => s.captureReady).flatMap(pathsOf)

// home = 상황의 홈 (선언에 없는 주소 — app/situation.tsx). 상황 아래의 나머지는 페르소나의 것과 같게 선언을 따른다
export const isCaptureReady = (pathname: string, bases: readonly string[], home?: string) =>
  pathname === home || READY.some((path) => (path.startsWith(SLOT) ? bases.some((b) => matchPath(path.replace(SLOT, b), pathname)) : matchPath(path, pathname)))
