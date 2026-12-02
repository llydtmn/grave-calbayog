// ─────────────────────────────────────────────────────────────────────────────
// BlockPlan — each block drawn exactly like its sketch map in the office's
// MAP-CONTROL Excel workbook: every lot sits in the same cell (same column
// letter + row number as the sheet), with the sheet's road/pathway labels and
// block name, so the irregular block outlines match the paper plan. Lots are
// drawn as graves on a lawn. Pure SVG inside MapViewport (drag to pan,
// pinch/scroll to zoom).
//
// Layout comes from data/sketchMaps.json — regenerate it after the workbook
// changes:  node scripts/import-sketch-maps.mjs "MAP-CONTROL-2026.xlsx"
// Lot status / interments come from the live lot data (so admin updates show
// up); the sheet's own colour is only the fallback for lots not in the data.
// Blocks without a sketch fall back to a plain snake grid (block.grid.cols).
//
// Props:
//   block        — block object (.id, .name, .grid.cols)
//   lots         — lot list for this block (already fetched by the screen)
//   filter       — active status filter ('all' | status); non-matches dim
//   onSelectLot  — (lot) => void
// ─────────────────────────────────────────────────────────────────────────────
import { useMemo } from 'react'
import MapViewport from './MapViewport'
import SKETCHES from '../data/sketchMaps.json'
import { STATUS, STATUS_META, statusMeta } from '../config/status'
import { intermentMarks } from '../utils/format'

const CELL_W = 40   // one sheet column
const CELL_H = 46   // one sheet row
const HEAD = 22     // column-letter band (top) and row-number band (left)
const LAWN = '#8DB870'  // memorial-lawn grass under the lots
const PATH = '#ECE6D8'  // pathway / spacing strips

// Same wording + order as the legend printed on the workbook sheets.
const LEGEND_ITEMS = [
  { status: STATUS.SOLD, label: 'Sold Lots' },
  { status: STATUS.LAMP_POST, label: 'Lamp Post' },
  { status: STATUS.TREES, label: 'Trees' },
  { status: STATUS.RESERVE_LOT, label: 'Reserve Lots' },
  { status: STATUS.WITH_INTERMENT, label: 'Lots w/ Interment' },
  { status: STATUS.AVAILABLE, label: 'Vacant Lot' },
  { status: STATUS.NOT_FOR_SALE, label: 'Not For Sale' },
  { status: STATUS.DELINQUENT, label: 'Delinquent' },
]

// ── Realistic grave drawing ──────────────────────────────────────────────────
// Each lot is drawn like a real lawn-cemetery tomb seen from above-front:
// drop shadow → stone curb → status-coloured tomb slab (shaded so it reads
// as raised) → marble headstone(s) with an engraved cross, flowers and the
// lot number. The slab keeps the exact legend colour so status stays obvious.
//   • With interment → headstone (two side-by-side stones for 2 interments)
//   • Sold / reserve / not for sale / delinquent → tomb slab + brass plaque
//   • Vacant → open lawn plot marked with corner stakes
//   • Trees / lamp posts → their own objects
const FLOWERS = ['#E84A5F', '#FFFFFF', '#F7C948', '#F49AC2', '#B57EDC']

// Lighten (amt > 0) or darken (amt < 0) a #RRGGBB colour.
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16)
  const t = amt < 0 ? 0 : 255, p = Math.abs(amt)
  return '#' + [n >> 16, (n >> 8) & 255, n & 255]
    .map((v) => Math.round(v + (t - v) * p).toString(16).padStart(2, '0')).join('')
}

// Shared gradients / textures, rendered once inside the plan's <svg>.
function GraveDefs() {
  return (
    <defs>
      {Object.entries(STATUS_META).map(([status, m]) => (
        <linearGradient key={status} id={`bp-g-${status}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={shade(m.fill, 0.38)} />
          <stop offset="0.55" stopColor={m.fill} />
          <stop offset="1" stopColor={shade(m.fill, -0.2)} />
        </linearGradient>
      ))}
      <linearGradient id="bp-stone" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#E2DED4" /><stop offset="1" stopColor="#B3AEA2" />
      </linearGradient>
      <linearGradient id="bp-marble" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#FBFAF7" /><stop offset="0.55" stopColor="#E3E0D9" /><stop offset="1" stopColor="#C4C0B6" />
      </linearGradient>
      <radialGradient id="bp-canopy" cx="0.38" cy="0.35" r="0.7">
        <stop offset="0" stopColor="#7FD88A" /><stop offset="0.6" stopColor="#2E9E4C" /><stop offset="1" stopColor="#1C6E33" />
      </radialGradient>
      <radialGradient id="bp-glow">
        <stop offset="0" stopColor="#FFF6B0" stopOpacity="0.95" /><stop offset="1" stopColor="#FFF6B0" stopOpacity="0" />
      </radialGradient>
      <pattern id="bp-lawn" width="10" height="10" patternUnits="userSpaceOnUse">
        <rect width="10" height="10" fill={LAWN} />
        <path d="M1 3 l1 -2 M5 8 l1 -2 M7 4 l1 -2 M3 9 l0.6 -1.6" stroke="#79A35C" strokeWidth="0.8" />
        <path d="M2 7 l0.8 -1.8 M8 9 l0.8 -1.8 M6 2 l0.6 -1.4" stroke="#A3CC86" strokeWidth="0.7" />
      </pattern>
    </defs>
  )
}

// Marble headstone with arched top, plinth, engraved cross and an optional label.
function Headstone({ x, y, w, h, label }) {
  const r = w / 2, cx = x + r, base = y + h
  const d = `M${x} ${base} L${x} ${y + r} A${r} ${r} 0 0 1 ${x + w} ${y + r} L${x + w} ${base} Z`
  return (
    <>
      <path d={d} transform="translate(1.6 1.6)" fill="rgba(0,0,0,.28)" />
      <rect x={x - 1.2} y={base - 1} width={w + 2.4} height="3" rx="0.8" fill="#9C988E" />
      <path d={d} fill="url(#bp-marble)" stroke="#86837B" strokeWidth="0.7" />
      <path d={`M${x + 1.2} ${base - 1} L${x + 1.2} ${y + r} A${r - 1.2} ${r - 1.2} 0 0 1 ${cx} ${y + 1.2}`} fill="none" stroke="rgba(255,255,255,.8)" strokeWidth="0.6" />
      <line x1={cx} y1={y + 2.5} x2={cx} y2={y + 8} stroke="#8F8B82" strokeWidth="0.9" />
      <line x1={cx - 2.4} y1={y + 4.3} x2={cx + 2.4} y2={y + 4.3} stroke="#8F8B82" strokeWidth="0.9" />
      {label && <text x={cx} y={base - 3} textAnchor="middle" fontSize={w < 14 ? 5.5 : 7} fontWeight="800" fill="#3A3A36">{label}</text>}
    </>
  )
}

function Grave({ lot, meta, marks, x, y, w, h }) {
  const no = lot.lotNo != null ? String(lot.lotNo) : ''
  const cx = x + w / 2
  const seed = Number(lot.lotNo) || 0

  if (lot.status === STATUS.TREES) {
    return (
      <>
        <ellipse cx={cx + 3} cy={y + h * 0.78} rx={w * 0.36} ry={h * 0.12} fill="rgba(0,0,0,.25)" />
        <rect x={cx - 2} y={y + h * 0.5} width="4" height={h * 0.32} rx="1" fill="#6B4A2B" />
        <circle cx={cx - w * 0.16} cy={y + h * 0.42} r={w * 0.24} fill="url(#bp-canopy)" />
        <circle cx={cx + w * 0.16} cy={y + h * 0.4} r={w * 0.24} fill="url(#bp-canopy)" />
        <circle cx={cx} cy={y + h * 0.28} r={w * 0.28} fill="url(#bp-canopy)" stroke="#1C6E33" strokeWidth="0.6" />
        <text x={cx} y={y + h - 2.5} textAnchor="middle" fontSize="7" fontWeight="800" fill="#123D1E" stroke="#FFFFFF" strokeWidth="2.2" paintOrder="stroke">{no}</text>
      </>
    )
  }
  if (lot.status === STATUS.LAMP_POST) {
    return (
      <>
        <circle cx={cx} cy={y + h * 0.22} r={w * 0.42} fill="url(#bp-glow)" />
        <ellipse cx={cx + 2} cy={y + h * 0.86} rx="6" ry="2" fill="rgba(0,0,0,.25)" />
        <rect x={cx - 4} y={y + h * 0.8} width="8" height="3.5" rx="1" fill="#5B5B5B" />
        <rect x={cx - 1.4} y={y + h * 0.24} width="2.8" height={h * 0.57} fill="#4A4A4A" />
        <path d={`M${cx - 5} ${y + h * 0.24} L${cx + 5} ${y + h * 0.24} L${cx + 3} ${y + h * 0.12} L${cx - 3} ${y + h * 0.12} Z`} fill="#3E3E3E" />
        <circle cx={cx} cy={y + h * 0.27} r="2.6" fill="#FFF4B8" stroke={meta.border} strokeWidth="0.6" />
        <text x={cx} y={y + h - 2} textAnchor="middle" fontSize="6.5" fontWeight="800" fill="#333" stroke="#FFFFFF" strokeWidth="2.2" paintOrder="stroke">{no}</text>
      </>
    )
  }

  const sx = x + 3, sw = w - 6, sy = y + h * 0.3, sh = h * 0.66

  if (lot.status === STATUS.AVAILABLE || meta.pattern) {
    const stakes = [[sx, y + 4], [sx + sw, y + 4], [sx, y + h - 4], [sx + sw, y + h - 4]]
    return (
      <>
        <rect x={sx} y={y + 4} width={sw} height={h - 8} rx="1.5" fill={meta.fill} fillOpacity="0.3"
          stroke="#F4F1E6" strokeWidth="0.9" strokeDasharray="3 2" />
        {meta.pattern && <path d={`M${sx} ${y + 4} L${sx + sw} ${y + h - 4} M${sx + sw} ${y + 4} L${sx} ${y + h - 4}`} stroke="#8B9EA0" strokeWidth="1" />}
        {stakes.map(([px, py], i) => <rect key={i} x={px - 1.3} y={py - 1.3} width="2.6" height="2.6" fill="#7A5232" stroke="#4E3320" strokeWidth="0.4" />)}
        <rect x={cx - 9} y={y + h / 2 - 5.5} width="18" height="10" rx="2" fill="rgba(255,255,255,.92)" stroke="#C9CFC4" strokeWidth="0.5" />
        <text x={cx} y={y + h / 2 + 2} textAnchor="middle" fontSize="7" fontWeight="800" fill={meta.text}>{no}</text>
      </>
    )
  }

  const interred = lot.status === STATUS.WITH_INTERMENT || lot.intermentCount > 0
  const two = interred && lot.intermentCount >= 2
  return (
    <>
      {/* drop shadow + stone curb + shaded tomb slab */}
      <rect x={sx + 2} y={sy + 2.5} width={sw} height={sh} rx="3" fill="rgba(0,0,0,.28)" />
      <rect x={sx} y={sy} width={sw} height={sh} rx="3" fill="url(#bp-stone)" stroke="#8E8A80" strokeWidth="0.6" />
      <rect x={sx + 2.2} y={sy + 2.2} width={sw - 4.4} height={sh - 4.4} rx="2" fill={`url(#bp-g-${lot.status})`} stroke={meta.border} strokeWidth="0.6" />
      <line x1={sx + 3} y1={sy + 2.8} x2={sx + sw - 3} y2={sy + 2.8} stroke="rgba(255,255,255,.65)" strokeWidth="0.7" />

      {interred ? (
        <>
          {two ? (
            <>
              <Headstone x={x + w * 0.12} y={y + 2} w={w * 0.36} h={h * 0.4} label={no} />
              <Headstone x={x + w * 0.52} y={y + 2} w={w * 0.36} h={h * 0.4} />
            </>
          ) : (
            <Headstone x={x + w * 0.2} y={y + 2} w={w * 0.6} h={h * 0.4} label={no} />
          )}
          {/* flowers at the foot of the headstone */}
          {[-5, 0, 5].map((dx, i) => (
            <g key={i}>
              <circle cx={cx + dx} cy={sy + 8.5} r="1.9" fill="#3F7D3A" />
              <circle cx={cx + dx} cy={sy + 7.6} r="1.6" fill={FLOWERS[(seed * (i + 3) + i) % FLOWERS.length]} />
            </g>
          ))}
          {marks && <text x={cx} y={sy + sh - 4} textAnchor="middle" fontSize="8" fontWeight="800" fill={meta.text}>{marks}</text>}
        </>
      ) : (
        <>
          {/* brass name plaque — lot is owned but no one is interred yet */}
          <rect x={cx - 9} y={sy + sh / 2 - 5.5} width="18" height="10" rx="1.5" fill="#D9B860" stroke="#9C7C2E" strokeWidth="0.6" />
          <rect x={cx - 7.6} y={sy + sh / 2 - 4.1} width="15.2" height="7.2" rx="1" fill="none" stroke="rgba(255,255,255,.5)" strokeWidth="0.5" />
          <text x={cx} y={sy + sh / 2 + 2} textAnchor="middle" fontSize="7" fontWeight="800" fill="#4A3A12">{no}</text>
        </>
      )}
    </>
  )
}

// Spreadsheet-style column letters: 0→A, 25→Z, 26→AA, 27→AB, …
function colLetter(i) {
  let s = '', n = i + 1
  while (n > 0) {
    const r = (n - 1) % 26
    s = String.fromCharCode(65 + r) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

// Sheet layout → { rows, cols, cells: [{ r, c, lot }], labels }.
function sketchLayout(block, sketch, lots) {
  const byNo = new Map(lots.map((l) => [l.lotNo, l]))
  const cells = sketch.lots.map(([r, c, lotNo, status, marks]) => ({
    r, c,
    lot: byNo.get(lotNo) || {
      id: `${block.id}-${lotNo}`, blockId: block.id, lotNo, intermentCount: marks,
      status: status === STATUS.SOLD && marks ? STATUS.WITH_INTERMENT : status,
    },
  }))
  return { rows: sketch.rows, cols: sketch.cols, cells, labels: sketch.labels }
}

// No sketch for this block: plain snake grid under a road banner.
function gridLayout(block, lots) {
  const cols = block.grid?.cols > 1 ? block.grid.cols : 8
  const rows = Math.ceil(lots.length / cols)
  const cells = []
  for (let r = 0; r < rows; r++) {
    const row = lots.slice(r * cols, r * cols + cols)
    if (r % 2) row.reverse()
    row.forEach((lot, c) => cells.push({ r: r + 1, c, lot }))
  }
  return {
    rows: rows + 3, cols, cells,
    labels: [[0, 0, 1, cols, '8.00 M. MAIN ROAD'], [rows + 1, 0, 2, cols, block.name.toUpperCase()]],
  }
}

// One sheet label drawn in its merged area, styled by what it is.
function Label({ r, c, rs, cs, text }) {
  const x = HEAD + c * CELL_W, y = HEAD + r * CELL_H, w = cs * CELL_W, h = rs * CELL_H
  const cx = x + w / 2, cy = y + h / 2
  const fit = (len, room) => Math.max(8, Math.min(14, room / (len * 0.62)))

  if (/^block\b/i.test(text.trim()) || /\bblock\s*\d/i.test(text) || /b\s*l\s*o\s*c\s*k/i.test(text)) {
    return <text x={cx} y={cy + 8} textAnchor="middle" fontSize="22" fontWeight="800" fill="#2F2F2F" letterSpacing="1">{text.toUpperCase()}</text>
  }
  if (rs >= cs * 3) { // tall strip: pathway / spacing running down the block
    return (
      <>
        <rect x={x + 1} y={y} width={w - 2} height={h} fill={PATH} />
        <text x={cx} y={cy} textAnchor="middle" fontSize={fit(text.length, h) * 0.85} fontWeight="700" fill="#7A6E57"
          letterSpacing="2" transform={`rotate(-90 ${cx} ${cy})`} dominantBaseline="middle">{text.toUpperCase()}</text>
      </>
    )
  }
  if (cs >= 4) { // wide strip: main road (dark) or pathway (light)
    const road = /road/i.test(text)
    return (
      <>
        <rect x={x} y={y + 1} width={w} height={h - 2} fill={road ? '#9E9E9B' : PATH} />
        {road && <line x1={x + 8} y1={cy + 10} x2={x + w - 8} y2={cy + 10} stroke="#FFFFFF" strokeWidth="1.5" strokeDasharray="10 8" />}
        <text x={cx} y={cy + 4} textAnchor="middle" fontSize={fit(text.length, w) * (road ? 1 : 0.85)} fontWeight="800"
          fill={road ? '#FFFFFF' : '#7A6E57'} letterSpacing="1">{text.toUpperCase()}</text>
      </>
    )
  }
  return ( // single letters (vertical road names) and short notes
    <text x={cx} y={cy + 5} textAnchor="middle" fontSize={text.length <= 2 ? 15 : fit(text.length, w * 1.6)} fontWeight="700" fill="#555">{text}</text>
  )
}

export default function BlockPlan({ block, lots = [], filter = 'all', onSelectLot }) {
  const sketch = SKETCHES[block.id]
  const { rows, cols, cells, labels } = useMemo(
    () => (sketch ? sketchLayout(block, sketch, lots) : gridLayout(block, lots)),
    [block, sketch, lots],
  )
  const W = HEAD + cols * CELL_W, H = HEAD + rows * CELL_H

  // Lightweight overview for the mini map: same coordinates as the plan,
  // one flat colour per lot plus the road / pathway strips.
  const minimap = useMemo(() => (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      {labels.filter(([, , rs, cs]) => cs >= 4 || rs >= cs * 3).map(([r, c, rs, cs, text]) => (
        <rect key={`m${r},${c}`} x={HEAD + c * CELL_W} y={HEAD + r * CELL_H} width={cs * CELL_W} height={rs * CELL_H}
          fill={/road/i.test(text) ? '#9E9E9B' : PATH} />
      ))}
      {cells.map(({ r, c, lot }) => (
        <rect key={`m${lot.id}`} x={HEAD + c * CELL_W + 3} y={HEAD + r * CELL_H + 3} width={CELL_W - 6} height={CELL_H - 6}
          fill={lot.status === STATUS.AVAILABLE ? LAWN : statusMeta(lot.status).fill} />
      ))}
    </svg>
  ), [W, H, labels, cells])

  return (
    <div className="bp">
      <div className="bp-legend">
        <p className="bp-legend-title">Legend:</p>
        {LEGEND_ITEMS.map(({ status, label }) => {
          const meta = statusMeta(status)
          return (
            <div key={status} className="bp-legend-row">
              <span
                className={`bp-legend-swatch${meta.pattern ? ' bp-legend-swatch-off' : ''}`}
                style={{ background: meta.fill, borderColor: meta.border }}
              >{status === STATUS.WITH_INTERMENT ? 'I' : ''}</span>
              <span>{label}</span>
            </div>
          )
        })}
      </div>
      <MapViewport key={block.id} fitAll controls scrollbar minimap={minimap}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width="100%"
          role="img"
          aria-label={`${block.name} sketch map`}
          style={{ display: 'block', background: '#fff' }}
        >
          <GraveDefs />
          {/* Sheet column letters + row numbers (same as the Excel file) */}
          <rect x="0" y="0" width={W} height={HEAD} fill="#EFEFEF" />
          <rect x="0" y="0" width={HEAD} height={H} fill="#EFEFEF" />
          {Array.from({ length: cols }, (_, c) => (
            <text key={`c${c}`} x={HEAD + c * CELL_W + CELL_W / 2} y={HEAD - 7} textAnchor="middle" fontSize="10" fontWeight="700" fill="#666">{colLetter(c)}</text>
          ))}
          {Array.from({ length: rows }, (_, r) => (
            <text key={`r${r}`} x={HEAD / 2} y={HEAD + r * CELL_H + CELL_H / 2 + 3} textAnchor="middle" fontSize="8.5" fill="#777">{r + 1}</text>
          ))}

          {/* Lawn exactly where the block's lots are — gives the block its real outline */}
          {cells.map(({ r, c }) => (
            <rect key={`g${r},${c}`} x={HEAD + c * CELL_W - 0.5} y={HEAD + r * CELL_H - 0.5} width={CELL_W + 1} height={CELL_H + 1} fill="url(#bp-lawn)" />
          ))}

          {labels.map(([r, c, rs, cs, text]) => <Label key={`l${r},${c}`} r={r} c={c} rs={rs} cs={cs} text={text} />)}

          {cells.map(({ r, c, lot }) => {
            const meta = statusMeta(lot.status)
            const dim = filter !== 'all' && lot.status !== filter
            const marks = intermentMarks(lot.intermentCount)
            const x = HEAD + c * CELL_W, y = HEAD + r * CELL_H
            return (
              <g key={lot.id} className="bp-cell" opacity={dim ? 0.2 : 1} onClick={() => onSelectLot && onSelectLot(lot)}>
                {/* full-cell hit area so taps between stones still select the lot */}
                <rect x={x} y={y} width={CELL_W} height={CELL_H} fill="transparent" className="bp-hit" />
                <Grave lot={lot} meta={meta} marks={marks} x={x} y={y} w={CELL_W} h={CELL_H} />
                <title>{`${lot.lotNo != null ? `Lot ${lot.lotNo} · ` : ''}${meta.label}${marks ? ` (${lot.intermentCount})` : ''} · ${colLetter(c)}${r + 1}`}</title>
              </g>
            )
          })}
        </svg>
      </MapViewport>
    </div>
  )
}
