'use client'

import { useEffect, useState } from 'react'
import { Logo } from '@/components/ui/Logo'
import { SENT } from '@/content/copy'
import { forgetSentCake, getSentCakes, type SentCake } from '@/lib/sent'
import styles from '../privacy/privacy.module.css'

/** The sender's cakes (from this browser) and whether each has been burnt open. */
export default function SentList() {
  const [cakes, setCakes] = useState<SentCake[]>([])
  const [opened, setOpened] = useState<Record<string, string | null>>({})
  const [copied, setCopied] = useState<string | null>(null)

  useEffect(() => {
    const all = getSentCakes()
    setCakes(all)
    if (!all.length) return
    const check = () =>
      fetch(`/api/opened?ids=${all.map((c) => c.id).join(',')}`)
        .then((r) => (r.ok ? r.json() : {}))
        .then(setOpened)
        .catch(() => {})
    check()
    const t = setInterval(check, 30000)
    return () => clearInterval(t)
  }, [])

  const fmt = (iso: string) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

  return (
    <>
      <header className={`lace-bottom ${styles.header}`}>
        <a href="/" aria-label="operation: secret cake — home">
          <Logo size={20} mini />
        </a>
      </header>
      <main className={styles.page}>
        <article className={`card ${styles.doc}`}>
          <h1 className="display">{SENT.title}</h1>
          <p className={styles.meta}>{SENT.intro}</p>
          {cakes.length === 0 ? (
            <p>
              {SENT.empty}{' '}
              <a href="/bake">{SENT.bake}</a>
            </p>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 12 }}>
              {cakes.map((c) => {
                const at = opened[c.id]
                return (
                  <li key={c.id} className="card" style={{ padding: '14px 16px', display: 'grid', gap: 6, background: at ? 'var(--milk)' : 'var(--card)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'baseline' }}>
                      <strong>
                        {c.title || 'a secret cake'}
                        {c.to ? ` · for ${c.to}` : ''}
                      </strong>
                      <span style={{ fontWeight: 700, color: at ? 'var(--teal-dark)' : 'var(--ink-soft)' }} aria-live="polite">
                        {at ? `✓ ${SENT.opened} ${fmt(at)}` : SENT.waiting}
                      </span>
                    </div>
                    <span className={styles.meta} style={{ margin: 0 }}>
                      sent {fmt(c.sentAt)}
                    </span>
                    <div className="row">
                      <button
                        className="chip"
                        onClick={async () => {
                          await navigator.clipboard.writeText(c.link).catch(() => {})
                          setCopied(c.id)
                          setTimeout(() => setCopied(null), 1500)
                        }}
                      >
                        {copied === c.id ? SENT.copied : SENT.copy}
                      </button>
                      <button
                        className="chip"
                        onClick={() => {
                          forgetSentCake(c.id)
                          setCakes((x) => x.filter((y) => y.id !== c.id))
                        }}
                      >
                        {SENT.forget}
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </article>
      </main>
    </>
  )
}
