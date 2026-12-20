// 고치기를 거절한 까닭과 HTTP 상태. 표마다의 고치기가 함께 쓴다
export class EditError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}
