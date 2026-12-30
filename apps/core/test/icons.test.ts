// @madeleine/icons의 자료 검사 (docs/plan/plan-icon-policy.md 5절, 이슈 #143). 패키지에 시험 도구가 없어 앱 시험 자리에서 본다
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { Icon, ICONS, type IconData, type IconName } from '@madeleine/icons'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { icons20 } from '../../../packages/icons/tools/grid20.ts'
import { PAIRS, TOGGLES } from '../../../packages/icons/tools/pairs.mjs'
import { SHORTCUT_PICS } from '../../../schemas/page-schema'
import { checkMessages, MESSAGE_ICONS } from '../../../schemas/persona-schema'
import { ACTIVITY_ICONS } from '../src/app/personas/spec/icons'
import { PICS, ShortcutIcon } from '../src/widgets/persona-home/ui/ShortcutIcon'
import { WHOLE } from './assembly/parts-out'

const ROOT = resolve(__dirname, '../../..')
const rows = Object.entries(ICONS) as [IconName, IconData][]
const draw = (props: Parameters<typeof Icon>[0]) => renderToStaticMarkup(h(Icon, props))

describe('자료', () => {
  it('정한 태그 · 속성 · 값만: 색은 currentColor와 none, 주소 · 스크립트 꼴이 없다', () => {
    const ATTRS: Record<string, string[]> = { path: ['d'], circle: ['cx', 'cy', 'r'], ellipse: ['cx', 'cy', 'rx', 'ry'], line: ['x1', 'y1', 'x2', 'y2'], rect: ['x', 'y', 'width', 'height', 'rx', 'ry'], polyline: ['points'], polygon: ['points'] }
    const VALUE: Record<string, RegExp> = { d: /^[MmLlHhVvCcSsQqTtAaZz0-9 ,.+-]+$/, points: /^[0-9 ,.+-]+$/, fill: /^(none|currentColor)$/ }
    const bad = rows.flatMap(([name, icon]) => icon.default.flatMap(([tag, attrs]) => Object.entries(attrs).filter(([k, v]) => !(k === 'fill' || ATTRS[tag]?.includes(k)) || !(VALUE[k] ?? /^-?\d*\.?\d+$/).test(v)).map(([k]) => `${name} <${tag} ${k}>`)))
    expect(bad).toEqual([])
    expect(rows.filter(([, icon]) => !icon.default.length)).toEqual([])
  })
  it('출처가 다 있고, 떠 온 판이 하나이며 그 저작권 글(ISC · Feather의 MIT)이 있다', () => {
    const LICENSES = readFileSync(join(ROOT, 'packages/icons/LICENSES.md'), 'utf8')
    expect(rows.filter(([, { from }]) => !/^(own|lucide@\d+\.\d+\.\d+\/[a-z0-9-]+)$/.test(from))).toEqual([])
    const versions = [...new Set(rows.map(([, { from }]) => from.split('/')[0]).filter((v) => v !== 'own'))]
    expect(versions.length).toBe(1)
    for (const text of [`## Lucide ${versions[0].split('@')[1]}`, 'ISC License', 'Lucide Icons and Contributors', 'The MIT License (MIT)', 'Cole Bemis']) expect(LICENSES).toContain(text)
  })
  it('짝 목록과 같다 (목록만 고치고 뜨지 않은 것이 없다). 켜짐은 켜고 끄는 다섯만', () => {
    expect(rows.filter(([, i]) => i.from !== 'own').map(([name, i]) => [name, i.from.split('/')[1], i.group, i.label, [...i.tags]])).toEqual(PAIRS)
    expect(rows.filter(([, i]) => i.active).map(([name]) => name)).toEqual(['bookmark', 'flag', 'heart', 'pin', 'star'])
    expect(TOGGLES).toEqual(['bookmark', 'flag', 'heart', 'pin', 'star'])
  })
})

// 이름을 글자 그대로 적는다: 사용자의 카드 파일과 정의 JSON에 이미 적혀 있어, 하나라도 빠지면 그 파일이 깨진다
describe('이미 적힌 이름은 계속 받는다', () => {
  const MESSAGE = ['info-circle', 'book', 'check', 'flag', 'heart', 'hourglass', 'lightbulb', 'lock', 'refresh', 'shield', 'sparkles', 'trash']
  const SHORTCUT = ['note', 'book', 'calendar', 'image', 'chart', 'folder', 'list', 'pencil', 'chat', 'cart', 'wallet', 'home', 'star', 'heart']
  const ACTIVITY = 'address-book book briefcase building-columns calendar calendar-clock chart-bar chart-line clipboard comments file-check file-edit folder graduation-cap hashtag heart home id-card image images list-check moon note-sticky pencil shopping-bag shopping-cart stamp star stopwatch sun trophy users wallet'.split(' ')
  const missing = (was: string[], now: readonly string[]) => was.filter((n) => !now.includes(n))
  it('메시지 줄 12 · 홈 바로가기 14 · 활동 33', () => {
    expect([missing(MESSAGE, MESSAGE_ICONS), missing(SHORTCUT, Object.keys(SHORTCUT_PICS)), missing(ACTIVITY, ACTIVITY_ICONS)]).toEqual([[], [], []])
    expect(checkMessages(MESSAGE.map((icon) => ({ text: icon, icon })), '시험')).toEqual([])
  })
  it('받는 이름은 모두 그림이 있다', () => {
    expect(missing([...MESSAGE_ICONS, ...ACTIVITY_ICONS, ...Object.values(PICS)], Object.keys(ICONS))).toEqual([])
    expect(Object.keys(PICS).sort()).toEqual(Object.keys(SHORTCUT_PICS).sort())
    for (const pic of Object.keys(PICS) as (keyof typeof PICS)[]) expect(renderToStaticMarkup(h(ShortcutIcon, { c: { title: '가마', icon: { pic } } }))).toContain('<svg')
  })
})

describe('격자 20의 값', () => {
  it('icons.ts에서 만든 그대로다 (아이콘을 더하고 tools/grid20.ts를 빠뜨리지 않았다)', () => {
    expect(readFileSync(join(ROOT, 'packages/icons/src/icons20.ts'), 'utf8')).toBe(icons20())
  })
  it('곧은 선은 온전한 칸에 놓이고, 모두 칸 안이다', () => {
    const marks = (name: IconName) => [...draw({ name, grid: 20 }).matchAll(/ (?:x|y|width|height|cx|cy|x1|x2|y1|y2)="([^"]+)"/g)].map((m) => Number(m[1])).slice(2) // 앞의 둘은 svg의 크기
    for (const name of ['server', 'id-card'] as const) expect([name, marks(name).filter((v) => Math.abs(v - Math.round(v)) > 0.02 || v < 0 || v > 20)]).toEqual([name, []])
    expect(draw({ name: 'home', grid: 20 })).toContain('viewBox="0 0 20 20"')
    expect(draw({ name: 'home' })).toContain('viewBox="0 0 24 24"')
  })
  it.runIf(WHOLE)('활동 막대의 아이콘은 모두 20의 값이다 — 막대의 크기가 20px이라 하나라도 24면 그것만 흐리다', () => {
    const bar = ['packages/shell/src/ui/ActivityBar.tsx', 'apps/core/src/pages/agents/bar.tsx'].map((f) => readFileSync(join(ROOT, f), 'utf8'))
    expect(bar.flatMap((t) => t.match(/<Icon [^>]*>/g) ?? []).filter((t) => !t.includes('grid={20}'))).toEqual([])
    expect(readFileSync(join(ROOT, 'packages/shell/src/shell.css'), 'utf8')).toContain('.nav__list svg { width: 20px; height: 20px; }')
  })
})

describe('컴포넌트', () => {
  it('기본은 읽히지 않고, label을 줄 때만 그림으로 읽힌다', () => {
    expect(draw({ name: 'home' })).toContain('aria-hidden="true"')
    expect(draw({ name: 'home', label: '집' })).toContain('role="img" aria-label="집"')
    expect(draw({ name: 'home', label: '집' })).not.toContain('aria-hidden')
  })
  it('켜짐은 채운다. 켜짐이 없는 것은 기본 모양 그대로', () => {
    expect(draw({ name: 'pin', state: 'active' })).toBe(draw({ name: 'pin' }).replace('fill="none"', 'fill="currentColor"'))
    expect(draw({ name: 'home', state: 'active' })).toBe(draw({ name: 'home' }))
  })
})

describe('쓰는 곳', () => {
  const SKIP = new Set(['node_modules', 'dist', 'cache'])
  const walk = (d: string): string[] => readdirSync(join(ROOT, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (SKIP.has(e.name) ? [] : walk(`${d}/${e.name}`)) : /\.(tsx?|json|mjs)$/.test(e.name) ? [`${d}/${e.name}`] : []))
  const files = ['apps/core/src', 'apps/dev', 'apps/gliam/src', 'apps/studio/src', 'apps/docs-server', 'packages', 'schemas/personas'].filter((d) => existsSync(join(ROOT, d))).flatMap(walk).map((f) => [f, readFileSync(join(ROOT, f), 'utf8')] as const) // apps/gliam · apps/dev는 writer · plan을 뺀 사본(scripts/without.mjs)에, apps/studio는 공개판에 없다
  it('Studio의 화면도 센다 (있는데 세지 않으면 떨어진다)', () => {
    expect(files.some(([f]) => f.startsWith('apps/studio/src/'))).toBe(existsSync(join(ROOT, 'apps/studio/src')))
  })
  it('앞서 쓰던 아이콘 꾸러미를 부르는 파일이 없다 (시안까지)', () => {
    expect(files.filter(([, s]) => /(from |import ?\(?)['"]@primeicons/.test(s)).map(([f]) => f)).toEqual([])
  })
  // 아이콘을 부르는 곳이 묶음의 선언일 수 있다 — 묶음을 뺀 사본(scripts/without.mjs)에서는 빠진다
  it.runIf(WHOLE)('쓰지 않는 아이콘이 없다', () => {
    // 아이콘을 부르는 파일의 따옴표 글 + 어디서든 icon 칸에 적힌 이름. 견줌 시안과 자료 자신은 뺀다
    const used = new Set(files.filter(([f]) => !/^packages\/icons\/|\/plan\/icon-set\//.test(f)).flatMap(([, s]) => [...s.matchAll(s.includes("'@madeleine/icons'") ? /['"]([a-z-]+)['"]/g : /icon"?: ['"]([a-z-]+)['"]/g)].map((m) => m[1])))
    expect(rows.map(([name]) => name).filter((n) => !used.has(n))).toEqual([])
  })
})
