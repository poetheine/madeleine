import { LigandLayout, stopAtRefused, type FieldType, type FormData, type LigandAdapter, type LigandNode } from '@madeleine/ligand'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useBooks } from '../../../entities/book'
import {
  AUTHORSHIP_LABELS,
  CHECK_LABELS,
  getManifest,
  isLocked,
  matchPost,
  mockGroup,
  mockPost,
  patchPost,
  type CheckValue,
  type ManifestGroup,
  type ManifestPost,
  type PostPatch,
} from '../../../entities/manifest'
import { useFetch } from '@madeleine/foundry/api'
import { postsPath } from '../../../shared/lens'
import { useCaptureLink } from '@madeleine/foundry/capture-view'
import { formatKst, MASK, useMock } from '@madeleine/foundry/lib'
import { Ask, Button, Cells, Head, Loadable, NO_CELLS, ReadFailed, Reads, useLeaveGuard, useLoadCells, type LeaveGuard } from '@madeleine/foundry/ui'
import './post.css'

// 글 한 편 (spec-gliam-forms 8절): ligand 스키마로 그린 폼.
// 카드 셋 — 브런치(보기) · 판정과 잠금(보기) · 메모와 점검(고침). 고칠 수 있는 칸은 서버가 다시 확인한다.
// 고치는 칸 셋은 Vaadin (이슈 #142 걸음 4). 고치기를 누를 때 받고, 다 받은 뒤에 연다 (docs/security/security-ui-vaadin.md VA16)
const EDIT_CELLS: FieldType[] = ['select', 'textarea']
const CHECK_OPTIONS = Object.entries(CHECK_LABELS).map(([value, label]) => ({ value, label }))
const PART_OPTIONS = ['도움말', '요청 원문', '하이라이트'].map((p) => ({ value: p, label: p }))
const AUTHORSHIP_OPTIONS = Object.entries(AUTHORSHIP_LABELS).map(([value, label]) => ({ value, label }))

const NODES: LigandNode[] = [
  {
    type: 'card',
    title: '브런치',
    children: [
      {
        type: 'block',
        columns: 2,
        fields: [
          { key: 'no', label: '번호', type: 'number', mode: 'view' },
          { key: 'episode', label: '회차', type: 'number', mode: 'view' },
          { key: 'title', label: '제목', type: 'text', mode: 'view', span: 2 },
          { key: 'published', label: '발행', type: 'text', mode: 'view' },
          { key: 'file', label: '원고 파일', type: 'text', mode: 'view' },
        ],
      },
    ],
  },
  {
    type: 'card',
    title: '판정 · 잠금 (보기만: 바꾸는 길은 이슈 · 작가 승인)',
    children: [
      {
        type: 'block',
        columns: 2,
        fields: [
          { key: 'authorship', label: '판정', type: 'select', options: AUTHORSHIP_OPTIONS, mode: 'view' },
          { key: 'locked', label: '잠김', type: 'checkbox', mode: 'view' },
          { key: 'authorParts', label: '작가 부분', type: 'checkbox-group', options: PART_OPTIONS, mode: 'view', span: 2 },
        ],
      },
    ],
  },
  {
    type: 'card',
    title: '메모 · 점검',
    children: [
      {
        type: 'block',
        columns: 2,
        fields: [
          { key: 'facts', label: '사실 점검', type: 'select', options: CHECK_OPTIONS },
          { key: 'metaphor', label: '은유 점검', type: 'select', options: CHECK_OPTIONS },
          { key: 'description', label: '메모', type: 'textarea', rows: 5, placeholder: '작가의 메모', span: 2 },
        ],
      },
    ],
  },
]

// 매니페스트 글 → 폼 값 (점검의 빈 값은 'none'으로: ligand select 값은 글자 · 숫자)
function toForm(post: ManifestPost): FormData {
  return {
    no: post.brunch?.no ?? null,
    episode: post.episode,
    title: post.title ?? '',
    published: formatKst(post.brunch?.published),
    file: post.file ?? '아직',
    authorship: post.authorship,
    locked: isLocked(post),
    authorParts: post.authorParts ?? [],
    facts: post.checks?.facts ?? 'none',
    metaphor: post.checks?.metaphor ?? 'none',
    description: post.description ?? '',
  }
}

const checkOf = (v: unknown): CheckValue => (v === 'none' || v == null ? null : (v as CheckValue))

// 바뀐 칸만 보낸다
function diff(before: FormData, after: FormData): PostPatch | null {
  const patch: PostPatch = {}
  if ((after.description ?? '') !== (before.description ?? '')) patch.description = String(after.description ?? '')
  const checks: PostPatch['checks'] = {}
  if (after.facts !== before.facts) checks.facts = checkOf(after.facts)
  if (after.metaphor !== before.metaphor) checks.metaphor = checkOf(after.metaphor)
  if (Object.keys(checks).length) patch.checks = checks
  return Object.keys(patch).length ? patch : null
}

function find(groups: ManifestGroup[], source: string, id: string) {
  for (const g of groups) {
    const post = g.posts.find((p) => matchPost(p, source, id))
    if (post) return { group: g, post }
  }
  return null
}

type Message = { tone: 'ok' | 'error'; text: string } | null

function PostForm({
  bookId,
  group,
  post,
  onSaved,
  setMessage,
  mocked,
  guard,
}: {
  bookId: string
  group: ManifestGroup
  post: ManifestPost
  onSaved: () => void
  setMessage: (m: Message) => void
  mocked: boolean // 목업 표시 중: 가짜 값이 저장되지 않게 고치기를 막는다
  guard: LeaveGuard
}) {
  const loadCells = useLoadCells()
  const root = useRef<HTMLDivElement>(null)
  const original = toForm(post)
  const [value, setValue] = useState<FormData>(original)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [cells, setCells] = useState<LigandAdapter | null>(null)
  const opening = useRef(false)
  // 고치던 것을 말없이 잃지 않게 — 키워드 · 링크 화면과 같은 묻기 (shared/ui/leave.ts). 취소 단추는 그 화면들처럼 묻지 않는다
  const dirty = editing && diff(original, value) !== null
  const { mark, asked } = guard
  useEffect(() => {
    mark('post', dirty)
    return () => mark('post', false)
  }, [dirty, mark])
  const last = useRef<HTMLElement | null>(null) // 초점이 마지막으로 있던 칸: [계속 고치기]는 그리로 돌아간다
  const stay = () => {
    asked?.stay()
    if (last.current?.isConnected) last.current.focus()
  }

  const edit = async () => {
    if (opening.current) return
    opening.current = true
    setMessage(null)
    try {
      setCells(await loadCells(EDIT_CELLS))
      setEditing(true)
    } catch {
      setMessage({ tone: 'error', text: NO_CELLS })
    } finally {
      opening.current = false
    }
  }
  const cancel = () => {
    setValue(original)
    setEditing(false)
  }

  const save = async () => {
    if (stopAtRefused(root.current!)) return
    const patch = diff(original, value)
    if (!patch) {
      setEditing(false)
      return
    }
    setSaving(true)
    try {
      const r = await patchPost(bookId, post.key, patch)
      setMessage({ tone: 'ok', text: `저장함 · 고친 칸 ${r.changed}개 (파일에는 아직 안 들어감)` })
      setEditing(false)
      onSaved()
    } catch (e) {
      setMessage({ tone: 'error', text: `저장하지 못함: ${e instanceof Error ? e.message : String(e)}` })
    } finally {
      setSaving(false)
    }
  }

  const layout = <LigandLayout nodes={NODES} value={value} mode={editing ? 'edit' : 'view'} onChange={setValue} />
  return (
    <div
      ref={root}
      className="page"
      onFocus={(e) => {
        if (e.target.matches('textarea, vaadin-select-value-button')) last.current = e.target as HTMLElement
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing || !asked) return
        e.preventDefault()
        e.stopPropagation()
        stay()
      }}
    >
      <Head
        actions={
          mocked ? (
            <span className="muted">목업 표시 중에는 고칠 수 없다</span>
          ) : editing ? (
            <>
              <Button key="cancel" label="취소" disabled={saving} onClick={cancel} />
              <Button key="save" label={saving ? '저장 중…' : '저장'} kind="primary" disabled={saving} onClick={save} />
            </>
          ) : (
            <Button key="edit" label="고치기" kind="primary" icon="pencil" onClick={edit} />
          )
        }
      >
        <h2>
          {post.title ?? (mocked ? MASK : post.key)}
          <span className="page__sub">{group.title ?? '묶음 없음'}{post.episode != null ? ` · ${post.episode}화` : ''}</span>
        </h2>
      </Head>
      {asked && <Ask asked={asked} onStay={stay} />}
      <Cells cells={cells}>{layout}</Cells>
    </div>
  )
}

export function PostPage() {
  // 주소 /posts/<출처>/<번호> (예: /posts/brunch/382, 출처 번호가 없으면 /posts/key/<key>)
  const { bookId = '', source = '', id = '' } = useParams()
  const books = useBooks()
  const manifest = useFetch(() => getManifest(bookId), [bookId])
  const { seed } = useMock()
  const [round, setRound] = useState(0) // 버리기로 하면 폼을 처음부터
  const guard = useLeaveGuard(() => setRound((n) => n + 1))
  const bookTitle = books.state.status === 'ready' ? books.state.data.books.find((b) => b.id === bookId)?.title : undefined
  // 저장 알림은 페이지에 둔다: 저장 뒤 다시 읽는 동안 폼이 잠깐 내려가도 알림은 남게
  const [message, setMessage] = useState<Message>(null)
  // 뒤로 = 그 책의 글 목록. 갈무리 보기: 고리의 href · 화면 글에 책 id · 글 key가 없게 (찾기 · 저장은 주소의 진짜 값으로)
  const bookLink = useCaptureLink()(postsPath(bookId))
  const shown = (v: string) => (seed !== null ? MASK : v)
  return (
    <div className="page post">
      <p className="muted">
        <Link {...bookLink}>← {bookTitle ?? shown(bookId)}</Link>
      </p>
      {message && <p role={message.tone === 'ok' ? 'status' : 'alert'} className={message.tone === 'ok' ? 'save-note' : 'error'}>{message.text}</p>}
      <Reads states={[books.state, manifest.state]}>
        <ReadFailed state={books.state} what="책 목록을" />
        <Loadable state={manifest.state} what="글 목록을">
          {(data) => {
            const found = find(data.groups, source, id)
            if (!found) return <p className="error">없는 글: {source}/{shown(id)}</p>
            // 찾기는 진짜 값으로, 보이기는 목업으로 (목업 중일 때)
            const index = data.groups.indexOf(found.group)
            const group = seed !== null ? mockGroup(found.group, seed, index) : found.group
            const post = seed !== null ? mockPost(found.post, seed) : found.post
            return (
              <PostForm
                key={`${source}/${id}/${seed ?? 'real'}/${round}`}
                bookId={bookId}
                group={group}
                post={post}
                mocked={seed !== null}
                guard={guard}
                setMessage={setMessage}
                onSaved={() => {
                  manifest.reload()
                  books.reload()
                }}
              />
            )
          }}
        </Loadable>
      </Reads>
    </div>
  )
}
