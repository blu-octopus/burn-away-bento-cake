'use client'

import { Analytics } from '@vercel/analytics/next'

/**
 * Vercel Web Analytics: cookieless page views only. A cake lives in its link
 * (`?d=` design, `#` secret), so every URL is cut back to its path before it's
 * sent — analytics sees "/c", never the cake.
 */
export function SiteAnalytics() {
  return (
    <Analytics
      beforeSend={(event) => {
        const u = new URL(event.url)
        return { ...event, url: `${u.origin}${u.pathname}` }
      }}
    />
  )
}
