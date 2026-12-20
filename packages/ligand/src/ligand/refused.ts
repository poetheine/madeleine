// 칸이 받지 않은 글(읽을 수 없는 수 · 날짜, 범위 밖)이 남아 있으면 폼의 값은 앞 값이다 → 저장하기 전에 묻는다 (gliam, docs/security/security-ui-vaadin.md VA17).
// 칸마다의 길을 만들지 않고 브라우저의 표시를 본다: 칸이 적은 것(customError)과 <input type="number | date">가 스스로 아는 것(badInput).
// 범위 밖의 옛 값처럼 손대지 않은 것은 막지 않는다
export function stopAtRefused(form: ParentNode): boolean {
  const input = [...form.querySelectorAll('input')].find((i) => i.validity.customError || i.validity.badInput)
  if (!input) return false
  input.checkValidity() // invalid 사건 → 칸이 까닭을 보인다
  input.focus()
  return true
}
