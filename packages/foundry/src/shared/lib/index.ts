// 시각 형식: 화면은 한국 시간으로 보여 준다
const KST = 'Asia/Seoul'

export function formatKst(iso: string | null | undefined, withDate = true): string {
  if (!iso) return '-'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const options: Intl.DateTimeFormatOptions = withDate
    ? { timeZone: KST, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }
    : { timeZone: KST, hour: '2-digit', minute: '2-digit', hour12: false }
  return new Intl.DateTimeFormat('ko-KR', options).format(date)
}

export {
  loremSentence,
  loremSlug,
  captureSeedNow,
  loremTitle,
  MOCK_NAME,
  MOCK_ROOT,
  mockDate,
  mockFileName,
  MockProvider,
  mockSessionFolder,
  mockSessionRoot,
  mockVersion,
  rngFor,
  useMock,
  watchCapture,
  type Rng,
} from './mock'

export { TermsProvider, useTerms, withoutRefs } from './terms'
export { HAS_PRIMEUI } from './has-primeui'
export { useRect, type Edge } from './useRect'
export { viewTop } from './viewTop'
export { isUnfolded, onlyFolds, placeKeyOf, unfoldedState, usePlaceKey } from './place'
export { captureAddress, captureUrl, errorReason, HIDDEN_TEXT, isCaptureShortcut, isPublicGroup, isPublicPost, isTypingTarget, MASK, situationCover } from './capture'
