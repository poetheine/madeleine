/// <reference path="./swiper-jsx.d.ts" />
// swiper-container · swiper-slide의 JSX 형 (swiper-jsx.d.ts): 이 입구를 부르는 앱에 함께 든다
export { Ask } from './Ask'
export { Button, ButtonProvider, type ButtonAdapter, type ButtonProps } from './Button'
export { Card } from './Card'
export { Cells, CellsProvider, NO_CELLS, useCells, useLoadCells, type LoadCells } from './cells'
export { ColorPick, colorName, hexOf, type Swatch } from './ColorPick'
export { DataTable, type Column } from './DataTable'
export { ActionGap, Head } from './Head'
export { Legend, type LegendItem } from './Legend'
export { leaveFirst, useLeaveGuard, type Asked, type LeaveGuard } from './leave'
export { Loadable, Opened, reachOf, ReadFailed, Reads } from './Loadable'
export { ServerCommandProvider, ServerDown, serverDownNotice } from './ServerDown'
export { CaptureHidden } from './CaptureHidden'
// 떠 있는 스크롤바(ScrollArea)는 #198에서 @madeleine/shell로 옮겼다 — 셸의 옆 패널도 쓰고, 셸은 foundry에 기대지 않는다. 구현은 셸의 한 벌이고 여기서는 다시 내보내기만.
// 꾸러미 이름(@madeleine/shell)이 아니라 상대 경로인 까닭: foundry의 의존에 셸이 아직 없다 — 더하려면 설치(작업 공간 연결)라 작가 답을 기다린다
export { ScrollArea } from '../../../../shell/src/ui/ScrollArea.tsx'
