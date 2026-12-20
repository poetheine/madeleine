import { browserKey } from '@madeleine/browser-keys'
import { rememberedSwitch } from './remembered-switch'

// 집중 모드의 배경 영상 (docs/spec/spec-focus-background.md): 켬 · 끔의 기억과, 읽을지 · 재생할지 가르는 규칙. 그리는 것은 widgets/focus-background

export const FOCUS_BG_KEY = browserKey('focus.background')

// 기본 켬
const video = rememberedSwitch(FOCUS_BG_KEY, true)
export const readFocusBg = video.read
export const keepFocusBg = video.keep
export const setFocusBg = video.set
export const useFocusBg = video.useOn

// 영상을 올릴까 (거짓이면 요청하지 않는다)
export const wantsVideo = (s: { focus: boolean; on: boolean; off: boolean; saveData: boolean; failed: boolean }) =>
  s.focus && s.on && !s.off && !s.saveData && !s.failed

// 올린 영상을 재생할까 (거짓이면 멈춘 장). 움직임 줄이기면 첫 장
export const playsVideo = (s: { visible: boolean; reduced: boolean }) => s.visible && !s.reduced
