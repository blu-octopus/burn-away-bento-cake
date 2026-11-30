import { head, put } from '@vercel/blob'
import { NextResponse } from 'next/server'
import { TRACK_ID_RE } from '@/lib/link'

/**
 * The "they opened it!" signal, with no database and nothing personal:
 *  POST { id }      — the receiver's browser, once, after the cake is burnt open.
 *                     Writes an empty marker `opened/<id>.json` (first open wins).
 *  GET  ?ids=a,b,c  — the sender's "my cakes" page asks which ids have a marker,
 *                     and when it was written.
 * Markers expire with the photos, after 180 days.
 */
const marker = (id: string) => `opened/${id}.json`

export async function POST(request: Request) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return NextResponse.json({ ok: false }, { status: 501 })
  const { id } = (await request.json().catch(() => ({}))) as { id?: string }
  if (!id || !TRACK_ID_RE.test(id)) return NextResponse.json({ ok: false }, { status: 400 })
  try {
    await put(marker(id), '{}', { access: 'public', addRandomSuffix: false, allowOverwrite: false, contentType: 'application/json', ttlDays: 180 })
  } catch {
    // already opened once — the first open is the one that counts
  }
  return NextResponse.json({ ok: true })
}

export async function GET(request: Request) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return NextResponse.json({}, { status: 501 })
  const ids = (new URL(request.url).searchParams.get('ids') ?? '')
    .split(',')
    .filter((id) => TRACK_ID_RE.test(id))
    .slice(0, 50)
  const entries = await Promise.all(
    ids.map(async (id) => {
      try {
        const h = await head(marker(id))
        return [id, h.uploadedAt.toISOString()] as const
      } catch {
        return [id, null] as const
      }
    }),
  )
  return NextResponse.json(Object.fromEntries(entries), { headers: { 'cache-control': 'no-store' } })
}
