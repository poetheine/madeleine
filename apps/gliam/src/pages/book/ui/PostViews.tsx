import { useCaptureLink } from '@madeleine/foundry/capture-view'
import { postCardsPath, postsPath } from '../../../shared/lens'
import { ViewLinks } from '../../../shared/ui/ViewLinks'

// 글 목록의 보기 고리: 표 · 카드
export function PostViews({ bookId, now }: { bookId: string; now: 'table' | 'cards' }) {
  const link = useCaptureLink()
  return (
    <ViewLinks
      label="글 보기"
      views={[
        { label: '표', on: now === 'table', link: link(postsPath(bookId)) },
        { label: '카드', on: now === 'cards', link: link(postCardsPath(bookId)) },
      ]}
    />
  )
}
