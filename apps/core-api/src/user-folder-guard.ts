// 개발 사이트가 사용자의 진짜 자료 폴더를 가리키는지 보는 검사 — 홈 카드 · 이슈 사본 · 저장소 이름 · 중계 · n8n · 릴레이 기록 · 서비스가 함께 쓴다.
// 하는 일은 packages/db/src/places.ts에 있다 (내장 DB의 자리 검사와 함께 쓴다)
import { fileURLToPath } from 'node:url'
import { inUserFolder, within } from '@madeleine/db/places'
import type { Site } from './site.ts'

export { inUserFolder, within }

const repo = () => fileURLToPath(new URL('../../../', import.meta.url)) // 부를 때 — 이 파일을 화면의 시험(jsdom)도 읽는다

// 이 사이트가 읽을 폴더 (홈 카드 · 상황). 개발 사이트는 환경 변수로 따로 줄 때만 — 사용자의 자료 폴더 전체와 저장소 안을 적은 것은 주지 않은 것으로 친다 (null)
// raw = 환경 변수의 값 · dirOf = 그 값을 자리로 바꾸는 함수 (없으면 기본 자리, 잘못 적었으면 던진다)
export function siteDir(site: Pick<Site, 'id'>, raw: string | undefined, dirOf: (raw: string | undefined, home?: string) => string, home?: string): string | null {
  if (site.id === 'team' && raw === undefined) return null
  const dir = dirOf(raw, home)
  if (site.id !== 'team') return dir
  return inUserFolder(dir, home) || within(dir, repo()) ? null : dir
}
