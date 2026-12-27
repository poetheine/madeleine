import { LigandLayout, type LigandNode } from '@madeleine/ligand'
import type { ExpandPart, PageSchema } from '@schemas/page-schema'
import { createContext, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { labelIdsOf, labelsOfRow, type Label } from '@/entities/label'
import { type Row } from '@/entities/page-data'
import {
  AppMark,
  appLinkOf,
  attachLink,
  LinkOut,
  safeHref,
  DOC_GROUP_LABEL,
  DOC_GROUPS,
  docTermsOf,
  docUrl,
  hostOf,
  LINK_ROLE_LABEL,
  pathOf,
  linksOf,
  mentions,
  ORIGIN_LABEL,
  RELATED_FIELD_LABEL,
  searchUrl,
  SEARCH_TEMPLATES,
  type DocSearch,
  type Keyword,
  type KeywordLink,
  type Link,
  type LinkRole,
  type Origin,
  type Related,
  unwrapLinks,
} from '@/entities/keyword'
import { formatKst } from '@madeleine/foundry/lib'
import { Cells, Head, type LeaveGuard } from '@madeleine/foundry/ui'
import { cellsFor, display, toForm, type ResolvedCell } from '../lib'
import { EditBar, EditError, useRowEdit } from '../sameSpot'
import { LabelCellLine } from './LabelFilterRow'
import { LinkFields, useLinkEdits } from './LinkEditor'

// 옆 칸에 한 줄을 펼친 안 (docs/plan/plan-ceo-keyword-board.md 5-4절). 묶음 차례는 고정:
// 머리 → 연관 키워드(18절) → 손으로 넣은 링크 → 사이트 내비게이션 → 우리 문서 → 메모 → 만들어 붙인 검색 주소 (페이지 스키마 expand에 선언한 것만)
// 항목마다 어디서 왔나를 글자 딱지로 (색만으로 가르지 않음). 바깥에 요청하는 것은 없다 — 링크 · 검색 주소는 누를 때만 사용자의 브라우저가 간다

export function OriginTag({ origin }: { origin: Origin }) {
  return <span className={`kb-tag kb-tag--${origin}`}>{ORIGIN_LABEL[origin]}</span>
}

export type LinkData = { links: Link[]; keywordLinks: KeywordLink[] }

export function countsOf(data: LinkData, keywordId: number) {
  const mine = data.keywordLinks.filter((kl) => kl.keywordId === keywordId && data.links.some((l) => l.id === kl.linkId))
  return { links: mine.filter((kl) => kl.role !== 'nav').length, nav: mine.filter((kl) => kl.role === 'nav').length }
}

function Section({ id, title, count, children, note }: { id: string; title: string; count?: number; children?: ReactNode; note?: ReactNode }) {
  return (
    <section className="kb-sec" aria-labelledby={id} data-part={id.slice(id.lastIndexOf('-') + 1)}>
      <h4 id={id} className="kb-sec__h">
        {title}
        {count !== undefined && <span className="kb-sec__n"> {count}</span>}
      </h4>
      {children}
      {note && <p className="kb-sec__note">{note}</p>}
    </section>
  )
}

// 링크 붙이기 칸: 주소를 붙여 넣고 (이름은 비면 호스트) [붙이기]. 바깥에서 제목을 가져오지 않는다 (7-1)
function AttachForm({ keywordId, roles, under, onDone, onDirty, label }: { keywordId: number; roles: LinkRole[]; under?: number; onDone: (m: string) => void; onDirty: (dirty: boolean) => void; label: string }) {
  const [role, setRole] = useState<LinkRole>(roles[0])
  const [url, setUrl] = useState('')
  const [name, setName] = useState('')
  const dirty = !!(url.trim() || name.trim())
  useEffect(() => {
    onDirty(dirty)
    return () => onDirty(false)
  }, [dirty]) // eslint-disable-line react-hooks/exhaustive-deps -- 바뀔 때만 알린다
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!url.trim()) return
    setBusy(true)
    setError(null)
    try {
      await attachLink(keywordId, { url: url.trim(), label: name.trim(), role, ...(under !== undefined ? { under } : {}) })
      setUrl('')
      setName('')
      onDone(`붙였다: ${LINK_ROLE_LABEL[role]} — ${hostOf(url.trim())}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="kb-attach" onSubmit={submit} aria-label={label}>
      {roles.length > 1 && (
        <select aria-label="역할" value={role} onChange={(e) => setRole(e.target.value as LinkRole)} disabled={busy}>
          {roles.map((r) => (
            <option key={r} value={r}>
              {LINK_ROLE_LABEL[r]}
            </option>
          ))}
        </select>
      )}
      <input type="url" aria-label="주소" placeholder="https://… · obsidian:// · vscode://file" value={url} onChange={(e) => setUrl(e.target.value)} disabled={busy} required />
      <input type="text" aria-label="이름" placeholder="이름 (비면 호스트)" value={name} onChange={(e) => setName(e.target.value)} disabled={busy} maxLength={200} />
      <button type="submit" className="kb-btn" disabled={busy || !url.trim()}>
        {busy ? '붙이는 중…' : '붙이기'}
      </button>
      {error && <p className="error kb-attach__error">붙이지 못함: {error}</p>}
    </form>
  )
}

type Props = {
  base: string
  k: Keyword
  raw: Row // 저장된 줄 (고치기는 이것에서)
  shown: Row // 보이는 줄 (목업 표시 중이면 가짜 글)
  page: PageSchema
  cells: ResolvedCell[]
  parts: ExpandPart[]
  data: LinkData
  mocked: boolean
  guard: LeaveGuard
  onChanged: (message: string) => Promise<void>
  onRefresh: () => Promise<void> // 고치기 저장이 일부만 되고 실패했을 때 다시 읽기 (고치기는 그대로)
  keywords: Keyword[] // 받아 온 줄 전부 — 연관을 브라우저에서 계산한다 (저장하지 않음)
  labels?: Label[] // 살아 있는 레이블, 설정의 차례 (페이지 스키마에 labelIds 칸이 있을 때만)
  settingsTo: string // 설정 › 레이블 주소
  held: ReactNode // 담긴 상황 (HeldIn)
  onOpen: (id: number) => void // 연관 줄을 누르면 그 줄을 옆 칸에 (찾기 칸은 그대로)
  onAdd: (term: string) => void // 후보를 누르면 기존 "새 키워드로 더하기" 길로
  adding: boolean
}

// 보기에만 다른 글: 글 속 [[x]]는 괄호 없이 (18-14 정한 것 3 — 고치기 칸에는 그대로) · 렌즈가 비면 "모든 페르소나"
function viewTextOf(c: ResolvedCell): ((v: unknown) => string) | undefined {
  if (c.key === 'lens') return (v) => display(c, v) || '모든 페르소나'
  if (c.type === 'text' || c.type === 'textarea') return (v) => unwrapLinks(String(v ?? ''))
  return undefined
}

export function Expansion({ base, k, raw, shown, page, cells: given, parts, data, mocked, guard, onChanged, onRefresh, keywords, labels, settingsTo, held, onOpen, onAdd, adding }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const cells = useMemo(() => cellsFor(given, raw), [given, raw])
  const links = useLinkEdits({ k, data, onRefresh })
  const edit = useRowEdit({ root, table: page.source.table, row: raw, cells, onSave: links.onSave, onDone: onChanged })
  const editing = edit.editing && !mocked // 목업 표시를 켜면 보기로, 끄면 고치던 데로
  const dirty = edit.editing && (edit.dirty || links.dirty)
  const { mark } = guard
  useEffect(() => {
    mark('row', dirty)
    return () => mark('row', false)
  }, [dirty, mark])
  // 레이블 칸 (docs/plan/plan-labels.md 8-2절): 고치기는 ligand checkbox-group 그대로, 보기는 칩으로 (칸 줄 아래 한 줄). 레이블이 0개면 고르기 칸 대신 설정으로 가는 한 줄
  const hasLabelCell = !!labels && cells.some((c) => c.key === 'labelIds')
  const pickLabels = hasLabelCell && editing && labels.length > 0
  const nodes = useMemo<LigandNode[]>(
    () => [
      {
        type: 'block',
        columns: 2,
        variant: 'table',
        labelWidth: '8.5em',
        fields: cells.filter((c) => c.key !== 'labelIds' || !hasLabelCell || pickLabels).map((c) => ({ ...c, span: 2, viewText: viewTextOf(c) })),
      },
    ],
    [cells, hasLabelCell, pickLabels],
  )
  const rowLabels = labels ? labelsOfRow(labelIdsOf(shown.labelIds), labels) : []
  const has = (p: ExpandPart) => parts.includes(p)
  const handLinks = (['home', 'repo', 'saved'] as const).flatMap((role) => linksOf(data, k.id, role).map((x) => ({ role, ...x })))
  const home = linksOf(data, k.id, 'home')[0]
  const nav = home ? linksOf(data, k.id, 'nav', home.kl.id) : []

  return (
    <div className="kb-exp" id={`${base}-exp`} data-keyword={k.id} ref={root}>
      {/* 1 머리: 칸 여섯은 Ligand 하나 — 같은 자리에서 보기 ↔ 고치기 (plan-keyword-link-ui.md 8절). 단추 줄은 두 모드에서 같은 높이 */}
      <div className="kb-exp__head" data-part="head">
        <Head
          size="sm"
          actions={
            mocked ? (
              <span className="kb-sec__note">목업 표시 중에는 고칠 수 없다</span>
            ) : (
              <EditBar edit={edit} root={root} onStart={links.reset} onCancel={links.reset} onTrash={() => guard.ask(() => void edit.trash(), '버리고 지우기')} />
            )
          }
        >
          <p className="kb-exp__title">
            <strong>{unwrapLinks(k.term)}</strong>
          </p>
        </Head>
        <EditError edit={edit} />
        <Cells cells={edit.adapter}>
          <LigandLayout nodes={nodes} value={editing ? edit.value : toForm(shown, cells)} mode={editing ? 'edit' : 'view'} onChange={edit.change} />
        </Cells>
        {hasLabelCell && !pickLabels && <LabelCellLine editing={editing} labels={rowLabels} settingsTo={settingsTo} />}
        <p className="kb-sec__note">고친 때 {formatKst(k.updatedAt)} · 대소문자 · 빈칸이 다른 것은 변형에 넣지 않아도 같게 본다</p>
        {held}
      </div>

      {/* 1-2 연관 키워드 — 펼칠 때 계산 (저장하지 않음, 18절) */}
      {has('related') && <RelatedSection id={`${base}-related`} k={k} keywords={keywords} mocked={mocked} onOpen={onOpen} onAdd={onAdd} adding={adding} />}

      {/* 2 · 3은 모드를 따른다: 고치기면 이 자리에 줄마다 이름 · 주소 · 역할 · 떼기 (저장 단추는 위의 하나). 붙이기 칸에 쓰던 것이 남게 보기는 숨기기만 한다 */}
      {editing && <LinkFields ctl={links} k={k} data={data} keywords={keywords} showLinks={has('links')} showNav={has('nav')} />}
      <div className="kb-exp__links" hidden={editing}>
      {/* 2 손으로 넣은 링크 */}
      {has('links') && (
        <Section id={`${base}-links`} title="손으로 넣은 링크" count={handLinks.length} note={handLinks.length ? undefined : '아직 없다 — 아래 칸에 주소를 붙여 넣는다'}>
          {handLinks.length > 0 && (
            <ul className="kb-list">
              {handLinks.map(({ role, kl, link }) => (
                <li key={kl.id} className="kb-item">
                  <span className="kb-item__role">{LINK_ROLE_LABEL[role]}</span>
                  {/* #75: 날 url을 href에 쓰지 않는다 — 같은 판정의 다시 짠 href, 막힌 옛 줄은 링크 없이 까닭 (LinkOut) */}
                  <LinkOut className="kb-item__main" url={link.url}>
                    {/* #44: 이름이 없으면 호스트 + 호스트를 뺀 나머지(경로)까지. 이름이 있으면 옆에 주소 전체(https:// 빼고) */}
                    {link.label || hostOf(link.url)}
                    {appLinkOf(link.url) ? (
                      <>
                        {' '}
                        <AppMark app={appLinkOf(link.url)!} place />
                      </>
                    ) : (
                      <span className="kb-host"> {link.label ? hostOf(link.url) + pathOf(link.url) : pathOf(link.url)} ↗</span>
                    )}
                  </LinkOut>
                  <OriginTag origin={link.origin} />
                </li>
              ))}
            </ul>
          )}
          {!mocked && <AttachForm keywordId={k.id} roles={['home', 'repo', 'saved']} label="링크 붙이기" onDone={(m) => void onChanged(m)} onDirty={(on) => mark('attach', on)} />}
        </Section>
      )}

      {/* 3 사이트 내비게이션 — 대표 홈페이지가 있을 때만. 손으로 옮겨 적는다 (가져오기는 다음 판, 정한 것 8) */}
      {has('nav') && home && (
        <Section id={`${base}-nav`} title={`사이트 내비게이션 — ${hostOf(home.link.url)}`} count={nav.length} note={nav.length ? undefined : '아직 없다 — 홈페이지의 메뉴를 아래 칸에 손으로 옮겨 적는다'}>
          {nav.length > 0 && (
            <ul className="kb-chips">
              {nav.map(({ kl, link }) => (
                <li key={kl.id}>
                  <LinkOut className="kb-chip" url={link.url} title={safeHref(link.url) ?? undefined}>
                    {link.label || pathOf(link.url) || hostOf(link.url)}
                    {appLinkOf(link.url) && (
                      <>
                        {' '}
                        <AppMark app={appLinkOf(link.url)!} place={!!link.label} />
                      </>
                    )}
                  </LinkOut>
                </li>
              ))}
              <li className="kb-chips__origin">
                <OriginTag origin="hand" /> 손으로 옮겨 적음
              </li>
            </ul>
          )}
          {!mocked && <AttachForm keywordId={k.id} roles={['nav']} under={home.kl.id} label="내비게이션 옮겨 적기" onDone={(m) => void onChanged(m)} onDirty={(on) => mark('attach-nav', on)} />}
        </Section>
      )}
      </div>

      {/* 4 우리 문서 — 펼칠 때 찾는다 (저장하지 않음). 키워드 · 풀어 쓴 말 · 변형으로 */}
      {useHasDocs() && has('docs') && <DocsSection id={`${base}-docs`} k={k} />}

      {/* 5 메모 — 메모 저장 자리가 생긴 뒤 (#30) */}
      {has('memo') && <Section id={`${base}-memo`} title="메모" note="메모 저장 자리가 정해지면 이 키워드가 든 메모가 여기에" />}

      {/* 6 만들어 붙인 검색 주소 — 저장하지 않고 지금 만든다 */}
      {has('search') && (
        <Section id={`${base}-search`} title="만들어 붙인 검색 주소" count={SEARCH_TEMPLATES.length}>
          <SearchList k={k} />
        </Section>
      )}
    </div>
  )
}

// ── 연관 키워드 (덩이 5, docs/plan/plan-ceo-keyword-board.md 18절) ──
// 언급한 키워드(out) · 언급된 곳(in) · 후보([[ ]]로 감싼, 아직 키워드가 아닌 말). 어느 칸에서 나왔나 · 후보인지는 글자로 (색 · 흐림만으로 가르지 않음)

function RelatedList({ items, onOpen, label }: { items: Related[]; onOpen: (id: number) => void; label: string }) {
  return (
    <ul className="kb-list kb-related__list" aria-label={label}>
      {items.map((r) => (
        <li key={r.keyword.id} className="kb-item kb-item--related">
          <button type="button" className="kb-related__go" onClick={() => onOpen(r.keyword.id)} aria-label={`${r.keyword.term} — 옆 칸에 열기 (${r.from.map((f) => RELATED_FIELD_LABEL[f]).join(' · ')})`}>
            {r.keyword.term}
          </button>
          <span className="kb-related__from">{r.from.map((f) => `[${RELATED_FIELD_LABEL[f]}]`).join(' ')}</span>
        </li>
      ))}
    </ul>
  )
}

function RelatedSection({ id, k, keywords, mocked, onOpen, onAdd, adding }: { id: string; k: Keyword; keywords: Keyword[]; mocked: boolean; onOpen: (id: number) => void; onAdd: (term: string) => void; adding: boolean }) {
  const m = useMemo(() => mentions(k, keywords), [k, keywords])
  const count = m.out.length + m.in.length
  const empty = count === 0 && m.candidates.length === 0
  return (
    <Section id={id} title="연관 키워드" count={count} note={empty ? '없다 — 메모 · 변형 · 검색에 덧붙임 · 풀어 쓴 말에 다른 키워드의 이름이 나오면 저절로 잇는다. 아직 없는 말은 [[이름]]으로 감싸면 후보가 된다' : undefined}>
      {!empty && (
        <div className="kb-related">
          <div className="kb-related__group" data-related="out">
            <p className="kb-related__h">
              언급한 키워드 <span className="kb-sec__n">{m.out.length}</span>
            </p>
            {m.out.length ? <RelatedList items={m.out} onOpen={onOpen} label="언급한 키워드" /> : <p className="kb-sec__note">없음</p>}
          </div>
          <div className="kb-related__group" data-related="in">
            <p className="kb-related__h">
              언급된 곳 <span className="kb-sec__n">{m.in.length}</span>
            </p>
            {m.in.length ? <RelatedList items={m.in} onOpen={onOpen} label="언급된 곳" /> : <p className="kb-sec__note">없음</p>}
          </div>
          {m.candidates.length > 0 && (
            <div className="kb-related__group" data-related="candidates">
              <p className="kb-related__h">
                후보 <span className="kb-sec__n">{m.candidates.length}</span>
              </p>
              <ul className="kb-chips" aria-label="후보 — 아직 키워드가 아님">
                {m.candidates.map((c) => (
                  <li key={c.text}>
                    <button
                      type="button"
                      className="kb-chip kb-chip--candidate"
                      disabled={mocked || adding}
                      onClick={() => onAdd(c.text)}
                      aria-label={`후보 「${c.text}」 — 누르면 새 키워드로 더하기 (${c.from.map((f) => RELATED_FIELD_LABEL[f]).join(' · ')})`}
                    >
                      <span className="kb-chip__label">후보</span> {c.text}
                    </button>
                  </li>
                ))}
                <li className="kb-chips__origin">{mocked ? '목업 표시 중에는 더하지 않는다' : '누르면 새 키워드로 더하기 — 저절로 등록하지 않는다'}</li>
              </ul>
            </div>
          )}
        </div>
      )}
    </Section>
  )
}

// 보이는 주소: 퍼센트 꼴을 글자로 풀어 보인다 (브라우저 주소창과 같게 — 한글 키워드가 %EC…로 길어지지 않게). 누르는 주소(href)는 그대로
const shownUrl = (url: string) => {
  try {
    return decodeURI(url)
  } catch {
    return url
  }
}

// preview = 더하기 전 미리 보기: Tab 차례에서 뺀다 (칸 다음 Tab이 곧 옆 칸으로). 눌러서 가는 것은 같다
export function SearchList({ k, preview = false }: { k: Pick<Keyword, 'term'> & Partial<Pick<Keyword, 'expansion' | 'searchWith'>>; preview?: boolean }) {
  return (
    <ul className="kb-list">
      {SEARCH_TEMPLATES.map((t) => {
        const s = searchUrl(t, k)
        return (
          <li key={t.id} className="kb-item kb-item--search">
            <span className="kb-item__role">{t.label}</span>
            <a className="kb-item__main kb-url" href={s.url} tabIndex={preview ? -1 : undefined} target="_blank" rel="noopener noreferrer" aria-label={`${t.label}에서 「${s.query}」 찾기 — 누르면 키워드가 ${t.goesTo}으로 간다`}>
              {shownUrl(s.url)}
            </a>
            <span className="kb-goes">누르면 {t.goesTo}으로</span>
            <OriginTag origin="made" />
          </li>
        )
      })}
    </ul>
  )
}

// ── 우리 문서 (덩이 4, docs/plan/plan-ceo-keyword-board.md 6절) ──
// 펼칠 때 · 미리 볼 때만 GET /api/docs/search. 줄마다 찾지 않는다 (목록의 줄 수만큼 요청이 나가지 않게)

// 찾는 길은 검색 묶음이 준다 (app/parts/search.tsx — App.tsx가 내려 준다). 묶음이 없는 판에서는 null이고, 덩이를 그리지도 묻지도 않는다
type SearchDocs = (terms: string[]) => Promise<DocSearch>
const DocSearchContext = createContext<SearchDocs | null>(null)
export const DocSearchProvider = DocSearchContext.Provider
export const useHasDocs = () => useContext(DocSearchContext) !== null

type DocState = { loading: boolean; data: DocSearch | null; error: string | null }

// delay: 칸에 치는 동안(미리 보기)은 잠깐 기다렸다가 찾는다. 다시 찾는 동안에도 전의 결과를 보인다 (흔들리지 않게)
export function useDocSearch(terms: string[], delay = 0): DocState {
  const searchDocs = useContext(DocSearchContext)
  const key = searchDocs ? terms.join('\n') : ''
  const [state, setState] = useState<DocState>({ loading: !!key, data: null, error: null })
  useEffect(() => {
    if (!key || !searchDocs) {
      setState({ loading: false, data: null, error: null })
      return
    }
    let alive = true
    setState((s) => ({ ...s, loading: true }))
    const timer = setTimeout(() => {
      searchDocs(key.split('\n')).then(
        (data) => alive && setState({ loading: false, data, error: null }),
        (e: unknown) => alive && setState({ loading: false, data: null, error: e instanceof Error ? e.message : String(e) }),
      )
    }, delay)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [key, delay, searchDocs])
  return state
}

const quoted = (terms: string[]) => terms.map((t) => `「${t}」`).join(' · ')

// 말마다 어떻게 찾았나: 한 글자는 찾지 않음 · 영문 세 글자 이하는 낱말로만 · 그 밖은 줄 수
function TermNotes({ data }: { data: DocSearch }) {
  const plainOnly = data.terms.every((t) => t.rule === 'plain')
  if (data.terms.length < 2 && plainOnly) return null
  return (
    <p className="kb-sec__note kb-docs__terms">
      {data.terms.map((t, i) => (
        <span key={t.text}>
          {i > 0 && ' · '}「{t.text}」 {t.rule === 'short' ? '한 글자라 찾지 않음' : `${t.rule === 'word' ? '낱말로만 ' : ''}${t.lines}줄`}
        </span>
      ))}
    </p>
  )
}

// 결과를 묶음(조사 · 설계 · 기획 · 명세 · 인계 · 그 밖) 차례로, 묶음 안은 문서마다 한 덩이 (서버 차례 — 맞은 줄이 많은 문서부터).
// 문서 이름이 링크(누르면 문서 사이트를 새 탭으로) · 그 아래 맞은 줄마다 가까운 제목 · 줄 번호 · 조각. 같은 제목이 이어지면 다시 쓰지 않는다
export function DocHitList({ data, preview = false, limit }: { data: DocSearch; preview?: boolean; limit?: number }) {
  const hits = limit === undefined ? data.hits : data.hits.slice(0, limit)
  const many = data.terms.filter((t) => t.rule !== 'short').length > 1
  return (
    <div className="kb-docs">
      {DOC_GROUPS.map((g) => {
        const mine = hits.filter((h) => h.group === g)
        if (!mine.length) return null
        const files = [...new Set(mine.map((h) => h.path))].map((path) => ({ path, hits: mine.filter((h) => h.path === path) }))
        return (
          <div key={g} className="kb-docs__group" data-group={g}>
            <p className="kb-docs__gh">
              {DOC_GROUP_LABEL[g]} <span className="kb-sec__n">{files.length}개 문서</span>
            </p>
            <ul className="kb-list">
              {files.map((f) => (
                <li key={f.path} className="kb-item kb-item--doc">
                  <a
                    className="kb-item__main"
                    href={docUrl(f.path)}
                    target="_blank"
                    rel="noopener noreferrer"
                    tabIndex={preview ? -1 : undefined}
                    aria-label={`docs/${f.path} — 문서 사이트를 새 탭으로`}
                  >
                    {f.path.slice(f.path.lastIndexOf('/') + 1).replace(/\.md$/, '')}
                    <span className="kb-host"> docs/{f.path}</span>
                  </a>
                  <OriginTag origin="docs" />
                  <ul className="kb-docs__hits">
                    {f.hits.map((d, i) => (
                      <li key={d.line} className="kb-docs__hit">
                        <span className="kb-docs__where">
                          {d.heading && d.heading !== f.hits[i - 1]?.heading ? `${d.heading} · ` : ''}
                          {d.line}줄
                          {many && <span className="kb-docs__via"> · 「{d.term}」로 맞음</span>}
                        </span>
                        <span className="kb-snippet">{d.snippet}</span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </div>
  )
}

function docsSummary(data: DocSearch) {
  const { files, lines } = data.total
  const shown = data.hits.length
  return `docs/ 문서 ${data.scanned}개 가운데 ${files}개 · ${lines}줄${lines > shown ? ` — 많이 나온 문서부터 ${shown}줄 (한 문서에서 3줄까지)` : ''}`
}

const allShort = (data: DocSearch) => data.terms.every((t) => t.rule === 'short')
const SHORT_NOTE = '한 글자는 찾지 않는다 (문서 전체가 걸려서) — 두 글자부터'
const FIRST = 6 // 옆 칸이 너무 길어지지 않게 처음에 보이는 줄. 나머지는 [더 보기]

function DocsSection({ id, k }: { id: string; k: Keyword }) {
  const aliasKey = k.aliases.join('\n')
  const terms = useMemo(() => docTermsOf(k), [k.term, k.expansion, aliasKey]) // eslint-disable-line react-hooks/exhaustive-deps -- aliases는 aliasKey로
  const { loading, data, error } = useDocSearch(terms, 250) // 화살표를 따라 상세가 바뀐다 — 머문 뒤에만 (미리 보기와 같은 값)
  const [all, setAll] = useState(false)
  const rest = data ? data.hits.length - FIRST : 0
  return (
    <Section id={id} title="우리 문서" count={data && !allShort(data) ? data.hits.length : undefined}>
      {error ? (
        <p className="error kb-sec__note">찾지 못함: {error}</p>
      ) : !data ? (
        <p className="kb-sec__note">{loading ? `이 저장소 docs/에서 ${quoted(terms)} 찾는 중…` : ''}</p>
      ) : allShort(data) ? (
        <p className="kb-sec__note kb-docs__short">{SHORT_NOTE}</p>
      ) : data.hits.length === 0 ? (
        <p className="kb-sec__note kb-docs__none">이 저장소 docs/에서 {quoted(terms)} 0곳</p>
      ) : (
        <>
          <p className="kb-sec__note kb-docs__sum">{docsSummary(data)}</p>
          <DocHitList data={data} limit={all ? undefined : FIRST} />
          {rest > 0 && (
            <button type="button" className="kb-btn kb-btn--quiet kb-docs__more" aria-expanded={all} onClick={() => setAll((a) => !a)}>
              {all ? '앞의 것만 보기' : `나머지 ${rest}줄 더 보기`}
            </button>
          )}
        </>
      )}
      {data && !allShort(data) && <TermNotes data={data} />}
    </Section>
  )
}

// 새 키워드 미리 보기: 친 말 하나로, 잠깐 기다렸다가 · 앞의 셋만 (Tab 차례에서 뺌)
export function DocPreview({ term }: { term: string }) {
  const terms = useMemo(() => docTermsOf({ term }), [term])
  const { loading, data, error } = useDocSearch(terms, 250)
  const n = data?.hits.length ?? 0
  return (
    <>
      <p className="kb-sec__h">
        우리 문서 {data && !allShort(data) && n > 0 && <span className="kb-sec__n">{data.total.files}개 문서 · {data.total.lines}줄</span>}
      </p>
      {error ? (
        <p className="error kb-sec__note">찾지 못함: {error}</p>
      ) : !data ? (
        <p className="kb-sec__note">{loading ? '찾는 중…' : ''}</p>
      ) : allShort(data) ? (
        <p className="kb-sec__note kb-docs__short">{SHORT_NOTE}</p>
      ) : n === 0 ? (
        <p className="kb-sec__note kb-docs__none">이 저장소 docs/에서 {quoted(terms)} 0곳</p>
      ) : (
        <DocHitList data={data} preview limit={3} />
      )}
      {data && !allShort(data) && <TermNotes data={data} />}
    </>
  )
}
