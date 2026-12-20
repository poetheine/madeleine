import { createElement } from 'react'
import { ICONS } from './icons'
import { ICONS20 } from './icons20'
import type { IconData, IconNode } from './types'

export type IconName = keyof typeof ICONS

// 그리는 컴포넌트 하나 (docs/plan/plan-icon-policy.md 4-4절). 격자 24(와 20) · 굵기 2 · 둥근 끝은 여기 한 번만.
// 색은 받지 않고 글자색(currentColor)을 물려받는다. 크기는 놓인 자리의 CSS가 svg에 정한다 (안 정하면 글자 크기)
const ALLOWED: Record<IconNode[0], readonly string[]> = {
  path: ['d', 'fill'],
  circle: ['cx', 'cy', 'r', 'fill'],
  ellipse: ['cx', 'cy', 'rx', 'ry', 'fill'],
  line: ['x1', 'y1', 'x2', 'y2', 'fill'],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry', 'fill'],
  polyline: ['points', 'fill'],
  polygon: ['points', 'fill'],
}

// 형과 시험이 이미 막지만, 나중에 자료가 파일 밖에서 올 때를 위해 그릴 때도 거른다. HTML 글로 넣지 않는다
const draw = ([tag, attrs]: IconNode, key: number) =>
  Object.hasOwn(ALLOWED, tag) ? createElement(tag, { key, ...Object.fromEntries(Object.entries(attrs).filter(([k]) => ALLOWED[tag].includes(k))) }) : null

export type IconProps = {
  name: IconName
  state?: 'default' | 'active' // active = 켜짐(채움). 켜짐이 없는 아이콘은 기본 모양. 모양만으로 알리지 않는다 — 단추에 aria-pressed를 함께
  grid?: 20 | 24 // 놓인 크기가 20px이면 20 — 그 크기에 맞춘 값을 따로 갖고 있다. 24의 값을 20px로 놓으면 1배 모니터에서 흐리다
  label?: string // 아이콘 홀로 뜻을 전할 때만. 안 주면 읽히지 않는다 (아이콘만 있는 단추는 단추에 이름을 준다)
}

export function Icon({ name, state = 'default', grid = 24, label }: IconProps) {
  const icon: IconData = ICONS[name]
  return (
    <svg
      width="1em"
      height="1em"
      viewBox={`0 0 ${grid} ${grid}`}
      fill={state === 'active' && icon.active ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      {(grid === 20 ? ICONS20[name] : icon.default).map(draw)}
    </svg>
  )
}
