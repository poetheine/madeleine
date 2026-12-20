# UI 라이브러리 섞어 쓰기

[English](../mixing-ui-libraries.md) · [개념](./concepts.md) · [자주 묻는 것](./faq.md)

Madeleine의 화면에 다른 UI 라이브러리를 들이는 방법과, 들일 때 부딪히는 것을 정리한 글입니다. React와 CSS를 다뤄 본 개발자를 위한 글입니다.

## 지금 무엇으로 그리나

| 자리 | 무엇 |
|---|---|
| 폼의 입력 칸 여덟 가지 | [Vaadin](https://vaadin.com/docs/latest/components) 웹 컴포넌트. [Ligand](./concepts.md) 어댑터로 이어져 있습니다 |
| 홈과 메모의 버튼 | Vaadin |
| 셸, 홈 카드, 목록 | 직접 쓴 HTML과 CSS |

화면은 "글자 칸 하나, 날짜 칸 하나"라고만 선언합니다. 그것을 무엇으로 그릴지 정하는 파일은 `apps/core/src/app/ui-libraries.ts`입니다.

## 길 셋

| 하고 싶은 것 | 길 |
|---|---|
| 입력 칸 몇 개만 다른 라이브러리로 | 지금 어댑터에서 그 칸만 바꿉니다. **가장 작고, 여기서 시작하기를 권합니다** |
| 입력 칸을 모두 다른 라이브러리로 | 어댑터를 새로 만듭니다 |
| 새로 만드는 화면이나 앱 안에서만 | 그 화면에서 라이브러리를 직접 씁니다. 폼은 되도록 Ligand로 선언합니다 |

## 칸 하나만 바꾸기

글자 칸을 다른 컴포넌트로 바꾸는 예입니다. 파일을 하나 만듭니다.

`apps/core/src/app/my-cells.tsx`

```tsx
import type { CellComponent, LigandAdapter } from '@madeleine/ligand'

// 여기의 <input>을 쓰려는 라이브러리의 컴포넌트로 바꿉니다
const MyText: CellComponent<'text'> = ({ schema, value, onChange }) => (
  <input
    className="my-text"
    value={value ?? ''}
    onChange={(e) => onChange(e.currentTarget.value)}
    aria-label={schema.label}
    disabled={schema.disabled}
    readOnly={schema.readonly}
    required={schema.required}
  />
)

export const withMyCells = (base: LigandAdapter): LigandAdapter => ({ ...base, cells: { ...base.cells, text: MyText } })
```

`apps/core/src/app/ui-libraries.ts`의 맨 위에 불러오는 줄을 더하고, `FORMS`를 만드는 줄을 바꿉니다.

```ts
import { withMyCells } from './my-cells'
```

```ts
export const FORMS = formsOf(UI_BASE, (types) => loadBase(types).then(withMyCells))
```

이제 모든 폼의 글자 칸이 새 컴포넌트로 그려지고, 나머지 일곱 가지는 Vaadin 그대로입니다. 폼을 쓰는 화면은 고치지 않았습니다.

**지킬 것**

- 값의 모양은 라이브러리가 아니라 Ligand의 것을 따릅니다. 날짜는 `YYYY-MM-DD` 글자이고, 비운 숫자는 `null`입니다. 라이브러리가 `Date`를 주면 칸 안에서 바꿉니다.
- `label`, `disabled`, `readonly`, `required`를 컴포넌트에 넘깁니다. 빠뜨리면 화면 낭독기가 칸의 이름을 읽지 못하거나, 막아야 할 칸이 열립니다.
- 값은 `value`로 받고 `onChange`로만 알립니다. 칸이 값을 따로 기억하지 않습니다.

## 어댑터를 새로 만들기

`packages/ui-vaadin`이 본보기입니다. 그 옆에 패키지를 하나 만들고 여덟 가지 칸을 모두 잇습니다: `text`, `textarea`, `number`, `date`, `select`, `checkbox`, `checkbox-group`, `radio-group`.

- 하나라도 빠지면 `pnpm typecheck`가 멈춥니다.
- 칸마다 `lazy`로 부릅니다. 바로 부르면 폼이 없는 화면까지 라이브러리를 받습니다.
- 라이브러리가 앱 전체를 감싸야 하면 어댑터의 `Provider`에 둡니다.
- 만든 어댑터를 `ui-libraries.ts`의 `loadBase`에 잇습니다.

## 부딪히는 것

### CSS

Madeleine의 CSS와 라이브러리의 CSS는 **서로 갇혀 있지 않습니다.**

| 라이브러리가 하는 일 | 일어나는 일 |
|---|---|
| `:root`에 `--accent`나 `--muted` 같은 변수를 적음 | Madeleine의 색이 바뀝니다. 이름이 같은 변수가 있기 때문입니다. shadcn/ui의 기본 변수가 그렇습니다 |
| `html { font-size: … }`를 적음 | 화면 전체의 글자 크기가 바뀝니다 |
| `button`, `body`, `*`를 초기화함 | 우리 화면의 모양이 물듭니다. Tailwind의 Preflight가 그렇습니다 |
| `z-index: 9999`처럼 높은 값을 씀 | 머리와 상태바를 덮습니다 |

거꾸로 Madeleine의 `button` 규칙도 라이브러리의 버튼에 닿습니다.

**막는 법**

1. 초기화 CSS는 빼고 들입니다.
2. 라이브러리의 변수는 `:root`가 아니라 그 칸을 감싼 상자에 적습니다. `packages/ui-vaadin/src/boundary.css`가 그렇게 합니다.
3. 변수와 클래스에 앞머리를 붙일 수 있는 라이브러리라면 붙입니다.
4. Shadow DOM을 쓰는 웹 컴포넌트는 덜 샙니다. 그래도 글꼴과 색, CSS 변수는 안으로 들어갑니다.

### 팝업

선택 목록이나 달력이 `document.body`에 붙는 라이브러리가 있습니다. 그러면 칸을 감싼 상자의 CSS를 잃고, `<dialog>`가 열려 있는 동안에는 초점을 받지 못합니다. 제자리에 띄우는 설정이 있으면 켭니다.

### React

라이브러리는 이 저장소의 React를 함께 써야 합니다. 라이브러리의 `peerDependencies`가 React 19를 받는지 먼저 봅니다. React가 두 벌 들어가면 훅을 쓰는 컴포넌트가 오류를 냅니다.

### 같은 이름의 웹 컴포넌트

한 페이지에는 같은 태그 이름을 한 번만 등록할 수 있습니다. 같은 라이브러리의 다른 버전 둘을 함께 들이지 않습니다.

### 밖으로 보내는 것

UI 라이브러리 가운데 사용 통계를 보내는 것이 있습니다. 들이기 전에 문서를 보고, 들인 뒤에는 [직접 확인합니다](./faq.md#그-말을-직접-확인할-수-있나요). Vaadin의 통계 코드는 이 저장소에서 빈 파일로 바꿔 두었습니다(`packages/ui-vaadin/src/statistics-alias.ts`).

### 라이선스

이 저장소는 MIT이지만 들이는 라이브러리는 아닐 수 있습니다. 특히 유료 컴포넌트가 섞인 라이브러리는 쓰려는 컴포넌트마다 확인합니다.

## 들인 뒤 확인하기

1. `pnpm typecheck`와 `pnpm test`
2. `pnpm api:dev`와 `pnpm core:dev`를 켜고 바꾼 칸이 있는 폼을 엽니다. 글자를 넣고, 저장하고, 다시 열어 값이 같은지 봅니다. **한글처럼 조합하는 글자**도 쳐 봅니다.
3. 키보드만으로 칸에 들어가고, 고르고, 나와 봅니다.
4. **바꾸지 않은 화면**을 봅니다. 홈과 키워드 화면의 버튼, 색, 글자 크기가 그대로여야 합니다.
5. 라이브러리를 쓴 화면을 **떠난 뒤에** 홈을 다시 봅니다. 한번 실린 전역 CSS는 새로 고칠 때까지 남습니다.

저장소의 코드를 고치는 일이라 다음 업데이트와 부딪힐 수 있습니다. Git 브랜치에서 하기를 권합니다.
