'use client'

/** The sender's own list of cakes they've sent, kept only in their browser. */
export interface SentCake {
  id: string
  to: string
  title: string
  link: string
  sentAt: string
}

const KEY = 'secret-cake:sent'

export function getSentCakes(): SentCake[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as SentCake[]
  } catch {
    return []
  }
}

export function saveSentCake(c: SentCake) {
  try {
    const all = getSentCakes().filter((x) => x.id !== c.id)
    localStorage.setItem(KEY, JSON.stringify([c, ...all].slice(0, 100)))
  } catch {
    /* storage blocked: the cake still works, we just can't track it here */
  }
}

export function forgetSentCake(id: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify(getSentCakes().filter((x) => x.id !== id)))
  } catch {
    /* ignore */
  }
}
