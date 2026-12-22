import { memo, useId, useState } from 'react'
import type { PartInfo } from '../model/flow'

// 접힌 한 줄 (정한 것 5): 종류 · 도구 이름 · 글자 수 · 첫 줄 조금. 누르면 그 자리에서 펼친다 (button + aria-expanded — 키보드로도).
// 글은 이미 가려져 들어온다. 펼친 글도 글자로만 그린다 (HTML로 끼워 넣지 않음)

const KIND_LABEL: Record<PartInfo['kind'], string> = {
  text: '글',
  thinking: '생각',
  tool_use: '도구 부름',
  tool_result: '도구 결과',
  image: '그림',
  other: '기타',
  system: '시스템',
}

const n = (v: number) => v.toLocaleString('ko-KR')

// 첫 줄 조금: 도구 부름은 첫 줄(도구 이름)을 빼고, 빈칸을 하나로 접어 앞 100자
function snippet(info: PartInfo): string {
  let text = info.part.text ?? ''
  if (info.kind === 'tool_use') text = text.slice(text.indexOf('\n') + 1)
  return text.slice(0, 400).replace(/\s+/g, ' ').trim().slice(0, 100)
}

const sameInfo = (a: PartInfo, b: PartInfo) => a.part === b.part && a.kind === b.kind && a.toolName === b.toolName && a.paired === b.paired && a.subtype === b.subtype
const sameList = (a?: PartInfo[], b?: PartInfo[]) => a === b || (!!a && !!b && a.length === b.length && a.every((x, i) => sameInfo(x, b[i])))

// results: 탭 안의 부름에 딸린 결과 (spec-conversation-viewers 15-4). 부름을 펼치면 입력 아래에 결과가 펼친 채로 놓인다 (결과 줄은 따로 접을 수 있음).
// 접힌 부름 줄에는 결과 가운데 실패가 있으면 "실패"를 같이 적는다
export const FoldedPart = memo(function FoldedPart({ info, results, defaultOpen = false }: { info: PartInfo; results?: PartInfo[]; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  const bodyId = useId()
  const { part, kind } = info
  if (kind === 'image') return <p className="sessions__fold-note">[그림]</p>
  if (kind === 'other') return <p className="sessions__fold-note">[기타 · {part.text || '?'}]</p>
  const text = part.text ?? ''
  const name = kind === 'tool_use' ? part.name : kind === 'tool_result' ? info.toolName : kind === 'system' ? info.subtype : undefined
  const length = part.truncated && part.length ? part.length : text.length
  return (
    <div className={`sessions__fold sessions__fold--${kind}${part.isError ? ' is-error' : ''}`} data-tool-id={part.id ?? part.toolUseId}>
      <button type="button" className="sessions__fold-head" aria-expanded={open} aria-controls={open ? bodyId : undefined} onClick={() => setOpen((v) => !v)}>
        <span className="sessions__fold-mark" aria-hidden>
          {open ? '▾' : '▸'}
        </span>
        <span className="sessions__fold-kind">{KIND_LABEL[kind]}</span>
        {name && <span className="sessions__fold-name">{kind === 'tool_result' ? `↩ ${name}` : name}</span>}
        <span className="sessions__fold-size">{n(length)}자</span>
        {(part.isError || results?.some((r) => r.part.isError)) && <span className="sessions__fold-flag">실패</span>}
        {part.hidden > 0 && <span className="sessions__fold-hidden">가린 곳 {part.hidden}</span>}
        {kind === 'tool_use' && info.paired === false && <span className="sessions__fold-size">결과 없음</span>}
        <span className="sessions__fold-snippet">{snippet(info)}</span>
      </button>
      {open && (
        <div id={bodyId} className="sessions__fold-body">
          <pre className="sessions__fold-pre" tabIndex={0}>
            {text || '(빈 글)'}
          </pre>
          {part.truncated && <p className="sessions__fold-note">(여기까지 — 원래 {n(part.length ?? text.length)}자)</p>}
          {results && (
            <div className="sessions__fold-results">
              {results.map((r, i) => (
                <FoldedPart key={i} info={r} defaultOpen />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}, (a, b) => sameInfo(a.info, b.info) && sameList(a.results, b.results) && a.defaultOpen === b.defaultOpen)
