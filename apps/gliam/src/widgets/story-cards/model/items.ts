import { placeOf, type CharacterSet } from '../../../entities/character-set'
import { groupId, KIND_LABELS, postPath, type ManifestGroup } from '../../../entities/manifest'
import { setPath } from '../../../shared/lens'
import type { StoryItem } from './types'

// 글 → 카드. 매니페스트에 적힌 차례 그대로다 (책의 차례가 아니다). all = 책에 안 넣은 묶음까지
export function postItems(bookId: string, groups: ManifestGroup[], all = true): StoryItem[] {
  return groups
    .map((g, i) => ({ g, group: groupOf(g, i) }))
    .filter(({ g }) => all || g.include)
    .flatMap(({ g, group }) => g.posts.map((post) => ({ post, group })))
    .map(({ post, group }, i) => ({
      id: post.key,
      title: post.title ?? '',
      summary: post.description ?? '',
      group,
      status: post.brunch?.published ? '발행' : '미발행',
      read: i + 1,
      when: { order: null, date: post.brunch?.published ?? null },
      threads: [],
      to: postPath(bookId, post),
    }))
}

// 이름 없는 묶음도 묶음이다. 다만 "묶음 없음"(kind none)은 묶이지 않은 글을 담은 자리라 null
function groupOf(g: ManifestGroup, index: number): StoryItem['group'] {
  if (g.title === null && g.kind === 'none') return null
  return { id: groupId(g, index), label: g.title ?? (g.kind === 'unmatched' ? KIND_LABELS.unmatched : '(이름 없음)') }
}

// 장면 → 카드. 장면의 순서는 일어난 차례다
export const sceneItems = (set: CharacterSet, name: string, bookId?: string): StoryItem[] =>
  set.scenes.map((s, i) => ({
    id: String(s.order),
    title: s.title,
    summary: '',
    group: s.place ? { id: s.place, label: placeOf(set, s.place)?.name ?? s.place } : null,
    status: null,
    read: i + 1,
    when: { order: s.order, date: null },
    threads: [],
    to: `${setPath(bookId, name)}?scene=${s.order}`,
  }))
