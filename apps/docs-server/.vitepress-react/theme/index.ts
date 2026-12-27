// 개발 서버의 미리 묶기(optimizeDeps)가 VitePress React 런타임이 쓰는 react 조각을 찾게 하는 줄 (빌드에는 영향 없음):
// 이 앱은 srcDir가 앱 밖(../../docs)이라 Vite 뿌리 = docs/이고, pnpm이 react를 거기서 닿는 자리에 두지 않는다 →
// VitePress React가 넣는 optimizeDeps.include('react/jsx-runtime' · 'react-dom/client' …)가 "Failed to resolve"로 빠지고,
// 미리 묶지 않은 CJS가 브라우저로 가 "does not provide an export named 'jsx'"로 깨진다. 이 앱 소스에서 부르면 Vite가 찾아 미리 묶는다
// (config.ts의 optimizeDeps.entries가 이 파일부터 훑는다 — 그래서 런타임이 쓰는 조각을 여기에 적어 둔다)
import 'react/jsx-runtime'
import 'react-dom/client'
import { defineTheme } from 'vitepress-react'
import { browserKey } from '@madeleine/browser-keys'
import { COVER_ATTR, COVER_EVENT, COVER_TEXT, installCover } from '../../cover.ts'
import type { DocsEdition } from '../../edition.ts'
import Layout from './Layout'
import { isMine } from './owners'
// CSS 차례는 NeuroLens 앱(apps/core/src/app/main.tsx)과 같다: ligand 토큰 → 셸 토큰 → 셸 칸 → 전역 기본 · 조각 → ligand 잇기 → 이 주인의 CSS
import '@madeleine/ligand/tokens.css'
import '@madeleine/shell/tokens.css'
import '@madeleine/shell/shell.css'
import '@madeleine/shell/base.css'
import '@madeleine/shell/ligand.css'
// 기본 테마의 변수 · 아이콘만 (명세 11-3 "함께"): 변수는 :root의 --vp-* 정의, 아이콘은 .vpi-* 클래스뿐이다. base.css · vp-doc.css 같은 전역 규칙은 읽지 않는다
import 'vitepress-react/dist/client/theme-default/styles/vars.css'
import 'vitepress-react/dist/client/theme-default/styles/icons.css'
import './vp-bridge.css'
import './docs.css'

declare const __DOCS_EDITION__: DocsEdition // 이 사이트의 글과 차례 (../config.ts의 define)

// 문서 쪽 주인의 테마 (docs/spec/spec-vitepress-react-host.md 5절 5 · 6-2).
// 주소 주인 약속: 이 주인(`/docs/`)이 아닌 앞머리로 가는 길은 SPA로 읽지 않고 멈춘 뒤 문서 통째로 옮긴다.
// VitePress React 라우터는 같은 출처 <a> 누름을 모두 가로채므로(capture 단계) 막을 자리는 여기 한 곳이다.
// 뒤로 · 앞으로(popstate)도 같은 길을 지난다 — 주인이 아닌 주소로 돌아가면 통째로 다시 읽는다.
export default defineTheme({
  Layout,
  enhanceApp({ router }) {
    // 지은 쪽은 머리의 파일이 먼저 건다 (../config.ts). 개발 서버에는 그 파일이 없어 여기서
    if (import.meta.env.DEV && typeof window !== 'undefined') installCover(__DOCS_EDITION__.cover ? browserKey('capture-view') : null, COVER_ATTR, COVER_EVENT, COVER_TEXT, document.title)
    // 개발 서버의 문서를 같은 출처의 쪽이 틀(iframe)에 끼웠다: 셸과 문서 목록을 감춘다 (docs.css "틀 안"). 첫 그림 전에 표를 달아 깜빡이지 않는다.
    // 지은 판은 어떤 틀에도 끼워지지 않으므로(frame-ancestors 'none') 이 갈래가 실리지 않는다
    const framed = import.meta.env.DEV && typeof window !== 'undefined' && window.parent !== window
    if (framed) document.documentElement.setAttribute('data-docs-framed', '')
    // 포크 문제 9-2의 2 (명세): 포크 라우터는 document의 capture 단계에서 같은 출처 <a> 누름을 모두 가로채고 수정 키를 보지 않는다
    // (node_modules/vitepress-react/dist/client/app/router.js 80 ~ 94) — Cmd · Ctrl · Shift · Alt + 누름이 새 탭이 아니라 그 자리 이동이 된다.
    // window의 capture는 document보다 먼저 돈다 → 여기서 수정 키가 있는 고리 누름만 전파를 끊어 라우터에 닿지 않게 하고, 기본 동작(새 탭 · 새 창)은 그대로 둔다
    if (typeof window !== 'undefined') {
      window.addEventListener(
        'click',
        (e) => {
          // 틀 안에서 이 주인의 것이 아닌 고리는 새 탭으로 — 그 쪽들은 틀에 끼워지지 않는다
          const link = framed ? (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href]') : null
          if (link && !isMine(link.href)) Object.assign(link, { target: '_blank', rel: 'noopener' })
          if (e.defaultPrevented || !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)) return
          if ((e.target as Element | null)?.closest?.('a[href]')) e.stopPropagation()
        },
        true,
      )
    }
    // 첫 읽기(router.go(location.href, initialLoad))는 막지 않는다: 서버가 이 문서를 준 주소다. 주인이 아닌 주소에 이 앱이 떴다면
    // (빌드 미리보기가 /sessions에 404.html을 주는 경우) 여기서 다시 읽으면 끝없이 다시 읽는다 — 그 자리에서 셸 안 404로 그린다
    let booted = false
    router.onAfterRouteChange = () => {
      booted = true
      if (framed) window.parent.postMessage({ docsAt: window.location.pathname }, window.location.origin) // 끼운 쪽의 주소가 따라오게
    }
    // 끼운 쪽이 다른 문서를 부탁하면 이력을 쌓지 않고 옮긴다
    if (framed)
      window.addEventListener('message', (e) => {
        const to = (e.data as { docsGo?: unknown } | null)?.docsGo
        if (e.source === window.parent && e.origin === window.location.origin && typeof to === 'string' && isMine(to)) void router.go(to, { replace: true })
      })
    router.onBeforeRouteChange = (to) => {
      // 미리 그리기(SSR)는 router.go(<base 없는 쪽 경로>)로 쪽을 읽는다 — 여기서 막으면 모든 쪽이 404로 그려진다. 약속은 브라우저에서만
      if (typeof window === 'undefined' || !booted) return
      if (isMine(to)) return
      const { pathname, search, hash } = window.location
      // 주소가 이미 그곳이면(뒤로 · 앞으로) 새 기록을 쌓지 않고 다시 읽는다
      if (new URL(to, window.location.href).href === new URL(pathname + search + hash, window.location.href).href) window.location.reload()
      else window.location.assign(to)
      return false
    }
  },
})
