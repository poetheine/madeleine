// 브라우저에 저장하는 값의 열쇠 (이슈 #45, docs/design/design-rename-madeleine.md 7-1절 다 · 7-3절 나). 앞머리는 여기에만 적고, 저장소를 쓰는 파일은 browserKey('…')로 열쇠를 짓는다.
// 화면과 문서 서버가 함께 읽는다. 의존은 없다.
// 옛 앞머리의 값을 옮기고 지우던 코드는 #156 앞에 없앴다 (security-rename-madeleine R4): gliam. 앞머리는 이제 새 Gliam 앱이 쓸 수 있다
const PREFIX = 'madeleine.'

export const browserKey = (name: string) => PREFIX + name
