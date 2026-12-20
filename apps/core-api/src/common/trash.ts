import { inApp, isTableApp, type TableApp } from '@madeleine/db'
import type { TrashEntry } from '@madeleine/gate'

// 공용 휴지통(GET /api/trash)의 줄 모양(TrashEntry)은 묶음도 보태므로 @madeleine/gate에 있다

// 붙일 것이 있을 때만 지운 때 최근 것부터 다시 늘어놓는다 (없으면 공용 목록 그대로)
const timeOf = (v: unknown) => {
  const t = v instanceof Date ? v.getTime() : Date.parse(String(v))
  return Number.isFinite(t) ? t : 0
}
export function withMoreTrash<T extends { row: Record<string, unknown> }>(items: T[], extra: TrashEntry[]): (T | TrashEntry)[] {
  if (!extra.length) return items
  return [...items, ...extra].sort((a, b) => timeOf(b.row.deletedAt) - timeOf(a.row.deletedAt))
}

// 되살리기 길의 ?app= (휴지통 화면이 지금 주소의 앱을 붙인다): 없으면 따지지 않음(null), 모르는 앱이면 400, 그 앱의 휴지통 줄이 아니면 403
export function appScopeDeny(rowApp: TableApp, asked: string | undefined): { status: 400 | 403; detail: string } | null {
  if (asked === undefined) return null
  if (!isTableApp(asked)) return { status: 400, detail: '모르는 앱' }
  return inApp(rowApp, asked) ? null : { status: 403, detail: `이 줄은 ${asked} 앱의 휴지통에 없다` }
}
