// 친 글 하나 → "이렇게 저장된다" (이슈 #127 · #145, docs/security/security-link-capture.md LC2 · LC4 ~ LC6 · LC8).
// 순수 함수 — 미리 보기와 저장이 같은 함수로 짜서 봉인(SHA-256)을 견준다 (capture.ts). 까닭에 싣는 친 글은 붙이지 못한 레이블의 이름뿐이다
import { createHash } from 'node:crypto'
import { addressesIn, withoutAddresses, type CapturePlan } from './capture-text.ts'
import { cleanCueText, cpLength, CUE_NAME_MAX, CUE_NOTE_MAX } from './cue.ts'
import { SITUATION_LIMITS } from '../../../schemas/situation-schema.ts'
import { LABEL_IDS_MAX, LABEL_NAME_MAX } from './labels.ts'
import { receivedUrl, type PlanLabel, type PlanLink } from './proposal-plan.ts'
import { everyTagOf, matchLabel, TAGS_MAX } from './tags.ts'

export type CaptureLink = PlanLink & { origin: string; situationIds: readonly string[] }
export const CAPTURE_URL_MAX = 2000 // UTF-8 바이트 — 글자 수로 세면 한글 주소가 유일 색인의 한도를 넘는다

// 저장할 주소 하나. receivedUrl은 앱 주소와 빗금 하나짜리도 통과시키므로 그 앞에서 꼴을 본다
export function captureUrl(text: string): { ok: true; url: string; risky: boolean } | { ok: false; why: string } {
  if (/\p{Surrogate}/u.test(text)) return { ok: false, why: '글에 깨진 글자가 있다' }
  const found = addressesIn(text)
  if (found.length === 0) return { ok: false, why: '웹 주소가 없다' }
  if (found.length > 1) return { ok: false, why: '주소가 둘 이상이다. 한 번에 하나씩 저장한다' }
  const [url] = found
  if (!/^https?:\/\/[^\s/\\?#]/i.test(url) || url.includes('\\')) return { ok: false, why: '링크로 저장할 수 없는 주소다' }
  if (Buffer.byteLength(url) > CAPTURE_URL_MAX) return { ok: false, why: '주소가 너무 길다' }
  const seen = receivedUrl(url)
  return seen.ok ? seen : { ok: false, why: seen.why }
}

// 이 낱말은 태그와 문장 부호뿐인가. `#읽기:월요일까지`처럼 다른 글이 붙었으면 아니다
function onlyTags(word: string): boolean {
  const tags = everyTagOf(word)
  const pieces = word.normalize('NFKC').split(/[#,]/)
  return tags.length > 0 && pieces.every((p) => /^\p{P}*$/u.test(p) || tags.some((t) => p.startsWith(t) && /^\p{P}*$/u.test(p.slice(t.length))))
}
// 끝에 이어진 태그를 뺀 나머지. 폰과 함께 쓰는 restOf는 태그에 붙은 글까지 떼므로, 여기서는 그런 낱말부터는 글로 남긴다 — 친 글이 말없이 사라지지 않게
function restWithout(text: string): string {
  let rest = text.trim()
  for (;;) {
    const word = /(?:^|\s)(\S+)$/.exec(rest)?.[1]
    if (word === undefined || !onlyTags(word)) return rest
    rest = rest.slice(0, rest.length - word.length).trimEnd()
  }
}

// link = 그 주소의 링크 (휴지통 포함, 없으면 null) · labels = 모든 레이블 (휴지통 포함) · into = 담을 상황, 쓰는 중인 것만 (docs/security/security-situations.md SI14)
export function planCapture(text: string, link: CaptureLink | null, labels: readonly PlanLabel[], into: readonly string[] = []): CapturePlan {
  const plan: CapturePlan = { how: null, why: null, url: null, place: '', id: null, name: '', note: '', labels: [], fresh: [], situationIds: [], was: null, left: [], risky: false }
  const address = captureUrl(text)
  if (!address.ok) return { ...plan, why: address.why }
  plan.url = address.url
  plan.place = new URL(address.url).host
  plan.risky = address.risky

  // 한 줄이면 이름, 여러 줄이나 긴 글이면 메모. 걸린 글은 자르거나 고치지 않고 비운다
  const typed = withoutAddresses(text)
  const rest = restWithout(typed)
  const short = !rest.includes('\n') && cpLength(rest) <= CUE_NAME_MAX
  if (!short && cpLength(rest) > CUE_NOTE_MAX) return { ...plan, why: `글이 ${CUE_NOTE_MAX}자를 넘는다. 메모로 남긴다` }
  const it = short ? '이름은' : '메모는'
  const clean = cleanCueText(rest, '글', short ? CUE_NAME_MAX : CUE_NOTE_MAX, { multiline: !short })
  if (!clean.ok) plan.left.push(`${it} 옮기지 않는다. 보이지 않는 글자나 일부 이모지가 들어 있다`)
  const body = clean.ok ? clean.text : ''

  if (link) {
    plan.id = link.id
    const nameOf = (id: number) => labels.find((l) => l.id === id)
    plan.was = { name: link.label, note: link.note, received: link.origin === 'received', labels: link.labelIds.map((id) => ({ id, name: nameOf(id)?.name ?? `${id}번`, trashed: !!nameOf(id)?.deletedAt })), situationIds: [...link.situationIds] }
  }
  const old = !body || !link ? undefined : short ? link.label : link.note
  if (old === undefined) plan[short ? 'name' : 'note'] = body
  else if (old !== body) {
    // 살아 있는 링크의 이름 · 메모는 그대로 둔다. 되살릴 때는 이름을 바꾸고, 메모는 비어 있을 때만 채운다
    if (link?.deletedAt && (short || !old)) plan[short ? 'name' : 'note'] = body
    else plan.left.push(link?.deletedAt ? '메모는 옮기지 않는다. 그 링크에 이미 메모가 있다' : `${it} 옮기지 않는다. 이미 저장한 링크다`)
  }

  const had = new Set(link?.labelIds ?? [])
  const tags = everyTagOf(typed)
  if (tags.length > TAGS_MAX) plan.left.push(`레이블은 한 번에 ${TAGS_MAX}개까지 붙인다. 붙이지 않는 것: ${tags.slice(TAGS_MAX).join(', ')}`)
  for (const tag of tags.slice(0, TAGS_MAX)) {
    const { state, label } = matchLabel(tag, labels)
    if (label && had.has(label.id)) continue
    if (state === 'known') plan.labels.push(label)
    else if (state === 'trashed') plan.left.push(`레이블 「${tag}」은 휴지통에 있어 붙이지 않는다`)
    else if (state === 'many') plan.left.push(`비슷한 레이블이 둘 이상이라 「${tag}」은 붙이지 않는다`)
    else if (tag.length > LABEL_NAME_MAX) plan.left.push(`이름이 너무 길어 만들지 않는 레이블: ${tag}`)
    else plan.fresh.push(tag)
  }
  if (had.size + plan.labels.length + plan.fresh.length > LABEL_IDS_MAX) return { ...plan, why: `레이블이 링크 하나에 ${LABEL_IDS_MAX}개를 넘는다` }
  plan.situationIds = into.filter((id) => !link?.situationIds.includes(id))
  if (plan.situationIds.length && (link?.situationIds.length ?? 0) + plan.situationIds.length > SITUATION_LIMITS.perRow) return { ...plan, why: `링크 하나는 상황 ${SITUATION_LIMITS.perRow}개까지 담긴다` }
  plan.how = !link ? 'new' : link.deletedAt ? 'restored' : 'had'
  return plan
}

// 봉인: 친 글과 계획 전체 (담을 상황까지)
export const captureSealOf = (text: string, plan: CapturePlan): string => createHash('sha256').update(JSON.stringify([text, plan])).digest('hex')
