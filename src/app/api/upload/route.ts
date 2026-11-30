import { handleUpload, type HandleUploadBody } from '@vercel/blob/client'
import { NextResponse } from 'next/server'

const PHOTO_TTL_DAYS = 180

/**
 * Hands the browser a short-lived token to put ONE top-sheet photo straight
 * into Vercel Blob. Photos are resized client-side first; this caps them again.
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json({ error: 'uploads are not set up' }, { status: 501 })
  }
  const body = (await request.json()) as HandleUploadBody
  try {
    const json = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async () => ({
        allowedContentTypes: ['image/webp', 'image/jpeg', 'image/png'],
        maximumSizeInBytes: 1.5 * 1024 * 1024,
        addRandomSuffix: true,
        // photos clean themselves up: Vercel Blob deletes them 180 days after upload
        ttlDays: PHOTO_TTL_DAYS,
      }),
      onUploadCompleted: async () => {},
    })
    return NextResponse.json(json)
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 400 })
  }
}
