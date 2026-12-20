import type { LanguageRegistration } from '@shikijs/core'
import type { ColorJob, ColorResult } from './code-color.worker'
import type { CodeLang } from './code-lang'
import type { CodeRuns } from './code-runs'

// 색 부탁하기: 화면 → 색 일꾼. 한 번에 하나씩, 차례대로.
// 문법은 언어마다 따로 늦게 받아 일꾼에 넘긴다 (화면 쪽에서 import — 일꾼 묶음을 더 쪼개지 않아도 되게).
// 실패 · 시간 넘김은 null (색 없이 그린다). 같은 글은 작게 기억한다 (이 탭의 메모리에만)

// 밖으로 내보내는 것은 시험(apps/core/test/code-color.test.ts)이 이 표를 그대로 재려는 것 — index.ts에는 싣지 않는다
export const GRAMMARS: Record<CodeLang, () => Promise<{ default: LanguageRegistration[] }>> = {
  typescript: () => import('@shikijs/langs/typescript'),
  tsx: () => import('@shikijs/langs/tsx'),
  javascript: () => import('@shikijs/langs/javascript'),
  jsx: () => import('@shikijs/langs/jsx'),
  json: () => import('@shikijs/langs/json'),
  jsonc: () => import('@shikijs/langs/jsonc'),
  shellscript: () => import('@shikijs/langs/shellscript'),
  python: () => import('@shikijs/langs/python'),
  css: () => import('@shikijs/langs/css'),
  html: () => import('@shikijs/langs/html'),
  sql: () => import('@shikijs/langs/sql'),
  yaml: () => import('@shikijs/langs/yaml'),
  toml: () => import('@shikijs/langs/toml'),
  markdown: () => import('@shikijs/langs/markdown'),
  diff: () => import('@shikijs/langs/diff'),
}

const CACHE_ITEMS = 200
const CACHE_CHARS = 400_000
const JOB_MS = 10_000 // 답이 없으면 일꾼을 내리고 새로 (정규식이 끝나지 않는 글)
const MAX_FAILS = 3 // 일꾼이 이만큼 멈추면 이 쪽에서는 더 하지 않는다

// ── 기억 (오래 안 쓴 것부터 버림) ──
const cache = new Map<string, CodeRuns | null>()
let cacheChars = 0
const keyOf = (lang: CodeLang, text: string) => `${lang}\n${text}`

// 없으면 undefined, 색을 못 입힌 글이면 null
export function cachedRuns(lang: CodeLang, text: string): CodeRuns | null | undefined {
  const key = keyOf(lang, text)
  const hit = cache.get(key)
  if (hit === undefined) return undefined
  cache.delete(key)
  cache.set(key, hit)
  return hit
}

function remember(key: string, runs: CodeRuns | null) {
  if (cache.has(key)) return
  cache.set(key, runs)
  cacheChars += key.length
  for (const old of cache.keys()) {
    if (cache.size <= CACHE_ITEMS && cacheChars <= CACHE_CHARS) break
    cache.delete(old)
    cacheChars -= old.length
  }
}

// ── 일꾼 ──
interface Job {
  lang: CodeLang
  text: string
  done: (runs: CodeRuns | null) => void
}

let worker: Worker | null = null
let sent = new Set<string>() // 이 일꾼이 받은 문법 이름
let fails = 0
let seq = 0
const queue: Job[] = []
let running = false

function drop() {
  worker?.terminate()
  worker = null
  sent = new Set()
  fails++
}

function spawn(): Worker {
  worker ??= new Worker(new URL('./code-color.worker.ts', import.meta.url), { type: 'module', name: 'code-color' })
  return worker
}

async function color(lang: CodeLang, text: string): Promise<CodeRuns | null> {
  const all = (await GRAMMARS[lang]()).default
  const w = spawn()
  const grammars = all.filter((g) => !sent.has(g.name))
  const id = ++seq
  const runs = await new Promise<CodeRuns | null>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('timeout')), JOB_MS)
    w.onmessage = (e: MessageEvent<ColorResult>) => {
      if (e.data.id !== id) return
      window.clearTimeout(timer)
      resolve(e.data.runs)
    }
    w.onerror = (e) => {
      e.preventDefault()
      window.clearTimeout(timer)
      reject(new Error('worker'))
    }
    w.postMessage({ id, text, lang, grammars } satisfies ColorJob)
  })
  for (const g of grammars) sent.add(g.name)
  return runs
}

async function pump() {
  if (running) return
  running = true
  for (let job = queue.shift(); job; job = queue.shift()) {
    let runs: CodeRuns | null | undefined = cachedRuns(job.lang, job.text)
    if (runs === undefined) {
      runs = null
      if (fails < MAX_FAILS) {
        try {
          runs = await color(job.lang, job.text)
        } catch {
          drop()
        }
      }
      remember(keyOf(job.lang, job.text), runs)
    }
    job.done(runs)
  }
  running = false
}

// 색을 부탁한다. 돌려주는 것을 부르면 그만둔다 (아직 차례가 오지 않았으면 줄에서 빠진다)
export function requestRuns(lang: CodeLang, text: string, done: (runs: CodeRuns | null) => void): () => void {
  let live = true
  const job: Job = { lang, text, done: (runs) => live && done(runs) }
  queue.push(job)
  void pump()
  return () => {
    live = false
    const i = queue.indexOf(job)
    if (i >= 0) queue.splice(i, 1)
  }
}

// ── 화면 가까이 왔나 (블록 모두가 지켜보는 이 하나를 같이 쓴다) ──
const watchers = new Map<Element, (near: boolean) => void>()
let io: IntersectionObserver | null = null

export function watchNear(el: Element, onChange: (near: boolean) => void): () => void {
  io ??= new IntersectionObserver((entries) => entries.forEach((e) => watchers.get(e.target)?.(e.isIntersecting)), { rootMargin: '400px 0px' })
  watchers.set(el, onChange)
  io.observe(el)
  return () => {
    watchers.delete(el)
    io?.unobserve(el)
  }
}
