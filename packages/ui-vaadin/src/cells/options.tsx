// 선택지의 값 ↔ Vaadin에 주는 표. 빈 글을 그대로 주면 Vaadin이 "값 없음"으로 읽는다(고르기는 선택지 이름을 돌려준다) → 늘 비지 않게, 글과 숫자도 갈라서 (VA17)
type Value = string | number
export const tagOf = (value: Value) => (typeof value === 'number' ? `n${value}` : `s${value}`)

export const isEmpty = (value: unknown) => value === undefined || value === null || value === ''

// 선택지에 없는 옛 값: 폼에는 남아 있으므로 무엇인지 보인다 (보기 상태와 같은 글)
export const OldValues = ({ values }: { values: Value[] }) => values.length > 0 && <span className="ui-vaadin-old">{values.join(', ')}</span>
