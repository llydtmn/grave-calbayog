// ─────────────────────────────────────────────────────────────────────────────
// LOT STATUS TAXONOMY  (single source of truth — imported by map AND search)
// Mirrors the printed legend on the Calbayog Memorial Park block plans.
// Do NOT redefine these colors anywhere else; import from here.
// ─────────────────────────────────────────────────────────────────────────────

export const STATUS = {
  AVAILABLE:      'available',       // white — "Vacant Lot"
  SOLD:           'sold',            // orange
  WITH_INTERMENT: 'with_interment',  // orange + "I" marks (see intermentCount: 0,1,2)
  RESERVE_LOT:    'reserve_lot',     // gray
  NOT_FOR_SALE:   'not_for_sale',    // blue
  DELINQUENT:     'delinquent',      // red
  TREES:          'trees',           // green
  LAMP_POST:      'lamp_post',       // yellow
  BLOCK_OFF:      'block_off',       // crossed-out / X
}

// Visual + label metadata per status. `fill` is the cell color, `mark` flags the
// cell that renders interment tick marks, `pattern` flags the crossed cell.
// Fills are the exact cell colours of the office's MAP-CONTROL workbook legend.
export const STATUS_META = {
  [STATUS.AVAILABLE]:      { label: 'Vacant Lot',      fill: '#FFFFFF', text: '#2D3748', border: '#C9CFC4', sellable: true  },
  [STATUS.SOLD]:           { label: 'Sold Lots',       fill: '#FAC090', text: '#5A3A1A', border: '#D9A06A', sellable: false },
  [STATUS.WITH_INTERMENT]: { label: 'With Interment',  fill: '#FAC090', text: '#5A3A1A', border: '#D9A06A', sellable: false, mark: true },
  [STATUS.RESERVE_LOT]:    { label: 'Reserve Lots',    fill: '#7F7F7F', text: '#FFFFFF', border: '#5F5F5F', sellable: false },
  [STATUS.NOT_FOR_SALE]:   { label: 'Not For Sale',    fill: '#00B0F0', text: '#04354A', border: '#0090C4', sellable: false },
  [STATUS.DELINQUENT]:     { label: 'Delinquent',      fill: '#FF0000', text: '#FFFFFF', border: '#C00000', sellable: false },
  [STATUS.TREES]:          { label: 'Trees',           fill: '#00B050', text: '#FFFFFF', border: '#008A3E', sellable: false },
  [STATUS.LAMP_POST]:      { label: 'Lamp Post',       fill: '#FFFF00', text: '#5A5A00', border: '#D4D400', sellable: false },
  [STATUS.BLOCK_OFF]:      { label: 'Block-Off',       fill: '#EFEBE3', text: '#8B9EA0', border: '#B7BDB2', sellable: false, pattern: true },
}

// Order used by the map legend + status filter chips.
export const STATUS_ORDER = [
  STATUS.AVAILABLE,
  STATUS.SOLD,
  STATUS.WITH_INTERMENT,
  STATUS.RESERVE_LOT,
  STATUS.NOT_FOR_SALE,
  STATUS.DELINQUENT,
  STATUS.TREES,
  STATUS.LAMP_POST,
  STATUS.BLOCK_OFF,
]

export const ALL_STATUSES = Object.values(STATUS)

export const statusMeta  = (s) => STATUS_META[s] || STATUS_META[STATUS.AVAILABLE]
export const statusLabel = (s) => statusMeta(s).label
export const statusFill  = (s) => statusMeta(s).fill
export const isSellable  = (s) => !!statusMeta(s).sellable