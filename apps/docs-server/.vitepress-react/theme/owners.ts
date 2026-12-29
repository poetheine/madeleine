// 주소 주인 표 (docs/spec/spec-vitepress-react-host.md 6-2, 정할 것 4 — 범용성): 주인과 앞머리를 이 한 곳에만 적는다.
// 규칙: 가장 길게 맞는 앞머리가 주인. 주인이 아닌 곳으로 가는 길은 다른 주인이 있든 없든 문서 통째 이동 — 모르는 주인이 늘어도 깨지지 않게.
// 지금은 시험이라 docs-server 안에 둔다. NeuroLens 쪽도 이 표를 읽게 될 때(한 서버로 합칠 때) 공용 자리로 옮긴다.

import { BOOKS_PREFIX, DOCS_ROOT, SITES } from '../../sites.ts'

declare const __DOCS_PREFIX__: string | undefined // 지금 그리는 사이트의 앞머리 (../config.ts의 define). Node(mount.ts)에는 없다 → 우리 문서

export type Owner = 'docs-server' | 'docs-books' | 'docs-shelf' | 'core'

// 앞머리는 '/'로 끝난다. '/'는 나머지 전부
export const OWNERS: readonly { owner: Owner; prefix: string }[] = [
  { owner: 'docs-server', prefix: typeof __DOCS_PREFIX__ === 'string' ? __DOCS_PREFIX__ : SITES[0].prefix }, // 이 사이트 하나 — 문서 사이트끼리도 서로 남이라 통째로 옮긴다
  { owner: 'docs-books', prefix: BOOKS_PREFIX },
  { owner: 'docs-shelf', prefix: DOCS_ROOT }, // 문서 묶음의 목록 (../../shelf.ts). 우리 글이 /docs/에 바로 서는 판에서는 앞머리가 같아 윗줄이 이긴다
  { owner: 'core', prefix: '/' },
]

// 이 앱(VitePress React)이 주인인 이름
export const SELF: Owner = 'docs-server'

// 주소(경로 · 검색 · 조각 어느 꼴이든, 다른 출처면 null)의 경로만
function pathOf(to: string): string | null {
  try {
    const base = typeof window === 'undefined' ? 'http://local.invalid' : window.location.origin
    const url = new URL(to, base + '/')
    if (typeof window !== 'undefined' && url.origin !== window.location.origin) return null
    return url.pathname
  } catch {
    return null
  }
}

// `/docs`(끝 '/' 없음)도 `/docs/`의 주인에 든다
const covers = (path: string, prefix: string) => prefix === '/' || path.startsWith(prefix) || path === prefix.slice(0, -1)

// 주인: 가장 길게 맞는 앞머리. 다른 출처면 null (그 주소는 어느 주인 것도 아니다)
export function ownerOf(to: string): Owner | null {
  const path = pathOf(to)
  if (path === null) return null
  let best: { owner: Owner; prefix: string } | undefined
  for (const o of OWNERS) if (covers(path, o.prefix) && (!best || o.prefix.length > best.prefix.length)) best = o
  return best?.owner ?? null
}

export const isMine = (to: string) => ownerOf(to) === SELF
