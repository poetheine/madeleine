// 우리 문서로 가는 고리 (이슈 #176 · #114, docs/plan/plan-one-docs.md 11-1절 4): 활동 막대의 세션 기록과 휴지통 사이, 모든 페르소나.
// 화면은 여기 없다 — 주소 /docs/는 문서 앱(apps/docs-server)의 것이라 고리를 누르면 문서를 통째로 연다
import { useSyncExternalStore } from 'react'
import { DOCS_HOME as ROOT } from '@/shared/config/notice'
import { EDITION } from '../edition'
import type { Part } from '../part'

// 지은 문서가 이 사이트에 있나. 화면과 문서는 따로 지으므로(pnpm site:docs) 화면의 빌드에 굳히지 않고 열 때 한 번 묻는다.
// 모르는 동안과 못 물은 때는 없는 것으로 본다 — 눌러서 404가 나오는 고리를 두지 않게
// 들어가는 쪽: 브라우저 언어가 한국어이고 한국어 글(ko/)이 지어져 있으면 그쪽, 아니면 뿌리. 문서 안에서는 저절로 옮기지 않는다
// 다만 받은 사람이 시작 언어를 정했으면(자료 폴더 config.json의 docsLanguage, #204) 문서 서버(apps/docs-server/serve.ts)가 첫 쪽을 그 언어로 보낸다 —
// 첫 쪽의 답이 다른 자리로 보내거나(redirect) 정한 언어의 머리(X-Docs-Language)를 달았으면 브라우저 언어를 묻지 않고 첫 쪽으로 간다
// 받은 사람의 판에서도 목록(/docs/)이 아니라 안내로 바로 간다: 묶음이 하나뿐이면 목록은 한 번 더 누르게 할 뿐이다
const KO = `${ROOT}ko/`
const wantsKo = () => typeof navigator !== 'undefined' && /^ko\b/i.test(navigator.languages?.[0] ?? navigator.language ?? '')
let built = false
let asked = false
let entry = ROOT
const waiting = new Set<() => void>()
const has = (path: string) => fetch(path, { method: 'HEAD' }).then((r) => r.ok)
const FIXED_HEADER = 'X-Docs-Language' // apps/docs-server/serve.ts의 FIXED_HEADER와 같은 이름 (화면은 문서 앱을 부르지 않는다)
function subscribe(tell: () => void) {
  waiting.add(tell)
  if (!asked) {
    asked = true
    ;(async () => {
      const root = await fetch(ROOT, { method: 'HEAD', redirect: 'manual' })
      if (root.type === 'opaqueredirect' || (root.ok && root.headers.has(FIXED_HEADER))) built = true // 정한 언어로 — 문서 서버가 보낸다
      else if (wantsKo() && (await has(KO))) [built, entry] = [true, KO]
      else built = root.ok
      for (const f of waiting) f()
    })().catch(() => {})
  }
  return () => void waiting.delete(tell)
}
const useDocsBuilt = () => useSyncExternalStore(subscribe, () => built)

export default {
  screens: [
    {
      id: 'docs',
      path: '/docs/*',
      name: '문서',
      shell: false,
      why: '문서 앱이 자기 셸로 그린다',
      bar: {
        at: 'end',
        icon: 'file-check',
        title: EDITION.terms ? '문서 (이 저장소의 글)' : '문서 · 도움말',
        // 읽을 때마다 지금 값: 언어를 물은 뒤(useShown이 다시 그린다) 들어가는 쪽이 바뀐다
        get href() {
          return entry
        },
        useShown: useDocsBuilt,
      },
      note: '라우트가 없다 — 화면 서버가 문서 앱에 넘긴다. 쓰는 사이트에서는 커밋한 글만 보이고, 짓지 않았으면 고리도 없다 (pnpm site:docs)',
      source: 'apps/docs-server/mount.ts',
    },
  ],
} satisfies Part
