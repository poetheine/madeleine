import { useCallback } from 'react'
import { useNavigate } from 'react-router'
import { captureSeedNow } from '../lib'
import { personaMark, personaOf, usePersona, usePersonas } from './model'

// 페르소나를 바꾸는 이동에만 짧은 전환: 본문 · 옆 패널 · 활동 아이콘은 0.18초 겹쳐 페이드,
// 배지 · 상태바 페르소나 칸은 같은 자리에서 이어 바뀐다 (@madeleine/shell shell.css의 view-transition-name).
// 같은 페르소나 안의 이동은 지금처럼 바로. 움직임 줄이기 설정 · View Transitions가 없는 브라우저도 바로 바뀐다
//
// 주의: React Router는 이동을 React transition으로 미뤄 그린다 → flushSync로는 전환 콜백 안에서 새 화면이 그려지지 않아
// 앞 · 뒤 모습이 똑같이 찍힌다. 그래서 콜백이 Promise를 돌려주고,
// 새 페르소나의 껍데기(.shell[data-persona])가 실제로 그려질 때 끝낸다. 늦어도 600ms면 그냥 끝낸다 (전환이 화면을 막지 않게)
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// 전환 콜백이 도는 동안 브라우저는 화면 그리기를 멈춘다 → requestAnimationFrame이 오지 않는다 (처음엔 그걸로 기다리다 브라우저가 전환을 취소했다).
// 그래서 DOM 변화(MutationObserver)를 지켜보고, 늦어도 600ms면 끝낸다 (setTimeout)
// 전환이 도는 동안 누른 것은 링크에 닿지 않는다 (브라우저가 문서로 보낸다) → 까닭이 없어지면 바로 끝낸다 (이슈 #258)
function rendered(personaId: string, stopped: AbortSignal, timeoutMs = 600): Promise<void> {
  const done = () => stopped.aborted || !!document.querySelector(`.shell[data-persona="${CSS.escape(personaId)}"]`)
  return new Promise((resolve) => {
    if (done()) return resolve()
    const finish = () => {
      observer.disconnect()
      window.clearTimeout(timer)
      resolve()
    }
    const observer = new MutationObserver(() => done() && finish())
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-persona'] })
    const timer = window.setTimeout(finish, timeoutMs)
    stopped.addEventListener('abort', finish, { once: true })
  })
}

// 주소가 또 바뀌면 알린다: 뒤로 · 앞으로(popstate)와 새 칸(push). 자리를 바꿔 적는 것(replace — 넘겨주기 · 갈무리 보기의 주소창)은 같은 이동의 일부라 세지 않는다.
// push는 Navigation API가 있는 브라우저에서만 안다. 없으면 전처럼 껍데기나 600ms를 기다린다
type Entries = EventTarget & { addEventListener(type: 'currententrychange', heard: (e: Event & { navigationType?: string | null }) => void, opts: AddEventListenerOptions): void }
function onMoved(moved: () => void, signal: AbortSignal) {
  window.addEventListener('popstate', moved, { signal })
  const entries = (window as { navigation?: Entries }).navigation
  entries?.addEventListener('currententrychange', (e) => e.navigationType === 'push' && moved(), { signal })
}

type Transition = { ready: Promise<unknown>; finished: Promise<unknown>; skipTransition: () => void }
export type Transitions = { startViewTransition: (update: () => Promise<void>) => Transition }

// go = 이동 (주소가 바뀐 뒤에 끝나는 약속). 고치던 것을 묻느라 막히면 주소가 그대로다 → 기다리지 않는다
export function moveWithFade(doc: Transitions, go: () => void | Promise<void>, personaId: string) {
  const stop = new AbortController() // 전환을 그만둔다
  const over = new AbortController() // 다 끝났다 — 듣던 것을 뗀다
  const fade = doc.startViewTransition(async () => {
    const from = window.location.href
    await go()
    if (window.location.href === from) return stop.abort()
    onMoved(() => stop.abort(), over.signal) // 이 이동의 push가 지난 뒤부터 듣는다
    await rendered(personaId, stop.signal)
  })
  stop.signal.addEventListener('abort', () => fade.skipTransition(), { once: true })
  fade.ready.catch(() => undefined) // 그만두면 거절된다
  const end = () => over.abort()
  fade.finished.then(end, end)
}

// 페르소나 바꾸기. 앞머리가 다른 페르소나의 것이면 전환과 함께, 아니면 그냥 이동
export function usePersonaNavigate() {
  const navigate = useNavigate()
  const list = usePersonas()
  const current = usePersona()
  return useCallback(
    (to: string, state?: unknown) => {
      const target = personaOf(list, to) ?? current // Lens 없는 주소(/cns/memo …)는 페르소나를 바꾸지 않는다
      const doc = document as Document & Partial<Transitions>
      if (target.id === current.id || !doc.startViewTransition || reducedMotion()) return void navigate(to, { state })
      moveWithFade(doc as Transitions, () => navigate(to, { state }), personaMark(target.id, captureSeedNow() !== null))
    },
    [navigate, list, current],
  )
}
