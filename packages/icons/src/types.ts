// 아이콘 자료의 꼴 (docs/plan/plan-icon-policy.md 4-2절). React를 모른다 — 같은 자료를 나중에 웹 컴포넌트도 읽는다

// 그릴 수 있는 태그와 속성은 이것이 전부다. style · class · id · href · on… 은 자리가 없다
type Paint = { readonly fill?: 'none' | 'currentColor' }
export type IconNode =
  | readonly ['path', Paint & { readonly d: string }]
  | readonly ['circle', Paint & { readonly cx: string; readonly cy: string; readonly r: string }]
  | readonly ['ellipse', Paint & { readonly cx: string; readonly cy: string; readonly rx: string; readonly ry: string }]
  | readonly ['line', Paint & { readonly x1: string; readonly y1: string; readonly x2: string; readonly y2: string }]
  | readonly ['rect', Paint & { readonly width: string; readonly height: string; readonly x?: string; readonly y?: string; readonly rx?: string; readonly ry?: string }]
  | readonly ['polyline' | 'polygon', Paint & { readonly points: string }]

export type IconData = {
  readonly from: string // 'lucide@<판>/<그쪽 이름>' 이나 'own' (직접 그린 것)
  readonly group: 'go' | 'do' | 'state' | 'thing' // 이동 · 동작 · 상태 · 내용
  readonly label: string // 보이는 이름 — 고르는 화면과 찾기에. 단추의 이름(aria-label)이 아니다
  readonly tags: readonly string[] // 찾기 낱말
  readonly default: readonly IconNode[]
  readonly active?: 'filled' // 켜짐 = 같은 모양을 채움. 켜고 끄는 것만
}
