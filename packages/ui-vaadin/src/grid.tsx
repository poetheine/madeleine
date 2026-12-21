import './statistics-off.ts'
import { Grid } from '@vaadin/react-components/Grid.js'
import { GridColumn } from '@vaadin/react-components/GridColumn.js'
import type { ComponentType } from 'react'
import './grid.css'

// Vaadin Grid의 입구 (docs/security/security-vaadin-grid.md VG1 · VG2 · VG5 · VG9 · VG11, 이슈 #200). 앱은 이 파일을 import()로 늦게 부른다 — 첫 묶음에 들지 않게.
// 위의 import 차례가 뜻이다: 통계를 끄는 줄이 Grid의 등록보다 먼저 (VA20 · VA22).
// 부르는 파일은 Grid.js · GridColumn.js 둘뿐 (VG2 — all-imports · lit · 나무 · 거르기 · 고르기 열은 부르지 않는다).
// 속성은 이름으로 골라 넘긴다 (VA24와 같은 까닭): 칸은 React 렌더러로만 그린다(VG5 — path · 웹 컴포넌트의 renderer를 넘기는 길이 없다),
// 끌기 · 놓기(VG9) · 여럿 고르기(VG14) · 툴팁(VG11) 자리는 없다. 줄은 늘 id로 견준다 (VG10 — itemIdPath="id")

type Item = { id: string | number }

export type GridCellProps<T> = { item: T }
export type GridColumnDef<T> = {
  key: string // React 열쇠 — 고정 낱말
  header: string // 열 머리 — 고정 낱말 (VG6)
  cell: ComponentType<GridCellProps<T>> // 칸 — React 글 노드로 (VG5). 모듈 밖에서 한 번 만든 부품을 준다 (화면 상태는 문맥으로) — 그릴 때마다 새 부품이면 칸이 다시 붙는다
  width?: string
  flexGrow?: number
  autoWidth?: boolean
}

type Props<T extends Item> = {
  items: T[] // 메모리의 배열 (VG4 — dataProvider로 /api를 부르지 않는다)
  columns: GridColumnDef<T>[]
  details?: ComponentType<GridCellProps<T>> // 줄 아래 칸 (row details)
  openIds?: readonly T['id'][] // 줄 아래 칸이 열린 줄 — id로 (VG10)
  onRowClick?: (item: T) => void // 줄을 누름 — 여닫기만 걸 것 (VG7)
  label: string // 화면 읽기의 이름 — 고정 낱말 (VG6)
  className?: string
  allRowsVisible?: boolean
}

export function GridVaadin<T extends Item>({ items, columns, details: Details, openIds = [], onRowClick, label, className, allRowsVisible = false }: Props<T>) {
  const open = items.filter((i) => openIds.includes(i.id))
  return (
    <Grid<T>
      className={className}
      items={items}
      itemIdPath="id"
      accessibleName={label}
      allRowsVisible={allRowsVisible}
      theme="no-border wrap-cell-content"
      detailsOpenedItems={open}
      rowDetailsRenderer={(Details ?? null) as never} // 같은 부품을 그대로 — 그릴 때마다 새 함수면 칸이 다시 붙어 초점을 잃는다
      onClick={(e) => {
        // 칸 안의 단추 · 고리 · 입력을 누른 것은 줄 누름이 아니다
        const path = e.nativeEvent.composedPath() as HTMLElement[]
        if (path.some((el) => el instanceof HTMLElement && el.matches?.('button, a, input, label, summary, vaadin-button, [role="button"]'))) return
        const grid = e.currentTarget as unknown as { getEventContext: (ev: Event) => { item?: T; section?: string } }
        const { item, section } = grid.getEventContext(e.nativeEvent)
        if (item && section === 'body') onRowClick?.(item)
      }}
    >
      {columns.map(({ key, header, cell: Cell, width, flexGrow, autoWidth }) => (
        <GridColumn<T> key={key} header={header} width={width} flexGrow={flexGrow} autoWidth={autoWidth} renderer={Cell as never} />
      ))}
    </Grid>
  )
}
