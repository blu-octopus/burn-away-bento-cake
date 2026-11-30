'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** Render children at the end of <body>, above every header and stacking context. */
export function Portal({ children }: { children: ReactNode }) {
  const [el, setEl] = useState<HTMLElement | null>(null)
  useEffect(() => {
    setEl(document.body)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden' // no scrolling the page behind a full-screen cake
    return () => {
      document.body.style.overflow = prev
    }
  }, [])
  return el ? createPortal(children, el) : null
}
