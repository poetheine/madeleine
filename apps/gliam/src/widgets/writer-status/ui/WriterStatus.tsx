import { PRODUCT_NAME } from '@schemas/product'
import { useBooks } from '../../../entities/book'

// 작가 상태바의 왼쪽 칸들 (페르소나 정의의 StatusItems): 페르소나 칸 · 원고 자리
export function WriterStatus() {
  const { state } = useBooks()
  const none = state.status === 'ready' && state.data.none
  const root = state.status === 'ready' && !none ? state.data.root : null
  return (
    <>
      <span className="status-bar__item status-bar__persona" title={`페르소나: 작가 (${PRODUCT_NAME})`}>
        <span aria-hidden>✎</span> 작가
      </span>
      <span className="status-bar__item status-bar__muted" title={root ?? undefined}>
        {root ? `writing: ${root}` : none ? 'writing: 아직 없음' : state.status === 'error' ? 'writing: 읽지 못함' : 'writing: 읽는 중'}
      </span>
    </>
  )
}
