import { normalize, rankOf } from '@/entities/keyword'
import { COMMON_SCREENS, commonTo, personaName, resolveActivity, type PersonaDef } from '@madeleine/foundry/persona'

// `>` 화면으로 (plan-top-header.md 4-1절): 배지 메뉴에 보이는 페르소나의 홈과 활동. 순수 함수

export type Screen = { key: string; persona: string; current: boolean; label: string; to: string; home: boolean; here: boolean; outside: boolean; names: string[]; page?: true } // page = 자유 페이지

// 지금 페르소나 먼저, 그다음 메뉴의 차례. 활동의 주소는 활동 막대와 같게 — 지금 페르소나는 고른 깊이 2, 나머지는 홈의 깊이 2 아래.
// 홈과 주소가 같은 활동은 한 줄로 합친다 · 준비 안 된 활동(눌러도 안 감)은 뺀다
// current = null: 지금 페르소나를 아직 모른다 (만든 페르소나의 목록을 읽는 중 · 못 읽음). 공통 화면만 앞에 따로 세우고 주소는 ownTo가 준다
export function screensOf(menu: PersonaDef[], current: PersonaDef | null, pathname: string, ownTo?: (screen: string) => string): Screen[] {
  const at = pathname.replace(/\/+$/, '')
  const loose = current || !ownTo ? [] : COMMON_SCREENS.map(({ path, label }): Screen => ({ key: `s ${path}`, persona: '', current: false, label, to: ownTo(path), home: false, here: false, outside: false, names: [label] }))
  return [...loose, ...[...menu.filter((p) => p.id === current?.id), ...menu.filter((p) => p.id !== current?.id)].flatMap((p) => {
    const scope = p.scopeOf(p.id === current?.id ? pathname : p.home).to
    const acts = [...p.activities, ...(p.endActivities ?? [])].filter((a) => a.ready).map((a) => ({ label: a.label, to: a.href ?? resolveActivity(a.to, scope, p.base), outside: !!a.href }))
    const first = acts.find((a) => a.to === p.home) ?? { label: '홈', to: p.home, outside: false }
    // 공통 화면은 지금 페르소나에만 — 어디서 열어도 같은 화면이라 페르소나마다 되풀이하지 않는다. 제 활동에 있으면 (CEO의 키워드) 그 줄로
    const common = p.id === current?.id ? COMMON_SCREENS.map((s) => ({ label: s.label as string, to: commonTo(p.base, s.path), outside: false })).filter((s) => acts.every((a) => a.to !== s.to)) : []
    return [first, ...acts.filter((a) => a.to !== p.home), ...common].map(({ label, to, outside }): Screen => {
      const home = to === p.home
      const names = [label, ...(home ? ['홈'] : [])].flatMap((l) => [l, `${p.label} ${l}`, `${p.label} › ${l}`])
      return { key: `s${p.id} ${to}`, persona: p.label, current: p.id === current?.id, label, to, home, here: !outside && p.id === current?.id && to === at, outside, names: [...names, p.label, personaName(p)] }
    })
  })]
}

// 자유 페이지의 목록을 주는 길: 그 기능의 묶음이 준다 (app/parts/free-pages.tsx). 갈무리 보기의 가린 이름도 거기서 온다
export type PagesFound = { status: string; list: readonly { id: string; owner: string; label: string }[]; reload: () => void }
const NO_PAGES: PagesFound = { status: 'off', list: [], reload: () => undefined }
export const noPages = (): PagesFound => NO_PAGES

// 지금 페르소나의 페이지만 — 다른 페르소나의 것은 있다는 것도 보이지 않는다 (docs/security/security-free-pages.md FP19)
export function pageScreens({ list }: PagesFound, owner: PersonaDef | null, pathname: string): Screen[] {
  const at = pathname.replace(/\/+$/, '')
  return !owner ? [] : list.filter((p) => p.owner === owner.id).map((p): Screen => {
    const to = `${owner.base}/b/${p.id}`
    return { key: `p${p.id}`, persona: owner.label, current: true, label: p.label, to, home: false, here: to === at, outside: false, names: [p.label], page: true }
  })
}

// 페이지는 지금 페르소나의 화면 바로 다음에
export const withPages = (screens: Screen[], pages: Screen[]): Screen[] => [...screens.filter((s) => s.current), ...pages, ...screens.filter((s) => !s.current)]

// 이름 · 페르소나 이름으로 찾는다: 같음 → 앞이 같음 → 들어 있음, 같은 차례 안에서는 들어온 차례
export function findScreens(query: string, screens: Screen[]): Screen[] {
  const q = normalize(query)
  return screens
    .flatMap((s) => {
      const ranks = s.names.flatMap((n) => rankOf(q, n) ?? [])
      return ranks.length ? [{ s, rank: Math.min(...ranks) }] : []
    })
    .sort((a, b) => a.rank - b.rank)
    .map((x) => x.s)
}
