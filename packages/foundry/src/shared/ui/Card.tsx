import type { ReactNode } from 'react'

type Props = { title: string; children: ReactNode; tone?: 'normal' | 'warn' }

export function Card({ title, children, tone = 'normal' }: Props) {
  return (
    <section className={`card card--${tone}`}>
      <h3 className="card__title">{title}</h3>
      <div className="card__body">{children}</div>
    </section>
  )
}
