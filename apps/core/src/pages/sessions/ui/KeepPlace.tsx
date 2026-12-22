import { Component, type ReactNode } from 'react'

// 화면이 바뀌기 "바로 전"에 자리를 재고(take) 바뀐 "바로 뒤" 같은 그리기 안에서 되돌린다(put).
// 미룬 갱신(startTransition) 사이에 사람이 스크롤해도 옛 자리로 되돌리지 않도록 getSnapshotBeforeUpdate를 쓴다 (함수 컴포넌트에는 없다)
export class KeepPlace<T> extends Component<{ take: () => T; put: (taken: T) => void; children: ReactNode }> {
  getSnapshotBeforeUpdate(): T {
    return this.props.take()
  }
  componentDidUpdate(_prev: unknown, _state: unknown, taken: T) {
    this.props.put(taken)
  }
  render() {
    return this.props.children
  }
}
