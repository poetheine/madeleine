// 로그인 비밀번호의 해시와 파일 (docs/security/security-login.md 3절 1 · 2 · 5, LG1 · LG2 · LG10). 비밀번호와 본문은 어떤 오류 · 기록에도 싣지 않는다 (LG15).
// 파일 <사이트>-login.json = { v, epoch, salt, hash, made }. scrypt의 값은 파일이 아니라 여기에 두고 v로 고른다 — 파일을 고쳐 값을 낮추지 못하게
import { randomBytes, scrypt } from 'node:crypto'
import { PRODUCT_NAME } from '../../../../schemas/product.ts'
import { KEY_SHAPE, loginFile, readSmall, sameHash, writeAtomic, type SiteId } from './key-store.ts'

const COST = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 } // OWASP가 같은 세기로 꼽는 값의 하나. maxmem의 기본값(32MiB)으로는 모자란다
const SALT = /^[A-Za-z0-9_-]{22}$/

export const PASSWORD_MIN = 10
export const PASSWORD_MAX = 128
export type Password = { v: 1; epoch: string; salt: string; hash: string; made: number }

// 한글은 입력기에 따라 풀어 쓴 꼴로 온다 → 정할 때와 볼 때 모두 모은 꼴로 맞춘다
const composed = (text: string) => text.normalize('NFC')
const digest = (text: string, salt: string) =>
  new Promise<string>((done, fail) => scrypt(composed(text), Buffer.from(salt, 'base64url'), 32, COST, (e, out) => (e ? fail(e) : done(out.toString('base64url')))))

export async function hashPassword(text: string): Promise<Pick<Password, 'salt' | 'hash'>> {
  const salt = randomBytes(16).toString('base64url')
  return { salt, hash: await digest(text, salt) }
}
export const matches = async (text: string, kept: Pick<Password, 'salt' | 'hash'>) => sameHash(await digest(text, kept.salt), kept.hash)

// ── 정해도 되나 (LG2) ── 전체가 같을 때만 막는다. 바깥에 묻지 않는다. 열 자가 안 되는 흔한 것은 길이가 먼저 막는다
const COMMON = new Set(
  `password12 password123 password1234 password12345 password01 password2024 password2025 password2026 passwordpassword mypassword mypassword1 mypassword123 newpassword newpassword1
passw0rd12 passw0rd123 p@ssw0rd12 p@ssw0rd123 p@ssword12 p@ssword123 p@ssw0rd1234 pa55word123 pass123456 pass1234567 pass12345678 passpasspass
1q2w3e4r5t 1q2w3e4r5t6y 1q2w3e4r5t6y7u 1q2w3e4r5t6y7u8i q1w2e3r4t5 q1w2e3r4t5y6 1qaz2wsx3edc 1qaz2wsx3edc4rfv 1qazxsw23edc zaq12wsxcde3 qazwsxedcrfv qazwsxedc123 1q2w3e4r1q2w3e4r 1qaz2wsx1qaz2wsx
qwerty1234 qwerty12345 qwerty123456 qwer1234qwer qwer123456 qwertyqwerty qwerqwerqwer asdf123456 asdfasdfasdf asdfghjkl1 zxcvbnm123 abc1234567 abcd123456 abcd12345678 abcabcabcabc abcdabcdabcd abc123abc123 a123456789 a1234567890 aa12345678 aa123456789 1234567891 12345678910 1234567899 1122334455 112233445566 123123123123 1234123412 123412341234 1212121212 121212121212 0101010101 1010101010 1111122222 1111111112 123321123321 9876543211 0123456789a
iloveyou12 iloveyou123 iloveyou1234 iloveyouiloveyou letmein123 letmein1234 letmeinletmein welcome123 welcome1234 welcome2026 welcomewelcome admin12345 admin123456 administrator administrator1 adminadmin adminadminadmin root123456 test123456 testtesttest testtest1234 changeme123 changemechangeme default123 guest12345 login12345 loginlogin secret1234 secretsecret master1234 mastermaster superman123 batman12345 football123 baseball123 basketball princess123 sunshine123 monkey12345 dragon12345 starwars123 computer123 internet123 michael123 jennifer123 charlie123 trustno1trustno1 whatever123 samsung123 google12345 minecraft123
dkssudgktpdy dkssudgktpdy1 tkfkdgody123 tkfkdgo1234 qlalfqjsgh qlalfqjsgh1 qlalfqjsgh123 비밀번호비밀번호 비밀번호1234567 안녕하세요안녕하세요 사랑해요사랑해요사랑해요`
    .split(/\s+/)
    .map(composed),
)
const ROWS = ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'qwertyuiopasdfghjklzxcvbnm', 'abcdefghijklmnopqrstuvwxyz', '가나다라마바사아자차카타파하']
const RUNS = ROWS.flatMap((row) => [row, [...row].reverse().join('')]).map((row) => row.repeat(Math.ceil(PASSWORD_MAX / row.length) + 1))
const NAME = new RegExp(`^(?:${PRODUCT_NAME.toLowerCase()})+[\\d!]{0,8}$`)

// 막는 까닭 한 줄, 정해도 되면 null
export function passwordDeny(text: unknown): string | null {
  if (typeof text !== 'string') return '비밀번호가 없습니다'
  const pw = composed(text)
  const n = [...pw].length
  if (n < PASSWORD_MIN) return `비밀번호는 ${PASSWORD_MIN}자 이상입니다. 지금 ${n}자입니다`
  if (n > PASSWORD_MAX) return `비밀번호는 ${PASSWORD_MAX}자까지입니다`
  const low = pw.toLowerCase()
  if (COMMON.has(low) || NAME.test(low) || new Set(low).size === 1 || RUNS.some((run) => run.includes(low))) return '너무 흔한 비밀번호입니다. 다른 것으로 정합니다'
  return null
}

// ── 파일 ── 없거나 깨졌거나 표지가 책과 다르면 비밀번호가 없는 것이다 (옛 판에서 무른 뒤 옛 비밀번호가 되살아나지 않게). 고리면 던진다
export function readPassword(dir: string, site: SiteId, epoch: string): Password | null {
  const text = readSmall(loginFile(dir, site))
  if (text === null) return null
  try {
    const v = JSON.parse(text) as Partial<Password> | null
    if (v?.v !== 1 || typeof v.salt !== 'string' || !SALT.test(v.salt) || typeof v.hash !== 'string' || !KEY_SHAPE.test(v.hash) || typeof v.made !== 'number' || v.epoch !== epoch) return null
    return { v: 1, epoch, salt: v.salt, hash: v.hash, made: v.made }
  } catch {
    return null
  }
}
export const writePassword = (dir: string, site: SiteId, kept: Password) => writeAtomic(loginFile(dir, site), `${JSON.stringify(kept)}\n`)
