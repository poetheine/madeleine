import { useState } from 'react'
import { keepPageSize, pageButtons, PAGE_SIZES, readPageSize, type Page } from './paging'
import './pager.css'

// 쪽 줄: 어디를 보는지(글) · 쪽 단추 · 한 쪽에 몇 개. 바닥에 붙어 있어 끝까지 내리지 않아도 닿는다 (plan-keyword-link-ui.md 6절).
// 부품 라이브러리의 쪽 나누기를 쓰지 않고 직접 만든 까닭: 지금 쪽에 aria-current가 없고, 끝에 닿으면 단추가 disabled가 되어 초점을 잃는다

const local = () => window.localStorage

export function usePageSize(table: string): [number, (n: number) => void] {
  const [size, setSize] = useState(() => readPageSize(local, table))
  const change = (n: number) => {
    setSize(n)
    keepPageSize(local, table, n)
  }
  return [size, change]
}

type Props = { page: Page<unknown>; size: number; label: string; onPage: (n: number) => void; onSize: (n: number) => void }

export function Pager({ page, size, label, onPage, onSize }: Props) {
  const step = (by: 1 | -1, name: string, mark: string) => {
    const end = by < 0 ? page.page === 1 : page.page === page.pages
    return (
      <button type="button" aria-label={name} aria-disabled={end || undefined} onClick={() => !end && onPage(page.page + by)}>
        <span aria-hidden="true">{mark}</span>
      </button>
    )
  }
  const total = page.total.toLocaleString('ko-KR')
  return (
    <nav className="pager" aria-label={`${label} 쪽`}>
      <span className="pager__where" role="status">
        {page.pages > 1 ? `${page.from}–${page.to} / ${total}` : `${total}개`}
      </span>
      <label className="pager__size">
        한 쪽에
        <select value={size} onChange={(e) => onSize(Number(e.target.value))}>
          {PAGE_SIZES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>
      {page.pages > 1 && (
        <span className="pager__pages">
          {step(-1, '앞 쪽', '‹')}
          {pageButtons(page.page, page.pages).map((n, i) =>
            n === 0 ? (
              <span key={`gap${i}`} aria-hidden="true">
                …
              </span>
            ) : (
              <button key={n} type="button" aria-label={`${n}쪽`} aria-current={n === page.page ? 'page' : undefined} onClick={() => n !== page.page && onPage(n)}>
                {n}
              </button>
            ),
          )}
          {step(1, '다음 쪽', '›')}
        </span>
      )}
    </nav>
  )
}
