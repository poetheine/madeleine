// 자유 페이지 (이슈 #240, docs/plan/plan-free-pages.md): 홈처럼 카드를 놓는 판을 페르소나마다 여러 장
import { FreePagesProvider, useFollowPages, useFreePages } from '@/entities/free-page'
import { AllFreePages, FreePage } from '@/pages/free-page'
import { FreePageName } from '@/widgets/free-page-name'
import { FreePagesSide } from '@/widgets/free-pages-side'
import type { ReactNode } from 'react'
import { PAGES, type Part } from '../part'

// 이름을 묻는 창은 옆 패널 · 페이지 · `모든 페이지` 어디서나 열린다. 목록(FreePagesProvider)은 셸 전체를 감싼다 — 머리의 찾기도 같은 목록을 본다
function FreePages({ off, children }: { off?: boolean; children: ReactNode }) {
  return (
    <>
      {children}
      {!off && <FreePageName />}
    </>
  )
}

function useHomePages(follow: boolean) {
  const pages = useFreePages()
  useFollowPages(pages.reload, follow)
  return pages
}

export default {
  screens: [
    { id: 'free-page', path: '<앱>/<Lens>/b/:pageId', name: '내 페이지', element: <FreePage />, captureReady: true, via: ['옆 패널', '모든 페이지'], note: '카드는 주인 페르소나의 홈과 같은 자료만 읽는다', source: `${PAGES}/free-page` },
    { id: 'free-pages', path: '<앱>/<Lens>/b', name: '모든 페이지', element: <AllFreePages />, via: ['옆 패널'], guard: '쓰는 사이트에는 페이지의 실제 이름이 보인다', source: `${PAGES}/free-page` }, // captureReady를 적지 않는다 — 갈무리 보기에서는 덮개 (docs/security/security-free-pages.md FP10)
  ],
  pieces: { personaGoes: ['내 페이지'], personaKeeps: ['내 페이지와 그 카드'], around: FreePagesProvider, wrap: FreePages, side: FreePagesSide, search: { pages: useFreePages }, homePages: useHomePages },
} satisfies Part
