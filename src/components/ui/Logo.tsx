import { stickerUrl } from '@/lib/art'

/**
 * The operation: secret cake logo — a journal sticker label:
 *  - "secret cake" in Mochiy Pop One, pink + lilac, with a white sticker edge
 *  - "operation:" handwritten on a strip of washi tape, tucked on top
 *  - a die-cut cake-slice sticker leaning on the words
 * `size` is the height of the main lettering: px number or any CSS length (e.g. clamp()).
 */
export function Logo({
  size = 28,
  sticker = true,
  mini = false,
  className,
}: {
  size?: number | string
  sticker?: boolean
  /** a quiet one-line wordmark for headers: small cake + "secret cake" in the body font */
  mini?: boolean
  className?: string
}) {
  const px = typeof size === 'number' ? `${size}px` : size
  if (mini)
    return (
      <span className={`logo-mini ${className ?? ''}`} style={{ ['--logo-size' as string]: px }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={stickerUrl('cakeslice')} alt="" />
        <span>
          <span className="logo-secret">secret</span> <span className="logo-cake">cake</span>
        </span>
      </span>
    )
  return (
    <span className={`logo ${className ?? ''}`} style={{ ['--logo-size' as string]: px }}>
      {sticker && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={stickerUrl('cakeslice')} alt="" className="logo-sticker" />
      )}
      <span className="logo-words">
        <span className="logo-tape">operation:</span>
        <span className="logo-name">
          <span className="logo-secret">secret</span> <span className="logo-cake">cake</span>
        </span>
      </span>
    </span>
  )
}
