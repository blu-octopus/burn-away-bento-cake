/**
 * One-off: give every photo already in the Blob store the same 180-day expiry
 * new uploads get. Run with BLOB_READ_WRITE_TOKEN set:
 *   npx tsx scripts/expire-old-photos.mts
 */
import { list, setTtl } from '@vercel/blob'

let cursor: string | undefined
const paths: string[] = []
do {
  const page = await list({ prefix: 'tops/', cursor, limit: 1000 })
  for (const b of page.blobs) if (!b.expiresAt) paths.push(b.pathname)
  cursor = page.hasMore ? page.cursor : undefined
} while (cursor)
if (paths.length) await setTtl(paths, { ttlDays: 180 })
console.log(`set a 180-day expiry on ${paths.length} photo(s)`)
