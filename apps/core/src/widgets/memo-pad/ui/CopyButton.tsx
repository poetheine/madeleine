import { Button } from '@madeleine/foundry/ui'

// 아이콘만 있는 복사 단추. 이름은 읽히는 글과 말풍선(감싼 칸의 title)으로 남고, 넓이는 글자가 있을 때만큼이다 (memo-pad.css)
export const CopyButton = ({ size, onClick }: { size?: 'sm'; onClick: () => void }) => (
  <span className="memo-copy" title="복사" data-piece="copy">
    <Button label="복사" icon="copy" iconOnly size={size} onClick={onClick} />
  </span>
)
