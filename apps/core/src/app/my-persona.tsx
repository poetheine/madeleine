import { useMemo, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { MY_PERSONA_APP } from '@schemas/my-persona-home'
import { isMyPersonaId } from '@schemas/my-persona-schema'
import { errorReason, useMock } from '@madeleine/foundry/lib'
import { defaultPersona, loadCurrentPersonaId, PersonaListProvider, PersonaListStateProvider, personaOf, usePersonaPrefs, usePersonas } from '@madeleine/foundry/persona'
import { NoticeView } from '@madeleine/shell'
import { useMyPersonas } from '@/entities/my-persona'
import { PERSONAS } from './personas'
import { myPersonaDef } from './personas/mine'
import { situationIdAt } from './situation'

// 사용자가 만든 페르소나를 앱에 든 것과 함께 세운다 (이슈 #21 걸음 2, docs/plan/plan-persona-create.md 6절)

// 페르소나의 목록: 앱에 든 것 뒤에 만든 것. 만든 것이 없으면 앱에 든 목록 그대로 (같은 배열)
export function AllPersonas({ children }: { children: ReactNode }) {
  const { status, list } = useMyPersonas()
  const { on } = useMock()
  const all = useMemo(() => (list.length ? [...PERSONAS, ...list.map((p) => myPersonaDef(p, on))] : PERSONAS), [list, on])
  return (
    <PersonaListStateProvider value={status === 'off' ? 'ready' : status}>
      <PersonaListProvider value={all}>{children}</PersonaListProvider>
    </PersonaListStateProvider>
  )
}

export function myPersonaIdAt(pathname: string): string | null {
  const [, app, id = ''] = pathname.split('/')
  return app === MY_PERSONA_APP && isMyPersonaId(id) ? id : null
}

// 주소나 이 탭의 기억이 만든 페르소나를 가리키는데 아직 모르면 화면을 세우지 않는다 — 다른 페르소나를 빌려 그리면 그 사이에 친 메모가 거기에 남고 기억도 바뀐다 (docs/security/security-persona-create.md PC10).
// 앱에 든 페르소나의 주소와 상황의 주소는 기다리지 않는다 — 상황에는 페르소나의 자리가 없다. 거기서 만들기와 나가기만 따로 막는다 (useOwnUnread). 기억만 가리키는데 없는 것이면 기본 페르소나로 간다 (current.ts)
export function MyPersonaGate({ children }: { children: ReactNode }) {
  const { status, why, reload } = useMyPersonas()
  const { pathname } = useLocation()
  const list = usePersonas()
  const { prefs } = usePersonaPrefs()
  const { on } = useMock()
  const at = myPersonaIdAt(pathname)
  const held = at ?? (personaOf(list, pathname) || situationIdAt(pathname) !== null ? null : loadCurrentPersonaId())
  if (status === 'off' || !isMyPersonaId(held) || list.some((p) => p.id === held)) return <>{children}</>
  if (status === 'loading') return <p className="muted" role="status">읽는 중…</p>
  if (status === 'error') {
    const other = defaultPersona(list, prefs)
    return (
      <NoticeView
        notice={{
          id: 'my-personas-failed',
          place: 'cover',
          icon: 'info-circle',
          title: '만든 페르소나를 읽지 못했다',
          why: errorReason(why, on) || undefined,
          steps: [{ kind: 'button', label: '다시 읽기', press: reload }, { kind: 'link', to: other.home, label: `${other.label} 홈으로` }],
          lang: 'ko',
        }}
      />
    )
  }
  if (at === null) return <>{children}</>
  // 주소만으로는 지운 것인지 잘못 친 것인지 모른다. 페르소나 관리는 있는 페르소나의 앞머리로 — 이 id의 아래로 보내면 이 안내로 돌아온다
  return (
    <NoticeView
      notice={{
        id: 'my-persona-missing',
        place: 'cover',
        icon: 'map',
        title: '없는 페르소나다',
        why: '지웠거나, 주소를 잘못 쳤다. 지운 것이면 페르소나 관리의 “지운 것”에서 되돌릴 수 있다.',
        steps: [{ kind: 'link', to: `${defaultPersona(list, prefs).base}/personas`, label: '페르소나 관리' }, { kind: 'link', to: '/', label: '홈으로' }],
        lang: 'ko',
      }}
    />
  )
}
