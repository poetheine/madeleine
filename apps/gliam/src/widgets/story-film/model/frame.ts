// 프레임의 셈 (docs/plan/plan-studio-desk.md 8절): 찾아갈 때는 프레임의 가운데, 읽을 때는 그 프레임의 시작(mediaTime)
export const seekTime = (frame: number, fps: number) => (frame + 0.5) / fps
export const frameOfMedia = (mediaTime: number, fps: number) => Math.round(mediaTime * fps)
export const frameOfCenter = (time: number, fps: number) => Math.floor(time * fps + 1e-3)
export const countOf = (duration: number, fps: number) => Math.max(1, Math.round(duration * fps))
export const clamp = (n: number, count: number) => Math.min(count - 1, Math.max(0, n))
export const secondsOf = (frame: number, fps: number) => Math.round((frame / fps) * 1000) / 1000
export const firstFrameAt = (t: number, fps: number) => Math.ceil(t * fps - 1e-3) // 그 초에 들어선 첫 장
export const clock = (seconds: number) => `${seconds.toFixed(2)}초`
