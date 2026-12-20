// 개발 사이트에서 단추가 눌리지 않는 까닭. 단추는 보이되 눌리지 않고, 이 글이 단추의 설명이 된다
export const CLOSED_ID = 'book-files-closed'
export const Closed = ({ why }: { why?: string }) =>
  why ? (
    <p className="muted" id={CLOSED_ID}>
      책과 세트의 단추가 눌리지 않는다: {why}
    </p>
  ) : null
