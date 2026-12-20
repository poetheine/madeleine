import type { IconName } from '@madeleine/icons'

// 정의 데이터의 활동이 고를 수 있는 아이콘 이름. 그림은 @madeleine/icons의 자료에서 온다 — 거기 없는 이름을 적으면 형 검사가 알려 준다
export const ACTIVITY_ICONS = [
  'address-book', 'book', 'briefcase', 'building-columns', 'calendar', 'calendar-clock', 'chart-bar', 'chart-line', 'clipboard', 'comments', 'file-check',
  'file-edit', 'folder', 'graduation-cap', 'hashtag', 'heart', 'home', 'id-card', 'image', 'images', 'list-check', 'moon',
  'note-sticky', 'pencil', 'shopping-bag', 'shopping-cart', 'stamp', 'star', 'stopwatch', 'sun', 'trophy', 'users', 'wallet',
] as const satisfies readonly IconName[]
export type ActivityIcon = (typeof ACTIVITY_ICONS)[number]
