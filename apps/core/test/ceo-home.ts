// 홈 시험이 바탕으로 삼는 CEO 홈 — 카드의 종류마다 하나씩. 기본 카드는 판마다 다르므로(release/의 덮는 파일) 겹치기 · 저장의 시험은 저장소의 선언 대신 이것 위에서 돈다.
// 쓰는 법: vi.mock('../../../packages/db/src/data.ts', async (real) => (await import('./ceo-home')).withCeoHome(await real()))
// 저장소의 진짜 선언은 home-file.test.ts의 REAL이 본다
import type { HomePageSchema } from '../../../schemas/page-schema.ts'

const CEO: HomePageSchema = {
  $schema: '../../page.schema.json',
  id: 'ceo.home',
  persona: 'ceo',
  route: '',
  title: '오늘',
  view: 'home',
  sections: [
    { id: 'decisions', title: '내 차례 · 제품', weight: 'lead', source: { kind: 'file', ref: '답을 기다리는 이슈의 사본', table: 'issue-turns' }, empty: '답을 기다리는 이슈가 여기에 온다', activity: 'decisions' },
    { id: 'decisions-company', title: '내 차례 · 회사', weight: 'normal', source: { kind: 'file', ref: '회사 이슈의 사본', table: 'issue-turns-company' }, empty: '회사의 이슈가 여기에 온다', activity: 'decisions' },
    { id: 'team', title: '팀', weight: 'normal', source: { kind: 'file', ref: '사건 기록' }, empty: '지금 도는 세션이 여기에 온다', activity: 'team' },
    {
      id: 'keywords',
      title: '최근 고친 키워드',
      weight: 'normal',
      source: {
        kind: 'table',
        ref: 'portal.keywords — 고친 때 최근 것부터',
        table: 'portal.keywords',
        order: ['-updatedAt'],
        row: { text: 'term', meta: ['updatedAt'], counts: [{ label: '링크', table: 'portal.keyword_links', by: 'keywordId', except: { field: 'role', values: ['nav'] }, alive: { field: 'linkId', table: 'portal.links' } }] },
      },
      empty: '고친 키워드가 여기에 온다',
      activity: 'keywords',
    },
    { id: 'services', title: '내 로컬 서비스', weight: 'aside', source: { kind: 'file', ref: '서비스 등록', table: 'local-services' }, empty: '켜진 것과 멈춘 것이 여기에 온다', activity: 'services' },
    { id: 'costs', title: '이번 달 비용', weight: 'aside', source: { kind: 'spec', ref: '비용을 적는 표 — 아직 없다' }, empty: '비용이 여기에 온다', activity: 'costs' },
  ],
}

type Data = typeof import('../../../packages/db/src/data.ts')
export const withCeoHome = (real: Data): Data => ({
  ...real,
  loadPages: () => {
    const all = real.loadPages()
    return { ...all, homes: all.homes.map((h) => (h.persona === 'ceo' ? structuredClone(CEO) : h)) }
  },
})
