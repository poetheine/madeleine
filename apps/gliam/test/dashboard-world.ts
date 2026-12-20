// 진척 파일 시험의 지어낸 원고 저장소 (fixtures/writing — 책 · 글 · 이슈 이름 모두 지어낸 것): 다 있음 · 관문만 · 파일 없음 · 꼴 틀림 · 책 폴더 밖 · 칸 없음.
// 늘 임시 폴더에 옮겨 놓고 쓴다. 작가의 원고 저장소(MADELEINE_WRITING_ROOT의 기본값)를 부르지 않는다
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readDashboard } from '../api/dashboard'
import type { Dashboard, DashboardAnswer } from '../src/entities/dashboard'

export type BookLine = { id: string; title: string; status: string; version: string; path: string; dashboard?: string }
// new URL(…, import.meta.url)로 적지 않는다 — 브라우저 꼴의 시험 환경에서는 파일 주소가 아닌 것으로 바뀐다
const SAMPLE = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/writing/books')
const temps: string[] = []
export const sweep = () => {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true })
}
export function world() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'gliam-dash-')))
  temps.push(root)
  const dir = join(root, 'books')
  cpSync(SAMPLE, dir, { recursive: true })
  const books = JSON.parse(readFileSync(join(dir, 'books.json'), 'utf8')) as BookLine[]
  return {
    root,
    dir,
    books,
    read: (id: string, value?: unknown) => readDashboard((value === undefined ? books : [{ id, dashboard: value as string }]).map((row) => ({ place: 'given', dir, row, clash: false })), id),
    places: { shelf: join(root, 'no-shelf'), given: root, from: 'env' as const },
    put: (path: string, text: string) => (mkdirSync(dirname(join(root, path)), { recursive: true }), writeFileSync(join(root, path), text)),
  }
}
export const sample = (): any => JSON.parse(readFileSync(join(SAMPLE, 'wind-map/desk/progress.json'), 'utf8'))
export const okOf = (a: DashboardAnswer | null): Dashboard => {
  if (a?.state !== 'ok') throw new Error(`읽히지 않았다: ${JSON.stringify(a)}`)
  return a.dashboard
}
