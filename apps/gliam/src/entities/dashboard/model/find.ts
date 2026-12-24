import type { PostRef } from './types'

/**
 * 물음이 가리키는 글 찾기 (docs/spec/spec-book-choices.md 2-1절, BD18): key가 있으면 key로만. 없는 key면 번호가 같은 글이 있어도 붙이지 않는다.
 * 번호는 key가 null일 때만 쓴다. "글마다 진척" 표의 찾기(key로 못 찾으면 번호로)와 다르다
 */
export function postFinder<T>(posts: readonly T[], refOf: (post: T) => PostRef): (ref: PostRef) => T | undefined {
  const byKey = new Map<string, T>()
  const byNo = new Map<number, T>()
  for (const p of posts) {
    const { key, post } = refOf(p)
    if (key !== null) byKey.set(key, p)
    if (post !== null) byNo.set(post, p)
  }
  return ({ key, post }) => (key !== null ? byKey.get(key) : post !== null ? byNo.get(post) : undefined)
}
