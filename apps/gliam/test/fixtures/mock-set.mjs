// 인물 세트 시험용 가짜 세트 볼트 (이슈 #85 걸음 1, docs/plan/plan-character-set.md). 글은 모두 지어낸 것이다 — 지어낸 섬 "모래톱섬"의 인물 · 장소 · 장면 · 자료 · 사실. 실제 작품 · 실명 · 실제 원고가 아니다.
// 시험이 바로 부르고, 손으로 만드는 명령(scripts/mock-set.mjs)도 이것을 부른다. 표시 파일의 글(GENERATOR)은 예전에 만든 폴더를 알아보는 값이라 그대로 둔다.
//
// 볼트 모양: 세트.md · 자료/ · 인물/ · 장소/ · 장면/ · 사실/ (노트 하나 = 카드 하나) · .obsidian/app.json (Obsidian에서 볼트로 열리게).
// 칸은 모두 YAML 앞머리의 글 한 줄 · 글 목록 (Obsidian 속성 창에서 고칠 수 있는 꼴). 규칙은 apps/gliam/api/sets/read.ts 머리 주석.
// 사실 줄은 "사실 하나 = 노트 하나" (사실/<이름>.md) — 장면 · 인물 노트 안 목록과 견줘 고른 꼴 (걸음 1, 정한 것 5)
// 가리킴 칸(인물 *_src · 장소 look_src · sound_src · 장면 place · present · 사실 src · about · knowers, 세트 era_src)은 모두 [[노트 이름]] 꼴 —
//   Obsidian 그래프에도 선이 생기게 (기획안 11-5 길 3). 아는 사람은 "[[한서하]]@3". 목록은 Obsidian 속성 창이 쓰는 블록 꼴.
//   본문에는 앞머리 칸의 사본(예전의 "무대 위: …" 줄)을 쓰지 않는다 — 속성과 어긋나지 않게.
//   buildMockSet({ refs: 'id' })는 예전(id 꼴 · 사본 줄) 그대로를 만든다 — 시험이 옛 볼트 · id 꼴 지키기를 볼 때만 쓴다

import { lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { userDir } from '../../../../packages/db/src/user-dir.ts'

export const MARKER = '.mock-set.json'
export const GENERATOR = 'gliam scripts/mock-set.mjs'
export const DEFAULT_OUT = join(userDir(), 'mock-set')

// ── 지어낸 자료 (시안 apps/dev/plan/character-set/mock.ts와 같은 섬) ──
const SET = {
  title: '모래톱섬 (목업 세트)',
  era: '지어낸 섬 모래톱섬. 연락선이 이틀에 한 번 닿고, 전기는 등대와 창고에만 들어온다',
  era_src: ['src-field', 'src-book'],
}

const SOURCES = [
  { file: '섬마을 생활사', id: 'src-book', kind: 'book', title: '목업 책 · 섬마을 생활사', where: '112 ~ 118쪽' },
  { file: '등대 숙소 사진', id: 'src-photo', kind: 'photo', title: '목업 사진 · 등대 숙소 세 장', where: '답사 둘째 날' },
  { file: '포구 물때표', id: 'src-field', kind: 'field', title: '목업 답사 메모 · 포구 물때표', where: '수첩 4쪽' },
  { file: '섬 노인 이야기', id: 'src-oral', kind: 'oral', title: '목업 구술 · 섬 노인 이야기 요약', where: '녹음 12분' },
  { file: '지어냄', id: 'src-made', kind: 'invented', title: '작가가 지어냄' },
]

// 바뀌는 칸: [장면, 값, 출처들]. 관계: { 인물: [[장면, 값, 출처들], …] }
const CHARACTERS = [
  {
    id: 'seoha', name: '한서하', aliases: ['등대집 딸'], role: '등대지기의 딸, 열아홉',
    age: ['열아홉', ['src-made']],
    look: [[1, '바닷바람에 튼 손, 아버지 작업복을 줄여 입음', ['src-photo']], [4, '손에 등대 기름 냄새가 밴 채로 다님', ['src-oral']]],
    voice: ['짧게 끊는다. 시간을 물때로 센다', ['src-oral']],
    mes_example: [['물 들기 전에 와요.', '창고 아저씨한테 또 적어 달래요?'], ['src-oral', 'src-made']],
    habit: ['말하기 전에 수평선을 한 번 본다', ['src-made']],
    goal: [[1, '다음 연락선을 타고 뭍으로 나간다', ['src-made']], [4, '섬에 남아 등대를 잇는다', ['src-made']]],
    fear: [[1, '아버지 혼자 등대를 지키게 되는 것', ['src-made']]],
    rel: {
      jinmok: [[1, '외상 장부 주인, 어릴 때부터 아는 아저씨', ['src-made']], [3, '아버지 빚을 쥔 사람', ['src-made']]],
      haram: [[1, '구경 온 뭍 사람', ['src-made']], [4, '섬을 메우러 온 사람', ['src-made']]],
      mun: [[1, '물때를 가르쳐 준 할매', ['src-oral']]],
    },
  },
  {
    id: 'jinmok', name: '오진목', aliases: ['창고 아저씨'], role: '소금 창고 주인, 쉰 넘음',
    age: ['쉰셋', ['src-made']],
    look: [[1, '굵은 손가락에 늘 몽당연필', ['src-book']]],
    voice: ['숫자로 말한다. 존댓말과 반말을 섞는다', ['src-book']],
    mes_example: [['적어 두지. 갚는 건 물 빠지고.'], ['src-made']],
    habit: ['장부를 덮을 때 두 번 두드린다', ['src-made']],
    goal: [[1, '섬 사람 모두가 창고에 기대게 한다', ['src-made']], [3, '측량 기사보다 먼저 땅 문서를 쥔다', ['src-made']]],
    fear: [[1, '연락선 값이 내려 뭍 물건이 직접 들어오는 것', ['src-book']]],
    rel: {
      seoha: [[1, '빚진 집 딸', ['src-made']]],
      haram: [[1, '돈이 될 손님', ['src-made']], [3, '앞질러야 할 상대', ['src-made']]],
    },
  },
  {
    id: 'haram', name: '류하람', aliases: ['뭍 사람', '깃발 기사'], role: '뭍에서 온 측량 기사, 서른 남짓',
    age: ['서른하나', ['src-made']],
    look: [[1, '섬에 맞지 않는 하얀 운동화', ['src-made']]],
    voice: ['표준어, 끝을 올린다. 섬 말을 따라 하다 틀린다', ['src-made']],
    mes_example: [['여기가 만조 때 잠기는 데예요? 아, 잠겨요?'], ['src-made']],
    habit: ['걸음 수를 센다', ['src-made']],
    goal: [[1, '섬 남쪽을 매립 후보지로 재고 돌아간다', ['src-made']]],
    fear: [[2, '섬 사람들이 일을 알아채는 것', ['src-made']]],
    rel: {
      mun: [[2, '깃발을 본 사람 — 조심', ['src-made']]],
      seoha: [[1, '길을 물어본 사람', ['src-made']]],
    },
  },
  {
    id: 'mun', name: '문 노인', aliases: ['갯바위 할매'], role: '섬에서 가장 오래 산 사람',
    age: ['일흔여덟', ['src-oral']],
    look: [[1, '허리를 펴지 않고 갯바위를 탄다', ['src-oral']]],
    voice: ['옛날 섬 말. 물음에 물음으로 답한다', ['src-oral']],
    mes_example: [['우물 자리를 와 묻노?'], ['src-oral']],
    habit: ['바람 방향을 손바닥으로 잰다', ['src-oral']],
    goal: [[1, '옛 우물 자리를 지킨다', ['src-oral']]],
    fear: [[1, '자기가 죽으면 우물 자리를 아는 사람이 없어지는 것', ['src-oral']]],
    rel: {
      haram: [[1, '낯선 사람', ['src-made']], [2, '우물을 묻으러 온 사람', ['src-made']]],
      seoha: [[1, '손녀 같은 아이', ['src-oral']]],
    },
  },
]

const PLACES = [
  { id: 'market', name: '포구 장터', look: ['연락선 닿는 날만 서는 좌판 여섯', ['src-field']], sound: ['뱃고동 두 번, 갈매기, 생선 비린내', ['src-field']] },
  { id: 'rocks', name: '갯바위 길', look: ['썰물 때만 드러나는 바위 길, 남쪽 끝에 옛 우물 터', ['src-oral']], sound: ['물 빠지는 소리', ['src-oral']] },
  { id: 'storehouse', name: '소금 창고', look: ['양철 지붕, 안쪽 책상에 외상 장부', ['src-book']], sound: ['지붕에 소금 바람이 긁히는 소리', ['src-made']] },
  { id: 'lighthouse', name: '등대 언덕', look: ['흰 등대와 숙소 한 칸, 기름 통 셋', ['src-photo']], sound: ['발전기 소리', ['src-photo']] },
]

const SCENES = [
  { id: 's1', order: 1, title: '연락선이 닿는 날', when: '첫날 낮, 만조', place: 'market', present: ['seoha', 'jinmok', 'haram'] },
  { id: 's2', order: 2, title: '측량 깃발', when: '둘째 날 새벽, 썰물', place: 'rocks', present: ['haram', 'mun'] },
  { id: 's3', order: 3, title: '창고의 장부', when: '둘째 날 저녁', place: 'storehouse', present: ['jinmok', 'seoha'] },
  { id: 's4', order: 4, title: '등대가 꺼진 밤', when: '둘째 날 밤', place: 'lighthouse', present: ['seoha', 'haram', 'mun'] },
  { id: 's5', order: 5, title: '다음 연락선', when: '셋째 날 낮', place: 'market', present: ['seoha', 'jinmok', 'haram', 'mun'] },
]

// knowers 없음 = 모두 아는 사실 (since 장면부터)
const FACTS = [
  { file: '연락선 물때', id: 'f-ferry', since: 1, text: '연락선은 이틀에 한 번, 물때가 맞을 때만 닿는다', src: ['src-field'] },
  { file: '창고 외상', id: 'f-credit', since: 1, text: '섬 사람들은 소금 창고에서 외상으로 산다', src: ['src-book'], about: ['storehouse'] },
  { file: '등대 켜는 사람', id: 'f-light', since: 1, text: '등대는 해 질 녘 서하 아버지가 켠다', src: ['src-photo'], about: ['lighthouse', 'seoha'] },
  { file: '꺼진 등대', id: 'f-dark', since: 4, text: '그날 밤 등대가 꺼졌다', src: ['src-made'], about: ['lighthouse'] },
  { file: '매립 측량', id: 'f-survey', text: '하람은 섬 남쪽을 매립지로 재러 왔다', src: ['src-made'], about: ['haram'], knowers: ['haram@1', 'mun@2', 'seoha@4'] },
  { file: '옛 우물', id: 'f-well', text: '갯바위 길 아래에 옛 우물이 있다', src: ['src-oral'], about: ['rocks'], knowers: ['mun@1', 'haram@2'] },
  { file: '우물 자리 깃발', id: 'f-flag', text: '측량 깃발이 우물 자리에 꽂혔다', src: ['src-made'], about: ['rocks'], knowers: ['haram@2', 'mun@2'] },
  { file: '장부의 빚', id: 'f-debt', text: '장부에 서하 아버지의 빚이 석 달 치 쌓였다', src: ['src-book', 'src-made'], about: ['seoha', 'storehouse'], knowers: ['jinmok@1', 'seoha@3'] },
  { file: '끊긴 기름', id: 'f-oil', text: '진목이 등대 기름을 더 대 주지 않기로 했다', src: ['src-made'], about: ['jinmok', 'lighthouse'], knowers: ['jinmok@3'] },
  { file: '모으는 표 값', id: 'f-leave', text: '서하는 연락선 표 값을 몰래 모으고 있다', src: ['src-made'], about: ['seoha'], knowers: ['seoha@1', 'mun@3'] },
]

// ── YAML 쓰기 (읽는 쪽 read.ts가 받는 꼴만) ──
const RESERVED = /^(true|false|yes|no|on|off|null|~|-?\d+(\.\d+)?)$/i
export function yamlScalar(s, inList = false) {
  const v = String(s)
  const plain =
    v !== '' &&
    v === v.trim() &&
    !/^[-?:,[\]{}#&*!|>'"%@`]/.test(v) &&
    !/: |\s#/.test(v) &&
    !v.endsWith(':') &&
    !RESERVED.test(v) &&
    !(inList && /[,[\]{}]/.test(v))
  return plain ? v : JSON.stringify(v)
}
const inline = (xs) => `[${xs.map((x) => yamlScalar(x, true)).join(', ')}]`
const block = (xs) => xs.map((x) => `\n  - ${yamlScalar(x)}`).join('')

function note(fields, body) {
  const lines = ['---']
  for (const [key, value] of fields) {
    if (value === undefined) continue
    if (typeof value === 'number') lines.push(`${key}: ${value}`)
    // 빈칸 든 글(이름 · 예문) · [[노트]] 가리킴은 Obsidian이 쓰는 꼴(줄마다 - )로, 그 밖의 짧은 목록(옛 id 꼴)은 한 줄 [ … ]로
    else if (Array.isArray(value)) lines.push(`${key}:${value.some((x) => /\s|\[/.test(x)) ? block(value) : ` ${inline(value)}`}`)
    else lines.push(`${key}: ${yamlScalar(value)}`)
  }
  lines.push('---', '')
  return `${lines.join('\n')}${body ? `${body}\n` : ''}`
}

// 바뀌는 칸 → <칸> / <칸>@<장면> 과 그 _src
const changingFields = (field, values) =>
  values.flatMap(([since, value, src]) => {
    const key = since === 1 ? field : `${field}@${since}`
    return [[key, value], [`${key}_src`, src]]
  })

const nameOf = (id) => CHARACTERS.find((c) => c.id === id)?.name ?? id

// id → 가리킴 글. links: [[노트 파일 이름]] (자료 = 파일 이름, 인물 · 장소 = 이름 = 파일 이름), 아니면 id 그대로
function refWriter(links) {
  const names = new Map([...SOURCES.map((s) => [s.id, s.file]), ...CHARACTERS.map((c) => [c.id, c.name]), ...PLACES.map((p) => [p.id, p.name])])
  const one = (id) => {
    if (!links) return id
    const name = names.get(id)
    if (!name) throw new Error(`mock-set: 모르는 id ${id}`)
    return `[[${name}]]`
  }
  // knowers: <id>@<장면> → "[[이름]]@<장면>"
  const knower = (k) => {
    const m = /^(.*)@(\d+)$/.exec(k)
    return m ? `${one(m[1])}@${m[2]}` : one(k)
  }
  return { one, many: (ids) => ids?.map(one), knowers: (ks) => ks?.map(knower) }
}

// refs: 'link'(기본, [[노트]] 꼴 · 본문에 사본 없음) · 'id'(예전 꼴 그대로 — 시험용)
// books: 세트 노트의 books 칸 (없으면 칸도 없다)
export function buildMockSet({ refs = 'link', books } = {}) {
  const links = refs !== 'id'
  const r = refWriter(links)
  // 바뀌는 칸의 출처도 가리킴 꼴로
  const changing = (field, values) => changingFields(field, values.map(([since, value, src]) => [since, value, r.many(src)]))
  const files = new Map()
  files.set('.obsidian/app.json', '{}\n')
  files.set(
    '세트.md',
    note([['type', 'set'], ['title', SET.title], ['books', books], ['era', SET.era], ['era_src', r.many(SET.era_src)]],
      '# 모래톱섬 (목업 세트)\n\n지어낸 섬의 시험용 세트. 노트 하나 = 카드 하나 (자료 · 인물 · 장소 · 장면 · 사실).\n\n' +
      (links
        ? '- 칸마다 출처: `<칸>_src: ["[[섬마을 생활사]]"]`\n- 장면부터 바뀌는 값: `<칸>@<장면>: 값`\n- 관계: `rel.<인물 id>: 값`\n- 사실을 아는 사람: `knowers: ["[[한서하]]@3"]` (없으면 모두 아는 사실, `since: <장면>`)'
        : '- 칸마다 출처: `<칸>_src: [src-book]`\n- 장면부터 바뀌는 값: `<칸>@<장면>: 값`\n- 관계: `rel.<인물>: 값`\n- 사실을 아는 사람: `knowers: [seoha@3]` (없으면 모두 아는 사실, `since: <장면>`)')),
  )
  for (const s of SOURCES) files.set(`자료/${s.file}.md`, note([['type', 'source'], ['id', s.id], ['kind', s.kind], ['title', s.title], ['where', s.where]], ''))
  for (const c of CHARACTERS) {
    const rel = Object.entries(c.rel).flatMap(([to, values]) => changing(`rel.${to}`, values))
    files.set(
      `인물/${c.name}.md`,
      note(
        [
          ['type', 'character'], ['id', c.id], ['name', c.name], ['aliases', c.aliases], ['role', c.role],
          ['age', c.age[0]], ['age_src', r.many(c.age[1])],
          ...changing('look', c.look),
          ['voice', c.voice[0]], ['voice_src', r.many(c.voice[1])],
          ['mes_example', c.mes_example[0]], ['mes_example_src', r.many(c.mes_example[1])],
          ['habit', c.habit[0]], ['habit_src', r.many(c.habit[1])],
          ...changing('goal', c.goal),
          ...changing('fear', c.fear),
          ...rel,
        ],
        `# ${c.name}\n\n목업 인물 — 지어낸 섬의 지어낸 사람.`,
      ),
    )
  }
  for (const p of PLACES)
    files.set(
      `장소/${p.name}.md`,
      note([['type', 'place'], ['id', p.id], ['name', p.name], ['look', p.look[0]], ['look_src', r.many(p.look[1])], ['sound', p.sound[0]], ['sound_src', r.many(p.sound[1])]], `# ${p.name}`),
    )
  for (const s of SCENES)
    files.set(
      `장면/${s.order} ${s.title}.md`,
      note(
        [['type', 'scene'], ['id', s.id], ['order', s.order], ['title', s.title], ['when', s.when], ['place', r.one(s.place)], ['present', r.many(s.present)]],
        // 본문에 앞머리 사본(무대 위 줄)을 두지 않는다 — 예전 꼴(refs: 'id')만 그대로
        links ? `# ${s.order}. ${s.title}` : `# ${s.order}. ${s.title}\n\n무대 위: ${s.present.map(nameOf).join(' · ')}`,
      ),
    )
  for (const f of FACTS)
    files.set(
      `사실/${f.file}.md`,
      note([['type', 'fact'], ['id', f.id], ...(f.knowers ? [['knowers', r.knowers(f.knowers)]] : [['since', f.since]]), ['src', r.many(f.src)], ['about', r.many(f.about)]], f.text),
    )
  files.set(MARKER, `${JSON.stringify({ generator: GENERATOR }, null, 2)}\n`)
  return files
}

// ── 쓰기 (mock-vault.mjs와 같은 규칙) ──
export class RefuseError extends Error {}
export function isMockSet(dir) {
  const p = join(dir, MARKER)
  const st = lstatSync(p, { throwIfNoEntry: false })
  if (!st?.isFile()) return false
  try {
    return JSON.parse(readFileSync(p, 'utf8')).generator === GENERATOR
  } catch {
    return false
  }
}
export function writeSet(dir, files, { clean = false } = {}) {
  const st = lstatSync(dir, { throwIfNoEntry: false })
  if (st?.isSymbolicLink()) throw new RefuseError(`심볼릭 링크라 쓰지 않는다: ${dir}`)
  if (st && !st.isDirectory()) throw new RefuseError(`폴더가 아니라 쓰지 않는다: ${dir}`)
  const empty = !st || readdirSync(dir).length === 0
  const ours = !!st && isMockSet(dir)
  if (!empty && !ours) throw new RefuseError(`이 스크립트가 만든 세트가 아니라(표시 파일 ${MARKER} 없음) 쓰지 않는다: ${dir}`)
  if (clean && ours) for (const name of readdirSync(dir)) rmSync(join(dir, name), { recursive: true, force: true }) // 링크는 따라가지 않고 링크만 지운다
  mkdirSync(dir, { recursive: true })
  // 표시 파일을 먼저 — 중간에 멈춰도 다음 번에 우리 폴더로 알아본다
  const order = [MARKER, ...[...files.keys()].filter((k) => k !== MARKER)]
  for (const rel of order) {
    const to = join(dir, rel)
    mkdirSync(dirname(to), { recursive: true })
    writeFileSync(to, files.get(rel))
  }
}

export function parseArgs(argv) {
  const opts = { out: DEFAULT_OUT, clean: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--out') {
      const v = argv[++i]
      if (v === undefined || v.startsWith('--')) throw new RefuseError(`${a} 뒤에 값이 없다`)
      opts.out = resolve(v.replace(/^~(?=$|\/)/, homedir()))
    } else if (a === '--books') {
      const v = argv[++i]
      if (v === undefined || v.startsWith('--')) throw new RefuseError(`${a} 뒤에 값이 없다`)
      opts.books = v.split(',').map((x) => x.trim()).filter(Boolean)
    } else if (a === '--clean') opts.clean = true
    else if (a === '--help' || a === '-h') opts.help = true
    else throw new RefuseError(`모르는 인자: ${a}`)
  }
  return opts
}
