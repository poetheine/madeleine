import type { At, Build, Moment, Take } from './types'

// 지금 보일 순간과 판. 여는 화면(무엇을 받을지)과 모듈(무엇을 그릴지)이 같은 답을 쓴다
export function lookAt(moments: Moment[], takes: Take[], at: At): { moment: Moment; build?: Build; take?: Take } {
  const moment = moments.find((m) => m.id === at.moment) ?? moments[0]
  const open = moment.builds.flatMap((build) => {
    const take = takes.find((t) => t.id === build.take && !t.missing)
    return take ? [{ build, take }] : []
  })
  return { moment, ...(open.find((o) => o.take.id === at.take) ?? open[0]) }
}
