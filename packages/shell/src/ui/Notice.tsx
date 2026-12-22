import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '@madeleine/icons'
import { NOTICE_WORDS, noticeRuns, type Notice, type NoticeLang, type NoticeStep } from '../model/notice'
import { Link } from '../router'

// 안내 쪽 하나의 한 모양 (docs/plan/plan-notice-pages.md 6절): 아이콘 원 → 제목 → 까닭 → 명령 칸 → 고리 · 단추 줄 → (오류 글) → 자세히.
// 모양은 notice.css. 쪽이 서면 초점을 제목으로 옮긴다 — 화면 읽기가 무엇이 일어났는지 먼저 읽는다

// 명령 칸 하나: 위에 한 줄 설명 + 칸 안의 글 + 복사 단추. 글이 섞인 설명(코드 조각 …)을 쓰는 화면은 이것만 따로 쓴다
export function NoticeCommand({ text, label, lang = 'ko' }: { text: string; label: ReactNode; lang?: NoticeLang }) {
  const [copied, setCopied] = useState(false)
  const w = NOTICE_WORDS[lang]
  return (
    <div className="notice__command">
      <p className="notice__command-label">{label}</p>
      <div className="notice__command-row">
        <code>{text}</code>
        <button
          type="button"
          className="notice__copy"
          onClick={() => {
            void navigator.clipboard
              ?.writeText(text)
              .then(() => setCopied(true))
              .catch(() => undefined)
          }}
        >
          <Icon name={copied ? 'check' : 'copy'} />
          <span aria-live="polite">{copied ? w.copied : w.copy}</span>
        </button>
      </div>
    </div>
  )
}

function Action({ step, main }: { step: Exclude<NoticeStep, { kind: 'command' }>; main: boolean }) {
  const cls = main ? 'notice__action notice__action--main' : 'notice__action'
  if (step.kind === 'button')
    return (
      <button type="button" className={cls} onClick={step.press}>
        {step.label}
      </button>
    )
  if (step.newTab)
    return (
      <a className={cls} href={step.to} target="_blank" rel="noreferrer">
        {step.label}
      </a>
    )
  return step.whole ? (
    <a className={cls} href={step.to}>
      {step.label}
    </a>
  ) : (
    <Link className={cls} to={step.to}>
      {step.label}
    </Link>
  )
}

export function NoticeView({ notice }: { notice: Notice }) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => title.current?.focus({ preventScroll: true }), [notice.id, notice.lang])
  const id = `notice-${notice.id}`
  return (
    <section className={`notice notice--${notice.place}`} lang={notice.lang} aria-labelledby={id} data-notice={notice.id}>
      <div className="notice__box">
        <span className="notice__icon" aria-hidden="true">
          <Icon name={notice.icon} />
        </span>
        <h1 id={id} className="notice__title" tabIndex={-1} ref={title}>
          {notice.title}
        </h1>
        {notice.why && <p className="notice__why">{notice.why}</p>}
        {noticeRuns(notice.steps).map((run, r) =>
          run.kind === 'command' ? (
            <NoticeCommand key={r} text={run.step.text} label={run.step.label} lang={notice.lang} />
          ) : (
            <div key={r} className="notice__actions">
              {run.steps.map(({ step, main }, i) => (
                <Action key={i} step={step} main={main} />
              ))}
            </div>
          ),
        )}
        {notice.detail && (
          <details className="notice__detail" open={notice.detail.open}>
            <summary>{NOTICE_WORDS[notice.lang].detail}</summary>
            <pre>{notice.detail.text}</pre>
          </details>
        )}
        {notice.more && (
          <p className="notice__more">
            {notice.more.whole ? <a href={notice.more.to}>{notice.more.label}</a> : <Link to={notice.more.to}>{notice.more.label}</Link>}
          </p>
        )}
      </div>
    </section>
  )
}
