'use client'

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { candleSpot, decorSpots } from '@/components/three/Cake'
import { stickerUrl } from '@/lib/art'
import { insideShape, shapeOutline, type CakeDesign } from '@/lib/design'
import { loadImage } from '@/lib/textures'
import styles from './FlatScene.module.css'

/**
 * The no-WebGL version of opening a cake, drawn in the same style as the 3D
 * one (cocoa outlines, flat pastel frosting, frosting kisses, decorations, a
 * bento box) on a plain 2D canvas — a little 2.5D illustration you can swipe
 * to tilt from top-down to a side view.
 *
 * The burn is a small cellular fire on the cake's top sheet: cells catch from
 * burning neighbours (with per-cell grain so the edge is ragged), glow, char
 * and fall away to show the secret. That burning sheet is painted onto the
 * cake's top face every frame, whatever the tilt.
 */

export interface FlatSceneHandle {
  snapshot(): string | null
  igniteAt(u: number, v: number): void
}

const N = 96 // burn grid resolution
const BURN_TIME = 0.6 // seconds a cell stays alight
const S = 512 // burn sheet texture size
const INK = '#4a2f25'
const BOX_HALF = 1.45 // the box, in cake radii

type Props = {
  design: CakeDesign
  topUrl: string
  secretUrl: string
  phase: string
  candleLit: boolean
  onOpenBox: () => void
  onCake: (u: number, v: number, kind: 'tap' | 'drag') => void
  onProgress: (remaining: number) => void
}

function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16)
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(Math.max(0, Math.min(255, v * k))))
  return `rgb(${c[0]},${c[1]},${c[2]})`
}

export const FlatScene = forwardRef<FlatSceneHandle, Props>(function FlatScene(props, ref) {
  const { design, topUrl, secretUrl, phase } = props
  const canvas = useRef<HTMLCanvasElement>(null)
  const latest = useRef(props)
  latest.current = props
  const [swiped, setSwiped] = useState(false)

  const view = useRef({ tilt: 0.7, target: 0.7, lidOpen: 0 })
  const sim = useRef<{
    top: HTMLImageElement
    secret: HTMLImageElement
    state: Uint8Array // 0 gone, 1 intact, 2 burning
    t: Float32Array
    grain: Float32Array
    total: number
    started: boolean
  } | null>(null)
  const stickers = useRef<Record<string, HTMLImageElement>>({})
  const geom = useRef({ cx: 0, topCy: 0, R: 1, sy: 1 })

  // images: the two sheets + the decoration stickers
  useEffect(() => {
    let alive = true
    ;(async () => {
      const [top, secret] = await Promise.all([loadImage(topUrl), loadImage(secretUrl)])
      for (const id of ['bow', 'cherry', 'strawberry', 'dotbow']) stickers.current[id] = await loadImage(stickerUrl(id)).catch(() => undefined as never)
      if (!alive) return
      const probe = document.createElement('canvas')
      probe.width = probe.height = N
      const p = probe.getContext('2d')!
      p.drawImage(top, 0, 0, N, N)
      const a = p.getImageData(0, 0, N, N).data
      const state = new Uint8Array(N * N)
      const grain = new Float32Array(N * N)
      let total = 0
      for (let i = 0; i < N * N; i++) {
        state[i] = a[i * 4 + 3] > 40 ? 1 : 0
        total += state[i]
        grain[i] = 0.35 + Math.random() * 0.9
      }
      sim.current = { top, secret, state, t: new Float32Array(N * N), grain, total, started: false }
    })()
    return () => {
      alive = false
    }
  }, [topUrl, secretUrl])

  // where the camera wants to be for each moment
  useEffect(() => {
    const v = view.current
    if (phase === 'waiting' || phase === 'boxed' || phase === 'passcode') v.target = 0.75
    else if (phase === 'revealed') v.target = 0.18 // nearly top-down, to read the message
    else if (phase === 'ignite' || phase === 'burning') v.target = Math.min(v.target, 0.5)
    else v.target = 0.65
  }, [phase])

  useImperativeHandle(ref, () => ({
    snapshot() {
      const c = canvas.current
      if (!c) return null
      const out = document.createElement('canvas')
      out.width = c.width
      out.height = c.height
      const o = out.getContext('2d')!
      o.fillStyle = '#d2f3ea'
      o.fillRect(0, 0, out.width, out.height)
      o.drawImage(c, 0, 0)
      return out.toDataURL('image/jpeg', 0.9)
    },
    igniteAt(u, v) {
      const s = sim.current
      if (!s) return
      const cx = Math.floor(u * N)
      const cy = Math.floor(v * N)
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const x = cx + dx
          const y = cy + dy
          if (x < 0 || y < 0 || x >= N || y >= N) continue
          const i = y * N + x
          if (s.state[i] === 1) s.state[i] = 2
        }
      s.started = true
    },
  }))

  // the draw loop
  useEffect(() => {
    const cv = canvas.current
    if (!cv) return
    const ctx = cv.getContext('2d')!
    const sheet = document.createElement('canvas')
    sheet.width = sheet.height = S
    const sctx = sheet.getContext('2d')!
    const layer = document.createElement('canvas')
    layer.width = layer.height = S
    const lctx = layer.getContext('2d')!
    const mask = document.createElement('canvas')
    mask.width = mask.height = N
    const mctx = mask.getContext('2d')!
    const glow = document.createElement('canvas')
    glow.width = glow.height = N
    const gctx = glow.getContext('2d')!
    let raf = 0
    let last = performance.now()
    let reported = 1
    let t0 = performance.now()

    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const r = cv.getBoundingClientRect()
      cv.width = Math.round(r.width * dpr)
      cv.height = Math.round(r.height * dpr)
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(cv)

    const stepFire = (dt: number) => {
      const s = sim.current
      if (!s || !s.started) return
      const { state, t, grain } = s
      const catchRate = 24 * dt
      const next = state.slice()
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const i = y * N + x
          if (state[i] !== 2) continue
          t[i] += dt
          if (t[i] > BURN_TIME) next[i] = 0
          if (x + 1 < N && state[i + 1] === 1 && Math.random() < catchRate * grain[i + 1]) next[i + 1] = 2
          if (x > 0 && state[i - 1] === 1 && Math.random() < catchRate * grain[i - 1]) next[i - 1] = 2
          if (y + 1 < N && state[i + N] === 1 && Math.random() < catchRate * grain[i + N]) next[i + N] = 2
          if (y > 0 && state[i - N] === 1 && Math.random() < catchRate * grain[i - N]) next[i - N] = 2
        }
      state.set(next)
    }

    /** The top sheet right now: the secret under the (partly burnt) cover. */
    const paintSheet = () => {
      const s = sim.current
      if (!s) return
      sctx.clearRect(0, 0, S, S)
      sctx.drawImage(s.secret, 0, 0, S, S)
      const m = mctx.createImageData(N, N)
      const g = gctx.createImageData(N, N)
      let left = 0
      for (let i = 0; i < N * N; i++) {
        const st = s.state[i]
        if (st === 1) {
          m.data[i * 4 + 3] = 255
          left++
        } else if (st === 2) {
          const k = Math.min(1, s.t[i] / BURN_TIME)
          m.data[i * 4 + 3] = 255 * (1 - k)
          left += 1 - k
          g.data[i * 4] = 255
          g.data[i * 4 + 1] = 200 - 110 * k
          g.data[i * 4 + 2] = 70 + 50 * k
          g.data[i * 4 + 3] = 255 * (1 - k * 0.6)
        }
      }
      mctx.putImageData(m, 0, 0)
      gctx.putImageData(g, 0, 0)
      lctx.globalCompositeOperation = 'source-over'
      lctx.clearRect(0, 0, S, S)
      lctx.drawImage(s.top, 0, 0, S, S)
      lctx.globalCompositeOperation = 'destination-in'
      lctx.drawImage(mask, 0, 0, S, S)
      sctx.drawImage(layer, 0, 0)
      sctx.save()
      sctx.globalCompositeOperation = 'source-atop'
      sctx.globalAlpha = 0.45
      sctx.filter = 'blur(6px) brightness(0.2)'
      sctx.drawImage(glow, 0, 0, S, S)
      sctx.restore()
      sctx.save()
      sctx.globalCompositeOperation = 'lighter'
      sctx.filter = 'blur(4px)'
      sctx.drawImage(glow, 0, 0, S, S)
      sctx.filter = 'none'
      sctx.drawImage(glow, 0, 0, S, S)
      sctx.restore()
      const r = s.total ? left / s.total : 1
      if (s.started && Math.abs(r - reported) > 0.005) {
        reported = r
        latest.current.onProgress(r)
      }
    }

    const draw = (now: number, dt: number) => {
      const W = cv.width
      const Hh = cv.height
      ctx.clearRect(0, 0, W, Hh)
      const v = view.current
      const { design: d, candleLit, phase: ph } = latest.current
      v.tilt += (v.target - v.tilt) * (1 - Math.exp(-dt * 8))
      const k = v.tilt
      const R = Math.min(W * 0.3, Hh * 0.23)
      const sy = 1 - 0.58 * k // how squashed the top face is
      const bodyH = R * 0.62 * k
      const cx = W / 2
      const topCy = Hh * 0.52 - bodyH * 0.5
      geom.current = { cx, topCy, R, sy }
      const proj = (x: number, y: number, drop = 0, scale = 1): [number, number] => [cx + x * R * scale, topCy - y * R * sy * scale + drop]
      const lw = Math.max(2.5, R * 0.025)
      const pts = shapeOutline(d.shape, 72)
      const poly = (drop: number, scale = 1) => {
        ctx.beginPath()
        pts.forEach(([x, y], i) => {
          const [px, py] = proj(x, y, drop, scale)
          if (i) ctx.lineTo(px, py)
          else ctx.moveTo(px, py)
        })
        ctx.closePath()
      }
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      ctx.strokeStyle = INK
      ctx.lineWidth = lw

      const boxed = ph === 'waiting' || ph === 'boxed' || ph === 'passcode'
      v.lidOpen += ((boxed ? 0 : 1) - v.lidOpen) * (1 - Math.exp(-dt * 5))
      if (!boxed && v.lidOpen > 0.97) v.lidOpen = 1

      if (v.lidOpen < 0.98) {
        // ---------- the bento box ----------
        const a = 1 - v.lidOpen
        ctx.save()
        ctx.globalAlpha = Math.min(1, a * 1.4)
        const sq: Array<[number, number]> = [
          [-BOX_HALF, BOX_HALF],
          [BOX_HALF, BOX_HALF],
          [BOX_HALF, -BOX_HALF],
          [-BOX_HALF, -BOX_HALF],
        ]
        const boxH = R * 0.95 * Math.max(0.35, k)
        const lift = -v.lidOpen * R * 1.2
        const wob = Math.sin(now / 400) * 0.015 * (boxed ? 1 : 0)
        ctx.translate(cx, 0)
        ctx.rotate(wob)
        ctx.translate(-cx, 0)
        // front face
        const [fl, fy] = proj(-BOX_HALF, -BOX_HALF)
        const [fr] = proj(BOX_HALF, -BOX_HALF)
        ctx.fillStyle = shade(d.pack.box, 0.9)
        ctx.fillRect(fl, fy, fr - fl, boxH)
        ctx.strokeRect(fl, fy, fr - fl, boxH)
        ctx.fillStyle = d.pack.ribbon
        ctx.fillRect(cx - R * 0.12, fy, R * 0.24, boxH)
        ctx.strokeRect(cx - R * 0.12, fy, R * 0.24, boxH)
        // lid (top face), lifting away as it opens
        ctx.translate(0, lift)
        ctx.beginPath()
        sq.forEach(([x, y], i) => {
          const [px, py] = proj(x, y)
          if (i) ctx.lineTo(px, py)
          else ctx.moveTo(px, py)
        })
        ctx.closePath()
        ctx.fillStyle = d.pack.box
        ctx.fill()
        ctx.stroke()
        const band = (x0: number, y0: number, x1: number, y1: number, w: number) => {
          ctx.beginPath()
          const p = [proj(x0 - (x1 === x0 ? w : 0), y0 - (y1 === y0 ? w : 0)), proj(x1 - (x1 === x0 ? w : 0), y1 - (y1 === y0 ? w : 0)), proj(x1 + (x1 === x0 ? w : 0), y1 + (y1 === y0 ? w : 0)), proj(x0 + (x1 === x0 ? w : 0), y0 + (y1 === y0 ? w : 0))]
          p.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)))
          ctx.closePath()
          ctx.fillStyle = d.pack.ribbon
          ctx.fill()
          ctx.stroke()
        }
        band(0, BOX_HALF, 0, -BOX_HALF, 0.12)
        band(-BOX_HALF, 0, BOX_HALF, 0, 0.12)
        const bow = stickers.current[d.top.art === 'mint-choco' ? 'dotbow' : 'bow']
        if (bow) {
          const [bx, by] = proj(0, 0)
          const s = R * 1.05
          ctx.drawImage(bow, bx - s / 2, by - s * 0.62, s, s)
        }
        if (d.pack.to) {
          const [tx, ty] = proj(BOX_HALF * 0.55, -BOX_HALF * 0.6)
          ctx.save()
          ctx.translate(tx, ty)
          ctx.rotate(-0.12)
          ctx.font = `700 ${Math.round(R * 0.16)}px system-ui, sans-serif`
          const label = `for ${d.pack.to} ♡`
          const w = ctx.measureText(label).width + R * 0.2
          ctx.fillStyle = '#fffdf8'
          ctx.fillRect(-w / 2, -R * 0.14, w, R * 0.28)
          ctx.strokeRect(-w / 2, -R * 0.14, w, R * 0.28)
          ctx.fillStyle = INK
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(label, 0, 0)
          ctx.restore()
        }
        ctx.restore()
        if (boxed) return
      }

      // ---------- the cake ----------
      ctx.save()
      ctx.globalAlpha = Math.min(1, v.lidOpen * 1.3)
      // plate
      poly(bodyH + R * 0.05, 1.24)
      ctx.fillStyle = '#ffffff'
      ctx.fill()
      ctx.stroke()
      // body: side walls between the top rim and the bottom rim, lit from the left
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i]
        const b = pts[(i + 1) % pts.length]
        const nx = (a[1] - b[1]) // outward-ish normal x, for a little shading
        const [ax, ay] = proj(a[0], a[1])
        const [bx, by] = proj(b[0], b[1])
        ctx.beginPath()
        ctx.moveTo(ax, ay)
        ctx.lineTo(bx, by)
        ctx.lineTo(bx, by + bodyH)
        ctx.lineTo(ax, ay + bodyH)
        ctx.closePath()
        ctx.fillStyle = shade(d.frosting, nx > 0 ? 0.86 : 0.94)
        ctx.fill()
      }
      // the body's outline: bottom front edge + the two sides
      ctx.beginPath()
      let minX = Infinity
      let maxX = -Infinity
      let minP: [number, number] = [0, 0]
      let maxP: [number, number] = [0, 0]
      for (const [x, y] of pts) {
        if (x < minX) ((minX = x), (minP = [x, y]))
        if (x > maxX) ((maxX = x), (maxP = [x, y]))
      }
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i]
        const b = pts[(i + 1) % pts.length]
        if (a[1] > 0.05 && b[1] > 0.05) continue // back half is hidden
        const [ax, ay] = proj(a[0], a[1], bodyH)
        const [bx, by] = proj(b[0], b[1], bodyH)
        ctx.moveTo(ax, ay)
        ctx.lineTo(bx, by)
      }
      for (const p of [minP, maxP]) {
        const [px, py] = proj(p[0], p[1])
        ctx.moveTo(px, py)
        ctx.lineTo(px, py + bodyH)
      }
      ctx.stroke()
      // bottom piping, front half
      const kiss = (x: number, y: number, drop: number, r: number) => {
        const [px, py] = proj(x, y, drop)
        ctx.beginPath()
        ctx.arc(px, py - r * 0.4, r, 0, Math.PI * 2)
        ctx.fillStyle = d.pipingColor
        ctx.fill()
        ctx.lineWidth = lw * 0.6
        ctx.stroke()
        ctx.lineWidth = lw
      }
      const rim = shapeOutline(d.shape, 36)
      if (d.piping !== 'none' && k > 0.15) for (const [x, y] of rim) if (y < 0.1) kiss(x * 1.02, y * 1.02, bodyH, R * 0.06)
      // top face: the (burning) sheet, squashed into perspective
      paintSheet()
      ctx.save()
      poly(0)
      ctx.clip()
      ctx.fillStyle = d.frosting
      ctx.fill()
      ctx.drawImage(sheet, cx - R, topCy - R * sy, 2 * R, 2 * R * sy)
      ctx.restore()
      poly(0)
      ctx.stroke()
      // top piping, back to front
      if (d.piping !== 'none') {
        const ring = [...rim].sort((a, b) => b[1] - a[1])
        for (const [x, y] of ring) kiss(x * 0.95, y * 0.95, 0, R * 0.055)
      }
      // decorations on the rim
      const spots = decorSpots(d.shape)
      d.decor.forEach((kind, i) => {
        if (kind === 'none') return
        const [wx, wz] = spots[i]
        const [px, py] = proj(wx, -wz)
        const s = R * 0.3
        const img = stickers.current[kind === 'bow' && d.top.art === 'mint-choco' ? 'dotbow' : kind === 'pearls' ? 'cherry' : kind]
        if (kind === 'pearls') {
          ctx.fillStyle = '#fbf4ea'
          for (const [ox, oy] of [
            [-0.3, 0],
            [0.3, 0],
            [0, -0.25],
          ]) {
            ctx.beginPath()
            ctx.arc(px + ox * s, py + oy * s - s * 0.2, s * 0.18, 0, Math.PI * 2)
            ctx.fill()
            ctx.lineWidth = lw * 0.6
            ctx.stroke()
          }
          ctx.lineWidth = lw
        } else if (img) ctx.drawImage(img, px - s / 2, py - s * 0.85, s, s)
      })
      // candle (taller the more side-on we look)
      if (ph !== 'revealed') {
        const [wx, , wz] = candleSpot(d.shape)
        const [px, py] = proj(wx, -wz)
        const ch = R * 0.42 * (0.2 + 0.8 * k)
        const cw = R * 0.09
        ctx.fillStyle = d.candleColor
        ctx.fillRect(px - cw / 2, py - ch, cw, ch)
        ctx.strokeRect(px - cw / 2, py - ch, cw, ch)
        if (candleLit) {
          const f = 1 + Math.sin(now / 60) * 0.08
          ctx.save()
          ctx.shadowColor = 'rgba(255, 170, 60, .9)'
          ctx.shadowBlur = R * 0.3
          ctx.beginPath()
          ctx.ellipse(px, py - ch - R * 0.08 * f, R * 0.045, R * 0.09 * f, 0, 0, Math.PI * 2)
          ctx.fillStyle = '#ffb547'
          ctx.fill()
          ctx.restore()
          ctx.beginPath()
          ctx.ellipse(px, py - ch - R * 0.06, R * 0.022, R * 0.045, 0, 0, Math.PI * 2)
          ctx.fillStyle = '#fff6d0'
          ctx.fill()
        }
      }
      ctx.restore()
      void t0
    }

    const loop = (now: number) => {
      const dt = Math.min(0.25, (now - last) / 1000)
      last = now
      for (let left = dt; left > 0; left -= 0.033) stepFire(Math.min(0.033, left))
      draw(now, dt)
      raf = requestAnimationFrame(loop)
    }
    t0 = performance.now()
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [])

  // ---------- input: tap the box / the cake, drag to burn, swipe to turn ----------
  const drag = useRef<{ x: number; y: number; moved: boolean; onTop: boolean } | null>(null)
  const toUv = (e: React.PointerEvent) => {
    const cv = canvas.current!
    const r = cv.getBoundingClientRect()
    const dpr = cv.width / r.width
    const px = (e.clientX - r.left) * dpr
    const py = (e.clientY - r.top) * dpr
    const { cx, topCy, R, sy } = geom.current
    const u = (px - cx) / (2 * R) + 0.5
    const v = (py - (topCy - R * sy)) / (2 * R * sy)
    return { u, v, onTop: u >= 0 && u <= 1 && v >= 0 && v <= 1 && insideShape(latest.current.design.shape, u, v) }
  }
  const lighting = phase === 'candle' || phase === 'ignite' || phase === 'burning'

  return (
    <div className={styles.scene}>
      <canvas
        ref={canvas}
        className={styles.canvas}
        role="img"
        aria-label={phase === 'boxed' ? 'a gift box — tap to open' : 'the cake'}
        onPointerDown={(e) => {
          ;(e.target as Element).setPointerCapture?.(e.pointerId)
          const { onTop } = toUv(e)
          drag.current = { x: e.clientX, y: e.clientY, moved: false, onTop }
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d) return
          const { u, v, onTop } = toUv(e)
          if (lighting && d.onTop && onTop) {
            latest.current.onCake(u, v, 'drag')
            return
          }
          const dx = e.clientX - d.x
          if (Math.abs(dx) > 8) {
            d.moved = true
            const vw = view.current
            vw.target = Math.max(0, Math.min(0.92, vw.target + dx / 260))
            d.x = e.clientX
            setSwiped(true)
          }
        }}
        onPointerUp={(e) => {
          const d = drag.current
          drag.current = null
          if (!d || d.moved) return
          if (phase === 'boxed') return latest.current.onOpenBox()
          const { u, v, onTop } = toUv(e)
          if (onTop || phase === 'candle') latest.current.onCake(u, v, 'tap')
        }}
      />
      {!swiped && phase !== 'boxed' && phase !== 'waiting' && phase !== 'passcode' && !lighting && (
        <span className={styles.swipe} aria-hidden>
          ← swipe to turn the cake →
        </span>
      )}
    </div>
  )
})
