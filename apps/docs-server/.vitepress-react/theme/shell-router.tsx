import { forwardRef, type AnchorHTMLAttributes } from 'react'
import { useRoute, useRouter } from 'vitepress-react'
import { isMine } from './owners'

// 셸의 라우터 어댑터 (docs/spec/spec-vitepress-react-host.md 5절 3, 정할 것 3): packages/shell/src/router.ts(react-router)를
// 이 파일로 갈아 끼운다 (config.ts의 resolve.alias). 셸이 쓰는 넷만 — Link · NavLink · useLocation · useNavigate.
// 고리는 보통의 <a>다: 누르면 VitePress React 라우터가 문서 전체의 capture 단계에서 가로채고(같은 출처 · 확장자 없는 주소),
// 주인이 아닌 앞머리면 theme/index.ts의 onBeforeRouteChange가 멈추고 문서 통째로 옮긴다. 그래서 여기서는 누름을 따로 받지 않는다.

type Path = { pathname?: string; search?: string; hash?: string }
export type To = string | Path

const hrefOf = (to: To) => (typeof to === 'string' ? to : `${to.pathname ?? ''}${to.search ?? ''}${to.hash ?? ''}`)

// 견줄 경로: 검색 · 조각을 떼고, `.html` · 끝의 `index` · 끝 '/'를 뗀다 (미리 그린 쪽과 브라우저 쪽이 같은 값이 되게). 뿌리는 '/'
function normalize(path: string): string {
  const bare = path.replace(/[?#].*$/s, '').replace(/\.html$/, '').replace(/(^|\/)index$/, '$1')
  return bare.replace(/\/+$/, '') || '/'
}

// --- useLocation: react-router의 Location 가운데 셸이 읽는 셋 (+ 모양 맞춤) ---
export function useLocation() {
  const route = useRoute()
  return { pathname: normalize(route.path), search: route.query, hash: route.hash, state: null, key: 'default' }
}

// --- useNavigate: 같은 주인 표로 — 이 주인이면 SPA 이동, 아니면 문서 통째 이동. 수(-1 · 1)는 방문 기록 ---
export function useNavigate() {
  const router = useRouter()
  return (to: To | number, options?: { replace?: boolean }) => {
    if (typeof to === 'number') return void window.history.go(to)
    const href = hrefOf(to)
    if (isMine(href)) return void router.go(href, { replace: options?.replace })
    if (options?.replace) window.location.replace(href)
    else window.location.assign(href)
  }
}

// --- Link ---
type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & { to: To; replace?: boolean; end?: boolean }

export const Link = forwardRef<HTMLAnchorElement, LinkProps>(function Link({ to, replace: _replace, end: _end, ...rest }, ref) {
  return <a ref={ref} href={hrefOf(to)} {...rest} />
})

// --- NavLink: react-router NavLink의 기본 동작과 같게 ---
// 밝게 = 지금 경로가 to와 같거나(end면 같을 때만), to 아래 ('/'로 이어짐). 대소문자는 가리지 않는다(caseSensitive 기본 거짓).
// 밝으면 className 글자 뒤에 'active'를 붙이고 aria-current="page". 셸이 넘기는 것은 className(글자) · title · end · aria-label · children뿐
type NavLinkProps = Omit<LinkProps, 'className'> & { className?: string; caseSensitive?: boolean }

export function isActivePath(pathname: string, to: string, end = false, caseSensitive = false) {
  let here = normalize(pathname)
  let target = normalize(to)
  if (!caseSensitive) {
    here = here.toLowerCase()
    target = target.toLowerCase()
  }
  if (here === target) return true
  if (end || target === '/') return false
  return here.startsWith(target) && here.charAt(target.length) === '/'
}

export const NavLink = forwardRef<HTMLAnchorElement, NavLinkProps>(function NavLink({ to, end, caseSensitive, className, ...rest }, ref) {
  const { pathname } = useLocation()
  const active = isActivePath(pathname, hrefOf(to), end, caseSensitive)
  const cls = [className, active ? 'active' : null].filter(Boolean).join(' ') || undefined
  return <Link ref={ref} to={to} className={cls} aria-current={active ? 'page' : undefined} {...rest} />
})
