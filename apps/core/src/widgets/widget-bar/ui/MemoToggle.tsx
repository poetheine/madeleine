import { Icon } from '@madeleine/icons'
import { WidgetToggle } from '@madeleine/shell'

// 공통 메모를 여닫는 단추 둘: 헤더 오른쪽의 글자 · 위젯 막대의 아이콘 (spec-top-header 6-2절 4). 단추 틀은 @madeleine/shell의 WidgetToggle (이슈 #100 걸음 4)
export function MemoToggle({ icon }: { icon?: boolean }) {
  return <WidgetToggle label="메모" icon={icon ? <Icon name="pencil" /> : undefined} />
}
