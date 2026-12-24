import { PUBLIC } from '@madeleine/db/user-folder'
import { PLACE_LABELS, type BookList } from '../../../entities/book'
import './book-files.css'

const FROM = { env: '환경 변수 MADELEINE_WRITING_ROOT에서', config: '설정 파일에서', beside: '저장소 옆의 폴더로' } as const

// 내 원고 폴더를 쓰는 법. 공개판은 설정 파일, 이 저장소는 환경 변수
export function GivenHow({ settings }: { settings?: string }) {
  return settings ? (
    <>
      내 원고 폴더가 따로 있으면 <code>{settings}</code>에 <code>{'{ "writing": "/내/원고 폴더" }'}</code>를 적고 다시 켠다. 환경 변수 <code>MADELEINE_WRITING_ROOT</code>를 주면 그것이 이긴다. 그 폴더에는 새 파일을 만들지 않고, 만든 책은 {PLACE_LABELS.shelf}에 생긴다
    </>
  ) : (
    <>
      원고 폴더는 환경 변수 <code>MADELEINE_WRITING_ROOT</code>로 바꾼다. 주지 않으면 저장소 옆의 폴더를 본다. 이 저장소는 설정 파일을 읽지 않는다
    </>
  )
}

// 버튼이 만드는 파일을 손으로도 고치는 법과, 두 자리. 파일로 하는 사람과 버튼으로 하는 사람이 같은 것을 본다
export function FileGuide({ list }: { list: BookList }) {
  const at = (name: 'shelf' | 'given') => list.places?.find((p) => p.name === name)?.root
  const [shelf, given] = [at('shelf'), at('given')]
  return (
    <details className="book-files">
      <summary>파일로 고치는 법</summary>
      <ul>
        <li>
          {PUBLIC ? '앱이 만든 책이 놓이는 자리는' : 'Spring(샘)은'} <code>{shelf}</code>이다. 단추로 만든 책은 늘 여기에 생긴다
        </li>
        {given && (
          <li>
            내 원고 폴더는 <code>{given}</code>이다 ({list.from && FROM[list.from]} 정했다). 앱은 여기에 책이나 파일을 만들지 않는다. “고친 것을 파일에 적기”를 확인했을 때만 그 책의 글 목록 파일 하나를 바꾼다
          </li>
        )}
        <li>
          <GivenHow settings={list.settings} />
        </li>
        <li>
          책 목록은 그 안의 <code>books/books.json</code>이다. 한 줄이 책 한 권이고, <code>manifest</code> 칸이 그 책의 글 목록 파일이다
        </li>
        <li>글을 더하려면 글 목록 파일의 있는 줄을 베껴 key와 제목을 바꾼다. 저장한 뒤 “파일에서 다시 들이기”를 누르면 보인다</li>
        <li>화면에서 고친 메모 · 점검은 DB에 저장된다. 책 화면의 “고친 것을 파일에 적기”를 누르면 무엇이 바뀌는지 먼저 보이고, 확인하면 적는다. 적기 직전의 파일은 자료 폴더의 <code>writing-backups</code>에 책마다 10개까지 남는다</li>
        <li>단추로 책이나 세트를 만든 뒤에는, 편집기에 열어 둔 목록 파일을 닫았다가 다시 연다. 옛 목록을 저장하면 새 줄이 사라진다</li>
        <li>
          책을 치우려면 <code>{shelf}/books/books.json</code>에서 그 줄을 빼고 폴더를 지운다. 세트는 자료 폴더의 <code>sets.json</code>에서 줄을 빼고 <code>sets</code> 안의 폴더를 지운다. DB에는 보이지 않는 사본이 남고, 줄을 되돌리면 다시 이어진다
        </li>
        <li>만드는 도중에 꺼지면 쓰다 만 폴더가 남을 수 있다. 앱은 지우지 않는다. 다시 누르면 된다</li>
        <li>{PUBLIC ? '앱이 만든 책' : 'Spring'}과 세트의 파일은 git과 DB 백업에 들어가지 않는다. 자료 폴더를 따로 베껴 둔다</li>
        {!PUBLIC && <li>쓰는 사이트에서 누르면 진짜 자료 폴더와 DB에 생긴다. 예시 책도 그렇다</li>}
        {PUBLIC && <li>원고 폴더를 이 앱의 폴더 안에 두면, 새 판으로 바꿀 때 함께 사라질 수 있다</li>}
        <li>이름이 점으로 시작하는 폴더는 맥의 Finder에서 ⌘⇧.을 누르면 보인다</li>
      </ul>
    </details>
  )
}
