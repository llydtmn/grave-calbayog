// ─────────────────────────────────────────────────────────────────────────────
// MapViewport — wraps the ParkMap and gives it real-map pan + zoom: one-finger
// drag to pan, two-finger pinch to zoom (mouse-wheel on desktop). Taps still
// pass through to block markers; a tap is only swallowed if
// the user actually dragged/pinched. No external libraries.
// ─────────────────────────────────────────────────────────────────────────────
import { useRef, useState, useEffect, useCallback } from 'react'

const MIN = 1, MAX = 5
const STEP = 1.4 // zoom factor of the + / − buttons

// Props:
//   fitAll    — allow zooming out until the WHOLE content fits (not just its
//               width), so a tall block can be seen end to end
//   controls  — show + / − / fit buttons
//   scrollbar — side scrollbar (▲ ▼ + draggable thumb) to move up/down; the
//               mouse wheel then scrolls (Ctrl + wheel / trackpad pinch zooms)
//               and the view opens at the top, full width
//   minimap   — small overview drawing of the whole content (any element that
//               stretches to fill its box, e.g. an <svg preserveAspectRatio="none">);
//               shown in a box at the top with a red frame for the part on
//               screen — tap or drag inside it to jump there
const MINI_W = 120, MINI_MAX_H = 170 // mini-map box size (px)

export default function MapViewport({ children, overlay, fitAll = false, controls = false, scrollbar = false, minimap = null }) {
  const wrapRef = useRef(null)
  const innerRef = useRef(null)
  const pointers = useRef(new Map())
  const pinch = useRef({ dist: 0, mid: { x: 0, y: 0 } })
  const moved = useRef(false)
  const [t, setT] = useState({ s: 1, x: 0, y: 0 })
  const [dims, setDims] = useState({ vw: 0, vh: 0, contentH: 0 })

  // Track viewport + content size (for the LOD marker overlay + culling).
  // Also center the map the first time we know its real size — the map is
  // shown at its natural (landscape) aspect ratio, so on most phones it's
  // shorter than the viewport and should sit centered, not pinned to the top.
  const centered = useRef(false)
  const touched = useRef(false) // user has panned/zoomed — stop auto-fitting
  useEffect(() => {
    const measure = () => {
      const w = wrapRef.current, inner = innerRef.current
      if (!w) return
      const next = { vw: w.clientWidth, vh: w.clientHeight, contentH: inner ? inner.clientHeight : w.clientWidth * 1674 / 939 }
      setDims(next)
      if (fitAll && !touched.current && next.contentH > 0) {
        // scrollbar: open full-width at the top; otherwise show the whole content
        setT(scrollbar ? clamp(MIN, 0, 0) : clamp(0, 0, 0))
      } else if (!centered.current && next.contentH > 0) {
        centered.current = true
        setT((p) => clamp(p.s, p.x, p.y))
      }
    }
    measure()
    const ro = new ResizeObserver(measure)
    if (wrapRef.current) ro.observe(wrapRef.current)
    if (innerRef.current) ro.observe(innerRef.current)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Keep the scaled map inside the viewport (centered when smaller than it).
  const clamp = useCallback((s, x, y) => {
    const wrap = wrapRef.current, inner = innerRef.current
    if (!wrap || !inner) return { s, x, y }
    const W = wrap.clientWidth, H = wrap.clientHeight
    const cw = W, ch = inner.clientHeight
    const min = fitAll && ch > 0 ? Math.min(MIN, H / ch) : MIN
    s = Math.min(MAX, Math.max(min, s))
    const sw = cw * s, sh = ch * s
    x = sw <= W ? (W - sw) / 2 : Math.min(0, Math.max(W - sw, x))
    y = sh <= H ? (H - sh) / 2 : Math.min(0, Math.max(H - sh, y))
    return { s, x, y }
  }, [fitAll])

  const rectPt = (e) => {
    const r = wrapRef.current.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  const onDown = (e) => {
    pointers.current.set(e.pointerId, rectPt(e))
    moved.current = false
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      pinch.current.dist = Math.hypot(a.x - b.x, a.y - b.y)
      pinch.current.mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    }
  }

  const onMove = (e) => {
    if (!pointers.current.has(e.pointerId)) return
    const prev = pointers.current.get(e.pointerId)
    const cur = rectPt(e)
    pointers.current.set(e.pointerId, cur)

    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      const prevMid = pinch.current.mid
      const ratio = dist / (pinch.current.dist || dist)
      setT(p => {
        const s = p.s * ratio
        const k = s / p.s
        const x = mid.x - k * (mid.x - p.x) + (mid.x - prevMid.x)
        const y = mid.y - k * (mid.y - p.y) + (mid.y - prevMid.y)
        return clamp(s, x, y)
      })
      pinch.current.dist = dist
      pinch.current.mid = mid
      moved.current = true
      touched.current = true
    } else if (pointers.current.size === 1) {
      const dx = cur.x - prev.x, dy = cur.y - prev.y
      if (Math.abs(dx) + Math.abs(dy) > 2) { moved.current = true; touched.current = true }
      setT(p => clamp(p.s, p.x + dx, p.y + dy))
    }
  }

  const onUp = (e) => {
    pointers.current.delete(e.pointerId)
    if (pointers.current.size < 2) pinch.current.dist = 0
  }

  const zoomAt = (factor, px, py) => {
    touched.current = true
    setT(p => {
      const s = p.s * factor, k = s / p.s
      return clamp(s, px - k * (px - p.x), py - k * (py - p.y))
    })
  }
  // Buttons zoom around the centre of the view; "fit" shows everything.
  const zoomCenter = (factor) => {
    const w = wrapRef.current
    if (w) zoomAt(factor, w.clientWidth / 2, w.clientHeight / 2)
  }
  const fitView = () => setT(clamp(0, 0, 0))

  // Move the view by (dx, dy) screen pixels (positive dy = towards the top).
  const panBy = (dx, dy) => {
    touched.current = true
    setT(p => clamp(p.s, p.x + dx, p.y + dy))
  }

  // Native (non-passive) wheel so preventDefault works on desktop. With a
  // scrollbar the wheel scrolls (Shift = sideways) and Ctrl/pinch zooms.
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const onWheel = (e) => {
      e.preventDefault()
      if (scrollbar && !e.ctrlKey) {
        panBy(-(e.shiftKey ? e.deltaY : e.deltaX), e.shiftKey ? 0 : -e.deltaY)
        return
      }
      const r = el.getBoundingClientRect()
      zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollbar])

  // ── Side scrollbar geometry ────────────────────────────────────────────────
  const trackRef = useRef(null)
  const thumbDrag = useRef(null)
  const sh = dims.contentH * t.s, vh = dims.vh
  const canScroll = sh > vh + 1
  const thumbFrac = canScroll ? Math.max(0.08, vh / sh) : 1
  const posFrac = canScroll ? Math.min(1, Math.max(0, -t.y / (sh - vh))) : 0

  const onThumbDown = (e) => {
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    thumbDrag.current = { y: e.clientY, ty: t.y }
  }
  const onThumbMove = (e) => {
    const d = thumbDrag.current, track = trackRef.current
    if (!d || !track || !canScroll) return
    const room = track.clientHeight * (1 - thumbFrac)
    if (room <= 0) return
    const ty = d.ty - ((e.clientY - d.y) / room) * (sh - vh)
    touched.current = true
    setT(p => clamp(p.s, p.x, ty))
  }
  const onThumbUp = () => { thumbDrag.current = null }
  // ── Mini map ───────────────────────────────────────────────────────────────
  const [miniOpen, setMiniOpen] = useState(true)
  const miniDrag = useRef(false)
  const aspect = dims.vw > 0 ? dims.contentH / dims.vw : 0
  let miniW = MINI_W, miniH = MINI_W * aspect
  if (miniH > MINI_MAX_H) { miniH = MINI_MAX_H; miniW = MINI_MAX_H / aspect }
  const sw = dims.vw * t.s
  const view = sw > 0 && sh > 0 ? {
    left: Math.max(0, -t.x / sw), top: Math.max(0, -t.y / sh),
    width: Math.min(1, dims.vw / sw), height: Math.min(1, vh / sh),
  } : null
  // Centre the main view on the tapped point of the mini map.
  const miniGo = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    const fx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    const fy = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
    touched.current = true
    setT(p => clamp(p.s, -(fx * dims.vw * p.s - dims.vw / 2), -(fy * dims.contentH * p.s - vh / 2)))
  }
  const onMiniDown = (e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); miniDrag.current = true; miniGo(e) }
  const onMiniMove = (e) => { if (miniDrag.current) miniGo(e) }
  const onMiniUp = () => { miniDrag.current = false }

  // Click on the track: jump so that spot is centred in the view.
  const onTrackDown = (e) => {
    if (e.target !== e.currentTarget || !canScroll) return
    const rect = e.currentTarget.getBoundingClientRect()
    const frac = (e.clientY - rect.top) / rect.height
    touched.current = true
    setT(p => clamp(p.s, p.x, -(frac * sh - vh / 2)))
  }

  // Swallow the click that ends a drag/pinch so it doesn't open a block.
  const onClickCapture = (e) => {
    if (moved.current) { e.preventDefault(); e.stopPropagation(); moved.current = false }
  }

  return (
    <div className="mv">
      <div
        ref={wrapRef}
        className="mv-vp"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onClickCapture={onClickCapture}
      >
        <div ref={innerRef} className="mv-content" style={{ transform: `translate(${t.x}px, ${t.y}px) scale(${t.s})` }}>
          {children}
        </div>
        {overlay && (
          <div className="mv-overlay">
            {overlay({ scale: t.s, tx: t.x, ty: t.y, vw: dims.vw, vh: dims.vh, contentH: dims.contentH })}
          </div>
        )}
      </div>
      {minimap && aspect > 0 && (
        <div className={`mv-mini${scrollbar ? ' mv-mini-sb' : ''}`}>
          <div className="mv-mini-head">
            <span>Mini map</span>
            <button type="button" className="mv-mini-toggle" onClick={() => setMiniOpen((o) => !o)}
              aria-label={miniOpen ? 'Hide mini map' : 'Show mini map'} title={miniOpen ? 'Hide' : 'Show'}>{miniOpen ? '–' : '+'}</button>
          </div>
          {miniOpen && (
            <div
              className="mv-mini-map"
              style={{ width: miniW, height: miniH }}
              onPointerDown={onMiniDown}
              onPointerMove={onMiniMove}
              onPointerUp={onMiniUp}
              onPointerCancel={onMiniUp}
            >
              {minimap}
              {view && (
                <div className="mv-mini-view" style={{
                  left: `${view.left * 100}%`, top: `${view.top * 100}%`,
                  width: `${view.width * 100}%`, height: `${view.height * 100}%`,
                }} />
              )}
            </div>
          )}
        </div>
      )}
      {scrollbar && (
        <div className="mv-sb" aria-label="Scroll up and down">
          <button type="button" className="mv-sb-btn" onClick={() => panBy(0, vh * 0.35)} disabled={!canScroll || posFrac <= 0} aria-label="Scroll up" title="Scroll up">▲</button>
          <div ref={trackRef} className="mv-sb-track" onPointerDown={onTrackDown}>
            <div
              className={`mv-sb-thumb${canScroll ? '' : ' mv-sb-thumb-full'}`}
              style={{ height: `${thumbFrac * 100}%`, top: `${posFrac * (1 - thumbFrac) * 100}%` }}
              onPointerDown={onThumbDown}
              onPointerMove={onThumbMove}
              onPointerUp={onThumbUp}
              onPointerCancel={onThumbUp}
            />
          </div>
          <button type="button" className="mv-sb-btn" onClick={() => panBy(0, -vh * 0.35)} disabled={!canScroll || posFrac >= 1} aria-label="Scroll down" title="Scroll down">▼</button>
        </div>
      )}
      {controls && (
        <div className={`mv-ctrls${scrollbar ? ' mv-ctrls-sb' : ''}`}>
          <button type="button" className="mv-btn" onClick={() => zoomCenter(STEP)} aria-label="Zoom in" title="Zoom in">+</button>
          <button type="button" className="mv-btn" onClick={() => zoomCenter(1 / STEP)} aria-label="Zoom out" title="Zoom out">−</button>
          <button type="button" className="mv-btn mv-btn-fit" onClick={fitView} aria-label="Show whole block" title="Show whole block">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="4 9 4 4 9 4" /><polyline points="20 9 20 4 15 4" />
              <polyline points="4 15 4 20 9 20" /><polyline points="20 15 20 20 15 20" />
            </svg>
          </button>
        </div>
      )}
    </div>
  )
}