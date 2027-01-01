// 고치기를 거절한 까닭과 HTTP 상태. 표마다의 고치기가 함께 쓴다
export class EditError extends Error {
  status: number
  more: Record<string, unknown> // 까닭과 함께 화면에 주는 것
  constructor(status: number, message: string, more: Record<string, unknown> = {}) {
    super(message)
    this.status = status
    this.more = more
  }
}

// 읽은 뒤에 다른 데서 먼저 고쳤다 → 덮지 않고 멈춘다. now = 지금 저장된 값 (부른 쪽이 보고 고른다). 까닭이 다른 409와는 now가 있나로 가린다
export class OvertakenError extends EditError {
  now: { description: string | null }
  constructor(now: { description: string | null }) {
    super(409, '그사이 다른 데서 이 메모를 고쳤다. 저장하지 않았다')
    this.now = now
  }
}
