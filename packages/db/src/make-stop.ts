// 파일 만들기 · 바꾸기를 멈춘 까닭. 글은 그대로 화면에 나간다 — 경로 · 파일의 값 · 오류 글을 싣지 않는다 (docs/security/security-first-book.md FB14)
import { EditError } from './edit-error.ts'

export class MakeStop extends EditError {
  there?: { id: string } // 이미 있는 것
  constructor(status: 400 | 403 | 404 | 409 | 413, message: string, there?: { id: string }) {
    super(status, message)
    if (there) this.there = there
  }
}
