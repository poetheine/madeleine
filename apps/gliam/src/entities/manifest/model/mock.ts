import { isPublicGroup, isPublicPost, loremSentence, loremSlug, loremTitle, MOCK_NAME, mockDate, mockFileName, rngFor } from '@madeleine/foundry/lib'
import type { Manifest, ManifestGroup, ManifestPost } from './types'

// 매니페스트 목업 = 갈무리 보기의 매니페스트 (화면 표시만, plan-capture-safe 정한 것 4 · 5)
// 바꾸는 것: 책 제목 · 엮은이(홍길동) · 설명 · 수집 시각 · 안 올라간 묶음 이름 · 묶음 주소 · 묶음 설명 · 안 올라간 글 제목 · 브런치 주소(계정 이름이 드러나서)
//           · 파일 이름 · 원고 파일 경로 · 메모
// 그대로 (공개): 브런치에 올라간 글(brunch가 있음)의 제목 · 번호 · 발행 시각, url이 있는 묶음(브런치에 있는 묶음)의 이름
// 그대로 (구조): key · slug · 판정 · 작가 부분 · 점검 · 잠금 (구조 · 수는 실제와 같게. key · slug는 API가 쓴다 — 화면의 href · 주소창은 features/capture-view가 가린다)
// 주소(/posts/brunch/<번호>)가 실제 글로 가도록 진짜 번호는 mockOf에 둔다 (번호를 보이게 된 뒤로는 같은 값)
export function mockPost(post: ManifestPost, seed: number): ManifestPost {
  const r = rngFor(seed, 'post', post.key)
  const fake = loremTitle(r, 3, 7) // 공개 글이어도 한 번 뽑는다 — 뒤의 가짜 값이 공개 여부와 상관없이 같게
  const published = post.brunch?.published ?? null
  const fileName = published ? mockFileName(published) : mockFileName(mockDate(r))
  return {
    ...post,
    title: post.title && !isPublicPost(post) ? fake : post.title,
    brunch: post.brunch ? { ...post.brunch, url: `https://example.com/lorem/${post.brunch.no}`, fileName: post.brunch.fileName ? fileName : null } : post.brunch,
    file: post.file ? `docs/${fileName}` : null,
    description: post.description ? loremSentence(r) : post.description,
    mockOf: { no: post.brunch?.no ?? null },
  }
}

export function mockGroup(group: ManifestGroup, seed: number, index: number): ManifestGroup {
  const r = rngFor(seed, 'group', group.slug ?? index)
  const fake = loremTitle(r, 1, 3)
  const slug = loremSlug(r)
  return {
    ...group,
    title: group.title && !isPublicGroup(group) ? fake : group.title,
    url: group.url ? `https://example.com/magazine/${slug}` : null,
    description: group.description ? loremSentence(r) : group.description,
    posts: group.posts.map((p) => mockPost(p, seed)),
  }
}

export function mockManifest(manifest: Manifest, seed: number): Manifest {
  const r = rngFor(seed, 'manifest', manifest.title)
  return {
    ...manifest,
    title: loremTitle(r, 1, 2),
    credit: manifest.credit ? `${MOCK_NAME} 엮음` : manifest.credit,
    description: manifest.description ? loremSentence(r) : manifest.description,
    source: manifest.source ? Object.fromEntries(Object.keys(manifest.source).map((k) => [k, mockDate(r)])) : manifest.source,
    groups: manifest.groups.map((g, i) => mockGroup(g, seed, i)),
  }
}
