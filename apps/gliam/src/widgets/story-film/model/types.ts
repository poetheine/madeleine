// 이야기와 영상을 나란히 보는 모듈의 경계 (docs/plan/plan-gliam-works.md 7절). 모듈은 이 형만 안다: 작품에서 열렸는지 책에서 열렸는지, 파일이 어디 있는지 모르고, 아무것도 읽어 오지 않는다.
// 영상은 한 번에 하나만 받아야 하므로(docs/security/security-gliam-works.md GW11) 지금 무엇을 보는지(at)는 여는 화면이 들고, 그 판 하나의 주소만 shown으로 건넨다
export type Story = { id: string; title: string; text: string | null /* null = 아직 읽는 중 */; bad?: boolean }
export type Build = { take: string; from?: number; to?: number } // 이 순간이 그 영상의 몇 초에서 몇 초까지인가. 없으면 통째
export type Moment = {
  id: string
  title: string
  when?: string
  stories: Story[] // 앞의 것부터 편다
  builds: Build[] // 먼저 열 것부터. 비었으면 아직 만든 것이 없는 순간
}
export type Take = {
  id: string
  title: string
  kind: 'film' | 'image'
  fps: number
  mark?: string // 고르는 목록에서 이름 뒤에 붙는 말
  shut?: string // 열 수 없는 까닭 (파일 없음 · 너무 커서 열지 않음): 목록에는 있지만 고를 수 없다
}
export type At = { moment: string; take?: string } // take가 없거나 그 순간의 것이 아니면 첫 판
export type Shown = { src: string | null /* null = 받는 중 */; bad: boolean }
export type StoryFilmProps = {
  moments: Moment[] // 이야기의 차례. 하나 이상
  takes: Take[]
  at: At
  onAt: (at: At) => void
  shown: Shown // lookAt이 고른 판의 것
  onBad: () => void // 받은 파일을 브라우저가 열지 못했다
  onAgain: () => void // 못 연 것을 사람이 다시 읽으려 한다. 모듈은 저절로 부르지 않는다
}
