// 사이트 둘 (docs/spec/spec-two-sites.md). 번호는 ports.ts에. 화면(vite.config.ts · shared/config) · API · scripts/site.mjs가 같이 읽는다.
// author = 쓰는 사이트(빌드한 화면, 감시 없음) · team = 개발 사이트(개발 서버, 감시). 고르는 값은 환경 변수 MADELEINE_SITE 하나, 안 적으면 team.
// 값과 순수 함수만 둔다 — 브라우저 묶음에도 들어가므로 process를 쓰지 않는다
import { PUBLIC } from '@madeleine/db/user-folder'
import { movePorts, PORTS } from './ports.ts'

export type Site = { readonly id: 'author' | 'team'; readonly web: number; readonly api: number }

// 설정으로 옮긴 첫 번호. 서버는 켤 때 한 번 읽어 이 이름에 둔다(gate/first-port.ts — 이 파일보다 먼저 부른다), 화면 묶음에는 지을 때 들어간다(vite.config.ts의 define).
// 여기서 읽으므로 Host · Origin · /api를 넘길 곳 · 거절하는 포트가 모두 같은 값이다
declare global {
  var __MADELEINE_PORT__: number | undefined
}
const now = movePorts && typeof __MADELEINE_PORT__ === 'number' ? movePorts(__MADELEINE_PORT__) : PORTS

export const SITES: { readonly author: Site; readonly team: Site } = {
  author: { id: 'author', ...now.author },
  team: { id: 'team', ...now.team },
}

// 문서 사이트(pnpm docs:dev)는 두 사이트가 같은 것을 본다
export const DOCS_PORT: number = now.docs

// 모르는 값이면 던진다 → 서버가 뜨지 않는다. 빈 값도 잘못 적은 것으로 본다
export function siteOf(raw: string | undefined): Site {
  if (raw === undefined) return SITES.team
  if (raw === 'author' || raw === 'team') return SITES[raw]
  throw new Error(`MADELEINE_SITE는 author · team 가운데 하나여야 한다 (지금: ${raw.slice(0, 20) || '빈 값'})`)
}

// 받아들이는 Origin · Host: 그 사이트의 것만. 둘 가운데 다른 쪽의 화면에서 온 쓰기 · 웹 터미널도 막힌다
const NAMES = ['127.0.0.1', 'localhost']
export const originsOf = (site: Site) => new Set(NAMES.map((n) => `http://${n}:${site.web}`))
export const hostsOf = (site: Site) => new Set([site.web, site.api].flatMap((port) => NAMES.map((n) => `${n}:${port}`)))

// 셸 없이 띄우는 Claude Code와 그 글 칸을 여는 사이트 (이슈 #59 걸음 2, docs/spec/spec-message-input.md 6-11절). 여는 자리는 여기 하나다.
// 받은 사람의 판은 사이트 이름이 같아도 닫혀 있다 (docs/security/security-message-input.md 11-6절)
export const sayOpenOf = (site: string): boolean => !PUBLIC && (site === 'team' || site === 'author')
