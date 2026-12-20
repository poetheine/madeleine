import { Icon, type IconName } from '@madeleine/icons'
import { ICON_LETTERS, type HomeSection, type ShortcutPic } from '@schemas/page-schema'
import type { CSSProperties } from 'react'

// 바로가기의 그림 (새 9-10): 앱의 아이콘 자료와 글자만 — 바깥에서 받아 오지 않는다.
// 카드에 적는 이름(schemas/page-schema.ts SHORTCUT_PICS) → 자료의 이름. 왼쪽은 사용자의 카드 파일에 적혀 있으니 바꾸지 않는다
export const PICS: Record<ShortcutPic, IconName> = {
  note: 'note-sticky', book: 'book', calendar: 'calendar', image: 'image', chart: 'chart-line', folder: 'folder', list: 'list-check',
  pencil: 'pencil', chat: 'comments', cart: 'shopping-cart', wallet: 'wallet', home: 'home', star: 'star', heart: 'heart',
}
const letters = (s: string, n: number) => [...new Intl.Segmenter('ko').segment(s.trim())].slice(0, n).map((x) => x.segment).join('')

export function ShortcutIcon({ c }: { c: Pick<HomeSection, 'icon' | 'title' | 'color'> }) {
  const pic = c.icon && 'pic' in c.icon && Object.hasOwn(PICS, c.icon.pic) ? PICS[c.icon.pic] : null
  const color = c.color ?? 'gray'
  const style = { '--tile-bg': `var(--label-${color}-bg)`, '--tile-fg': `var(--label-${color}-fg)`, '--tile-line': `var(--label-${color}-line)` } as CSSProperties
  return (
    <span className="home-icon" aria-hidden="true" style={style}>
      {pic ? <Icon name={pic} /> : c.icon && 'text' in c.icon ? letters(c.icon.text, ICON_LETTERS) : letters(c.title, 1)}
    </span>
  )
}
