import { Icon } from '@madeleine/icons'
import { SideGroup, SideLink } from '@madeleine/shell'
import { useRef, useSyncExternalStore, type ReactNode } from 'react'
import { pagesOf, useFreePages } from '@/entities/free-page'
import { useMock } from '@madeleine/foundry/lib'
import { usePersona } from '@madeleine/foundry/persona'
import './free-pages-side.css'

// 옆 패널의 맨 아래 묶음 "내 페이지" (docs/plan/plan-free-pages.md 4절): 이 페르소나의 것 가운데 위의 여덟 · `새 페이지` · `모든 페이지`.
// 하나도 없어도 선다 — 만드는 자리와 치운 것이 여기서 찾아져야 한다. 읽는 중 · 못 읽음 · 상황에는 없다
export const SIDE_MAX = 8
const LABEL = '내 페이지'

// 좁은 창에서는 옆 패널이 본문 위로 올라와 묶음이 제목을 밀어낸다 → 접어 둔다 (shell.css의 좁은 창과 같은 값)
const narrow = () => window.matchMedia?.('(max-width: 720px)')
const listen = (tell: () => void) => {
  const query = narrow()
  query?.addEventListener('change', tell)
  return () => query?.removeEventListener('change', tell)
}

export function FreePagesSide({ pathname }: { pathname: string }) {
  const persona = usePersona()
  const { status, list, ask } = useFreePages()
  const { on } = useMock()
  const pages = pagesOf(list, persona.id)
  const folded = useSyncExternalStore(listen, () => !!narrow()?.matches)
  if (status !== 'ready' || persona.situation) return null
  const all = `${persona.base}/b`
  const at = pathname.replace(/\/+$/, '')
  const count = pages.length > 0 && <span className="free-pages-count">{pages.length}</span>
  const links = (onClick?: () => void) => (
    <>
      {pages.slice(0, SIDE_MAX).map((p) => (
        <SideLink key={p.id} to={`${all}/${p.id}`} active={at === `${all}/${p.id}`} onClick={onClick}>
          {p.label}
        </SideLink>
      ))}
      {!on && (
        <li>
          <button
            type="button"
            className="side-link free-pages-new"
            data-new
            onClick={() => {
              onClick?.() // 접고 나서 연다 — 창을 닫으면 초점이 보이는 자리로 돌아온다
              ask('new')
            }}
          >
            <Icon name="plus" />
            <span className="side-link__text">새 페이지</span>
          </button>
        </li>
      )}
      <SideLink to={all} active={at === all} mark={count} onClick={onClick}>
        모든 페이지
      </SideLink>
    </>
  )
  return folded ? <Folded count={count}>{links}</Folded> : <SideGroup label={LABEL}>{links()}</SideGroup>
}

function Folded({ count, children }: { count: ReactNode; children: (onClick: () => void) => ReactNode }) {
  const box = useRef<HTMLDetailsElement>(null)
  // 고르면 다시 접는다. 숨는 고리에 초점을 남기지 않는다
  const close = () => {
    box.current!.open = false
    box.current!.querySelector('summary')!.focus()
  }
  return (
    <details className="side-group free-pages-fold" ref={box}>
      <summary>
        {LABEL} {count}
      </summary>
      <ul aria-label={LABEL}>{children(close)}</ul>
    </details>
  )
}
