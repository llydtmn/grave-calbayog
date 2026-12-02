// ─────────────────────────────────────────────────────────────────────────────
// import-sketch-maps — converts the office's MAP-CONTROL Excel workbook (one
// sketch-map sheet per block) into src/*/data/sketchMaps.json, which BlockPlan
// renders cell-for-cell.
//
//   node scripts/import-sketch-maps.mjs "path/to/MAP-CONTROL-2026.xlsx"
//
// How a sheet is read:
//   • lot cell  = a filled (non-white) cell, or a cell whose text is only a lot
//                 number and/or interment marks ("I", "II", "l") — the office
//                 only writes every other number, so numbers are re-derived by
//                 walking the lot cells row by row in snake order and checked
//                 against every number that IS written.
//   • label     = any other text (road names, "1 meter", "BLOCK 7" …), with
//                 its merged range so it can be drawn at the same place/size.
//   • the LEGEND box on the sheet is skipped — BlockPlan draws its own.
// ─────────────────────────────────────────────────────────────────────────────
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const require = createRequire(import.meta.url)
const XLSX = require('xlsx')

const SHEET_TO_BLOCK = {
  'BLOCK 3': 'block-3',
  'BLOCK 4': 'block-4',
  'BLOCK 5': 'block-5',
  'Block 6': 'block-6',
  'BLOCK 7': 'block-7',
}

// Sheet fill colour → lot status (matches the legend printed on each sheet).
const FILL_STATUS = [
  ['FAC090', 'sold'],          // Sold Lots (with "I" marks → Lots w/ Interment)
  ['FFFF00', 'lamp_post'],
  ['00B050', 'trees'],
  ['7F7F7F', 'reserve_lot'],
  ['00B0F0', 'not_for_sale'],
  ['FF0000', 'delinquent'],
]
const hexToRgb = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
function statusForFill(fill) {
  if (!fill) return 'available'
  const [r, g, b] = hexToRgb(fill)
  let best = null, bestD = Infinity
  for (const [hex, st] of FILL_STATUS) {
    const [R, G, B] = hexToRgb(hex)
    const d = (r - R) ** 2 + (g - G) ** 2 + (b - B) ** 2
    if (d < bestD) { bestD = d; best = st }
  }
  return best
}

// Resolve a cell's solid fill to "RRGGBB" (null = no fill / white).
function fillOf(cell) {
  const s = cell?.s
  if (!s || s.patternType !== 'solid' || !s.fgColor) return null
  const { rgb, theme, tint = 0 } = s.fgColor
  if (theme === 0 || theme === undefined && !rgb) {
    if (tint >= 0) return null                     // white
    const v = Math.round(255 * (1 + tint)).toString(16).padStart(2, '0')
    return `${v}${v}${v}`.toUpperCase()            // darkened white → gray
  }
  if (!rgb) return null
  const hex = rgb.slice(-6).toUpperCase()
  return hex === 'FFFFFF' ? null : hex
}

const LOT_TEXT = /^[\sIl|0-9.]*$/
const MIN_AREA = 20    // smallest connected group of cells treated as a lot area
const LABEL_REACH = 2  // how many cells beyond the lot area a label may sit
const marksOf = (t) => (t.match(/[Il|]/g) || []).length
const numberOf = (t) => { const m = t.match(/\d+/); return m ? Number(m[0]) : null }

function parseSheet(ws) {
  const range = XLSX.utils.decode_range(ws['!ref'])
  const merges = ws['!merges'] || []
  const mergeAt = new Map(merges.map((m) => [`${m.s.r},${m.s.c}`, m]))
  const inMerge = new Set()
  merges.forEach((m) => {
    for (let r = m.s.r; r <= m.e.r; r++) for (let c = m.s.c; c <= m.e.c; c++) {
      if (r !== m.s.r || c !== m.s.c) inMerge.add(`${r},${c}`)
    }
  })

  // Legend box: from the "LEGEND" cell, the next ~10 rows, as far right as
  // the legend's own text labels reach (incl. their merges) — no further,
  // or lots sitting beside the legend would be swallowed.
  let legend = null
  for (const addr of Object.keys(ws)) {
    if (addr[0] === '!') continue
    if (/^\s*legend/i.test(String(ws[addr].v ?? ''))) {
      const { r, c } = XLSX.utils.decode_cell(addr)
      let c1 = c
      for (let rr = r; rr <= r + 10; rr++) {
        for (let cc = c; cc <= c + 6; cc++) {
          const t = ws[XLSX.utils.encode_cell({ r: rr, c: cc })]?.v
          if (t != null && /[a-z]{3}/i.test(String(t))) {
            const m = mergeAt.get(`${rr},${cc}`)
            c1 = Math.max(c1, m ? m.e.c : cc)
          }
        }
      }
      legend = { r0: r, r1: r + 10, c0: c, c1 }
    }
  }
  const inLegend = (r, c) => legend && r >= legend.r0 && r <= legend.r1 && c >= legend.c0 && c <= legend.c1

  const lots = []   // { r, c, fill, text }
  const labels = [] // { r, c, rs, cs, text }
  for (let r = range.s.r; r <= range.e.r; r++) {
    for (let c = range.s.c; c <= range.e.c; c++) {
      const key = `${r},${c}`
      if (inMerge.has(key)) continue
      const cell = ws[XLSX.utils.encode_cell({ r, c })]
      const text = cell?.v == null ? '' : String(cell.v).trim()
      const fill = fillOf(cell)
      const m = mergeAt.get(key)
      if (inLegend(r, c)) continue
      if (text && (!LOT_TEXT.test(text) || m)) {
        labels.push({ r, c, rs: m ? m.e.r - m.s.r + 1 : 1, cs: m ? m.e.c - m.s.c + 1 : 1, text })
        continue
      }
      if (fill || (text && /\d|I|l/.test(text))) lots.push({ r, c, fill, text })
    }
  }

  // Keep only the big connected lot areas — side tables on the sheet (batch
  // counts, prices, legend swatches, stray numbers) are small islands. Text
  // from dropped islands is kept as a label so nothing on the sheet is lost.
  const at = new Map(lots.map((l) => [`${l.r},${l.c}`, l]))
  const seen = new Set(), kept = []
  for (const l of lots) {
    const k0 = `${l.r},${l.c}`
    if (seen.has(k0)) continue
    const comp = [], stack = [l]
    seen.add(k0)
    while (stack.length) {
      const cur = stack.pop()
      comp.push(cur)
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = `${cur.r + dr},${cur.c + dc}`
        if (at.has(k) && !seen.has(k)) { seen.add(k); stack.push(at.get(k)) }
      }
    }
    if (comp.length >= MIN_AREA) kept.push(...comp)
    else comp.forEach((x) => x.text && labels.push({ r: x.r, c: x.c, rs: 1, cs: 1, text: x.text }))
  }

  const typos = []
  // Lot numbers: trust every number written on the sheet; fill the gaps
  // (the office often writes only every other number) from row neighbours.
  const pos = new Map(kept.map((l) => [`${l.r},${l.c}`, l]))
  kept.forEach((l) => { l.lotNo = numberOf(l.text) || null }) // "0" is a margin note, not a lot
  const rowDir = new Map() // +1 numbers grow to the right, -1 to the left
  const byRow = new Map()
  kept.forEach((l) => { if (!byRow.has(l.r)) byRow.set(l.r, []); byRow.get(l.r).push(l) })
  for (const [r, row] of byRow) {
    const w = row.filter((l) => l.lotNo != null).sort((a, b) => a.c - b.c)
    if (w.length >= 2) rowDir.set(r, Math.sign(w[w.length - 1].lotNo - w[0].lotNo) || 1)
  }
  // Typos: a written number that disagrees with both numbers two cells away
  // (which agree with each other) is corrected to fit the sequence.
  for (const l of kept) {
    if (l.lotNo == null) continue
    const a = pos.get(`${l.r},${l.c - 2}`)?.lotNo, b = pos.get(`${l.r},${l.c + 2}`)?.lotNo
    if (a != null && b != null && Math.abs(b - a) === 4 && l.lotNo !== (a + b) / 2) {
      typos.push(`${XLSX.utils.encode_cell(l)} wrote ${l.lotNo} → ${(a + b) / 2}`)
      l.lotNo = (a + b) / 2
    }
  }
  for (let changed = true; changed;) {
    changed = false
    for (const l of kept) {
      if (l.lotNo != null) continue
      const L = pos.get(`${l.r},${l.c - 1}`)?.lotNo, R = pos.get(`${l.r},${l.c + 1}`)?.lotNo
      const d = rowDir.get(l.r)
      let n = null
      if (L != null && R != null && Math.abs(L - R) === 2) n = (L + R) / 2
      else if (L != null && d) n = L + d
      else if (R != null && d) n = R - d
      if (n != null) { l.lotNo = n; changed = true }
    }
  }

  // A duplicate number on an unfilled cell is a margin note beside the lots.
  const filledNos = new Set(kept.filter((l) => l.fill).map((l) => l.lotNo))
  for (let i = kept.length - 1; i >= 0; i--) {
    const l = kept[i]
    if (!l.fill && (l.lotNo == null || filledNos.has(l.lotNo))) {
      if (l.text) labels.push({ r: l.r, c: l.c, rs: 1, cs: 1, text: l.text })
      kept.splice(i, 1)
    }
  }

  const nums = kept.map((l) => l.lotNo).filter((n) => n != null)
  const dupes = nums.length - new Set(nums).size
  const unnumbered = kept.length - nums.length

  // Labels that belong to the plan (road names, pathway letters, "1 meter",
  // block name) sit on or right beside the lot area; office side notes
  // (prices, counts, sale dates) sit further out or are bare numbers.
  const minR = Math.min(...kept.map((l) => l.r)) - LABEL_REACH, maxR = Math.max(...kept.map((l) => l.r)) + LABEL_REACH
  const minC = Math.min(...kept.map((l) => l.c)) - LABEL_REACH, maxC = Math.max(...kept.map((l) => l.c)) + LABEL_REACH
  const planLabels = labels.filter((l) =>
    !/^[\d.,\s]+$/.test(l.text) && !/\b(note|date|sale|spot ?cash|at need)\b/i.test(l.text) &&
    l.r <= maxR && l.r + l.rs - 1 >= minR && l.c <= maxC && l.c + l.cs - 1 >= minC)

  const all = [...kept, ...planLabels.map((l) => ({ r: l.r + l.rs - 1, c: l.c + l.cs - 1 }))]
  return {
    rows: Math.max(...all.map((x) => x.r)) + 1,
    cols: Math.max(...all.map((x) => x.c)) + 1,
    stats: { lots: kept.length, max: Math.max(0, ...nums), dupes, unnumbered, typos },
    lots: kept.map((l) => [l.r, l.c, l.lotNo, statusForFill(l.fill), marksOf(l.text)]),
    labels: planLabels.map((l) => [l.r, l.c, l.rs, l.cs, l.text.replace(/\s+/g, ' ')]),
  }
}

const file = process.argv[2]
if (!file) { console.error('usage: node scripts/import-sketch-maps.mjs <workbook.xlsx>'); process.exit(1) }
const wb = XLSX.readFile(file, { cellStyles: true })
const out = {}
for (const [sheet, blockId] of Object.entries(SHEET_TO_BLOCK)) {
  const ws = wb.Sheets[sheet]
  if (!ws) { console.warn(`! sheet "${sheet}" not found`); continue }
  const map = parseSheet(ws)
  const { lots, max, dupes, unnumbered, typos } = map.stats
  console.log(`${sheet.padEnd(8)} → ${blockId}: ${lots} lots (highest no. ${max}), ${map.labels.length} labels, ${dupes} duplicate nos., ${unnumbered} unnumbered`)
  typos.forEach((t) => console.log(`           corrected sheet typo: ${t}`))
  delete map.stats
  out[blockId] = map
}

const here = path.dirname(fileURLToPath(import.meta.url))
for (const dash of ['user-dashboard', 'admin-dashboard']) {
  const p = path.join(here, '..', 'src', dash, 'data', 'sketchMaps.json')
  writeFileSync(p, JSON.stringify(out))
  console.log(`wrote src/${dash}/data/sketchMaps.json`)
}
