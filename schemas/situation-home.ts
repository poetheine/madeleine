// 상황의 기본 홈 (docs/spec/spec-situations.md 5-3절). 상황마다 파일을 두지 않고 id를 채워 짓는다 — GET /api/pages?persona=<상황 id>가 준다. 의존 없는 순수 TS
// 글은 모두 고정이다: 상황의 이름은 여기에 없고 화면이 /api/situations의 답으로 채운다 (docs/security/security-situations.md SI5). 갈무리 보기에 id가 보이지 않게 ref에도 적지 않는다 (SI9)
import type { HomePageSchema } from './page-schema.ts'

const HELD = [{ field: 'situationIds', is: 'situation' as const }] // 값은 적지 않는다 — 읽는 쪽이 이 홈의 상황 id로 채운다

export const situationHome = (id: string): HomePageSchema => ({
  id: `${id}.home`,
  persona: id,
  route: '',
  title: '상황',
  view: 'home',
  sections: [
    {
      id: 'document',
      title: '할 일과 메모',
      weight: 'normal',
      source: { kind: 'document', ref: '자료 폴더의 문서 — 이 상황의 것', doc: id },
      empty: '문서를 쓰면 여기에 보인다',
    },
    {
      id: 'links',
      title: '링크',
      weight: 'normal',
      source: { kind: 'table', ref: 'portal.links — 이 상황에 담긴 것, 고친 때 최근 것부터', table: 'portal.links', order: ['-updatedAt'], filter: HELD, row: { text: 'label', meta: ['updatedAt'] } },
      empty: '아직 담긴 것이 없다. 목록에서 골라 담거나, 여기서 저장하면 담긴다',
      activity: '/links',
    },
    {
      id: 'keywords',
      title: '키워드',
      weight: 'normal',
      source: {
        kind: 'table',
        ref: 'portal.keywords — 이 상황에 담긴 것, 고친 때 최근 것부터',
        table: 'portal.keywords',
        order: ['-updatedAt'],
        filter: HELD,
        row: {
          text: 'term',
          meta: ['updatedAt'],
          counts: [{ label: '링크', table: 'portal.keyword_links', by: 'keywordId', except: { field: 'role', values: ['nav'] }, alive: { field: 'linkId', table: 'portal.links' } }],
        },
      },
      empty: '아직 담긴 것이 없다. 목록에서 골라 담는다',
      activity: '/keywords',
    },
  ],
  // 메모 자리는 없다 — 상황에서 남기는 메모는 공통 메모다 (SI8)
  layout: { document: [0, 0, 6, 6], links: [6, 0, 6, 4], keywords: [6, 4, 6, 2] },
})
