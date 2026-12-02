import { useState, useEffect } from 'react'
import { useUsers, useMemorialQueue, useNotifications, useAdminStaff, useSettings, usePaidPayments, useAllLots, useBlocks, useReservations } from '../hooks'
import { useAdmin } from '../context/AdminContext'
import { USER_STATUS_META, MEMORIAL_STATUS, MEMORIAL_STATUS_META, RESERVATION_STATUS_META } from '../config/adminStatus'
import { STATUS, STATUS_META, statusLabel } from '../config/status'
import { PAYMENT_OPTION_LABEL } from '../config/paymentStatus'
import { formatDate } from '../utils/date'
import { peso } from '../utils/format'
import { plotShort, plotLabel } from '../utils/plot'
import * as api from '../api'
import { downloadCSV } from '../utils/csv'
import {
  useValidation, hasErrors, FieldError, invalidStyle, textError, contactError, onlyPhoneChars,
  passwordError, confirmPasswordError, PASSWORD_RULES,
} from '../utils/validation'
import { USE_REMOTE } from '../api/client'

// "5 min ago" / "3 days ago" for the Last Active column.
function timeAgo(iso) {
  if (!iso) return 'Never'
  const sec = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (sec < 60) return 'Just now'
  const min = sec / 60, hr = min / 60, day = hr / 24
  if (min < 60) return `${Math.floor(min)} min ago`
  if (hr < 24) return `${Math.floor(hr)} hr${Math.floor(hr) === 1 ? '' : 's'} ago`
  if (day < 30) return `${Math.floor(day)} day${Math.floor(day) === 1 ? '' : 's'} ago`
  return formatDate(String(iso).slice(0, 10))
}

export function UsersPage() {
  const { users, loading, reload } = useUsers()
  const { openModal, confirmAction } = useAdmin()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')

  // Refresh every 60s so Online / Last Active stay current.
  useEffect(() => {
    const id = setInterval(reload, 60 * 1000)
    return () => clearInterval(id)
  }, [reload])

  const counts = users.reduce((acc, u) => { acc[u.status] = (acc[u.status] || 0) + 1; return acc }, {})
  const filtered = users.filter((u) =>
    (statusFilter === 'all' || u.status === statusFilter) &&
    (!search || `${u.name} ${u.email}`.toLowerCase().includes(search.toLowerCase()))
  )

  // Deleting a user also deletes everything they own (see api.deleteUser).
  const removeUser = (u) => confirmAction({
    title: 'Delete user account?',
    message: `This permanently deletes ${u.name}'s account and everything linked to it: reservations, installment payments, memorials, and receipt photos. Lots from their pending or confirmed reservations go back to Available, and their payments will no longer count in Reports. This can't be undone.`,
    confirmLabel: 'Delete account',
    successMessage: `${u.name}'s account and data were deleted.`,
    onConfirm: async () => { await api.deleteUser(u.id); reload() },
  })

  return (
    <div>
      <div className="page-header">
        <div><h2>User Management</h2><p>Manage registered users and their plot associations.</p></div>
        <button className="btn btn-primary" onClick={() => openModal('modal-adduser')}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          Add User
        </button>
      </div>
      <div className="filter-bar">
        <input className="filter-input" placeholder="Search by name or email…" value={search} onChange={e => setSearch(e.target.value)} />
        <select className="filter-select" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="all">All statuses ({users.length})</option>
          {Object.entries(USER_STATUS_META).map(([key, meta]) => (
            <option key={key} value={key}>{meta.label} ({counts[key] || 0})</option>
          ))}
        </select>
        <button className="btn btn-outline btn-sm" style={{ marginLeft: 'auto' }}>Export CSV</button>
      </div>
      <div className="card">
        <div className="table-wrap">
          <table>
            <thead><tr><th>User ID</th><th>Full Name</th><th>Email</th><th>Phone</th><th>Plots</th><th>Joined</th><th>Last Active</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {loading && users.length === 0 && (
                <tr><td colSpan={9} style={{ textAlign: 'center', padding: 24, color: 'var(--dgray)' }}>Loading users…</td></tr>
              )}
              {!loading && filtered.length === 0 && (
                <tr><td colSpan={9} style={{ textAlign: 'center', padding: 24, color: 'var(--dgray)' }}>No users match.</td></tr>
              )}
              {filtered.map(u => {
                const meta = USER_STATUS_META[u.status] || USER_STATUS_META.inactive
                return (
                  <tr key={u.id}>
                    <td className="user-id-cell" title={u.id}>{String(u.id).slice(0, 8)}…</td>
                    <td style={{ fontWeight: 600 }}>{u.name}{u.role === 'admin' && <span className="role-chip">Admin</span>}</td>
                    <td>{u.email}</td>
                    <td>{u.phone}</td>
                    <td title={u.plots.map(plotLabel).join(', ')}>{u.plots.length}</td>
                    <td>{formatDate(u.joined)}</td>
                    <td title={u.lastActive ? new Date(u.lastActive).toLocaleString() : ''}>{timeAgo(u.lastActive)}</td>
                    <td><span className={`badge ${meta.badge}`}>{u.status === 'online' && <span className="online-dot" />}{meta.label}</span></td>
                    <td><div className="action-cell">
                      <button className="btn btn-ghost btn-xs" onClick={() => openModal('modal-edituser', u)}>Edit</button>
                      <button className="btn btn-outline btn-xs">View</button>
                      <button
                        className="btn btn-danger btn-xs"
                        onClick={() => removeUser(u)}
                        disabled={u.role === 'admin'}
                        title={u.role === 'admin' ? "Admin accounts can't be deleted here. Change the role to user first." : 'Delete account and all of its data'}
                      >Delete</button>
                    </div></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

// ── Digital Memorials (moderation queue) ──────────────────────────────────────
export function MemorialsPage() {
  const { queue, loading } = useMemorialQueue()
  const { openModal, runAction, confirmAction } = useAdmin()
  const [search, setSearch] = useState('')

  const filtered = queue.filter((m) => !search || m.name.toLowerCase().includes(search.toLowerCase()))
  const setStatus = (m, status) =>
    runAction(() => api.updateMemorialQueueStatus(m.id, status), `${m.name}: ${MEMORIAL_STATUS_META[status].label.toLowerCase()}.`)

  const removeMemorial = (m) => confirmAction({
    title: 'Delete memorial?',
    message: `The memorial for ${m.name} will be removed permanently.`,
    confirmLabel: 'Delete',
    successMessage: 'Memorial deleted.',
    onConfirm: () => api.deleteMemorial(m.id),
  })

  return (
    <div>
      <div className="page-header">
        <div><h2>Digital Memorial Management</h2><p>Review and manage digital memorial entries submitted by users.</p></div>
        <button className="btn btn-primary" onClick={() => openModal('modal-addmemorial')}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          Add Memorial
        </button>
      </div>
      <div className="filter-bar">
        <input className="filter-input" placeholder="Search by name of deceased…" value={search} onChange={e => setSearch(e.target.value)} />
      </div>
      <div className="card">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Name of Deceased</th><th>Submitted By</th><th>Plot</th><th>Birth Date</th><th>Death Date</th><th>Date Submitted</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {!loading && filtered.map(m => (
                <tr key={m.id}>
                  <td style={{ fontWeight: 700 }}>{m.name}</td>
                  <td>{m.submittedBy}</td>
                  <td>{plotShort(m)}</td>
                  <td>{formatDate(m.birth)}</td>
                  <td>{formatDate(m.death)}</td>
                  <td>{formatDate(m.submitted)}</td>
                  <td><span className={`badge ${MEMORIAL_STATUS_META[m.status]?.badge || ''}`}>{MEMORIAL_STATUS_META[m.status]?.label || m.status}</span></td>
                  <td><div className="action-cell">
                    {m.status === MEMORIAL_STATUS.PENDING && <button className="btn btn-ghost btn-xs" onClick={() => setStatus(m, MEMORIAL_STATUS.APPROVED)}>Approve</button>}
                    {m.status === MEMORIAL_STATUS.APPROVED && <button className="btn btn-amber btn-xs" onClick={() => setStatus(m, MEMORIAL_STATUS.FEATURED)}>Feature</button>}
                    {m.status === MEMORIAL_STATUS.FEATURED && <button className="btn btn-outline btn-xs" onClick={() => setStatus(m, MEMORIAL_STATUS.APPROVED)}>Unfeature</button>}
                    <button className="btn btn-ghost btn-xs" onClick={() => openModal('modal-editmemorial', m)}>Edit</button>
                    <button className="btn btn-danger btn-xs" onClick={() => removeMemorial(m)}>Delete</button>
                  </div></td>
                </tr>
              ))}
              {!loading && filtered.length === 0 && (
                <tr><td colSpan={8} style={{ textAlign: 'center', color: 'var(--dgray)', padding: 24 }}>No memorials match this search.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const METHOD_LABEL = { cash: 'Cash', gcash: 'GCash' }

function downloadCsv(filename, rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const csv = rows.map((r) => r.map(esc).join(',')).join('\r\n')
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = filename
  document.body.appendChild(a); a.click(); a.remove()
  URL.revokeObjectURL(url)
}

// ── Reports & Analytics ────────────────────────────────────────────────────────
// The reports the park office asked for, as switchable tabs:
//   • Lot Status Report  — every lot with its status, filterable per block /
//     status / class / name → "available, occupied and reserved lots per block"
//   • Occupancy by Block — per-block counts of vacant / occupied / reserved
//   • Interments         — burial records (who is interred where)
//   • Reservations       — reservation activity with a date-range filter
//   • Income & Payments  — monthly income + the paid-payments ledger
// Every tab has its own dynamic filters and CSV export; Print / PDF prints the
// active report.
const REPORT_TABS = [
  { id: 'inventory',    label: 'Lot Status Report',  blurb: 'Available, occupied, and reserved lots in each block — filter by block, status, and class.' },
  { id: 'occupancy',    label: 'Occupancy by Block', blurb: 'Per-block breakdown of vacant, occupied, and reserved lots.' },
  { id: 'interments',   label: 'Interments',         blurb: 'Burial records: who is interred in which lot.' },
  { id: 'reservations', label: 'Reservations',       blurb: 'Reservation activity filterable by block, status, and date range.' },
  { id: 'income',       label: 'Income & Payments',  blurb: 'Monthly income and the list of paid payments.' },
]

// "Occupied" = the lot is taken (sold, or already has a burial).
const OCCUPIED_STATUSES = new Set([STATUS.SOLD, STATUS.WITH_INTERMENT])

function LotStatusBadge({ status }) {
  const meta = STATUS_META[status]
  if (!meta) return <span>—</span>
  return (
    <span className="rp-lot-status" style={{ background: meta.fill, color: meta.text, borderColor: meta.border }}>
      {statusLabel(status)}
    </span>
  )
}

// Print-only report letterhead: park name, report title, generation time and
// the filters that produced the report. Hidden on screen, shown by @media print.
function PrintHeader({ title, filters = [] }) {
  const [generated] = useState(() =>
    new Date().toLocaleString('en-PH', { dateStyle: 'long', timeStyle: 'short' }))
  return (
    <div className="print-header">
      <div className="ph-top">
        <div>
          <p className="ph-park">Calbayog Memorial Park</p>
          <p className="ph-sub">Calbayog City, Samar · Grave Lot Reservation — Admin Reports</p>
        </div>
        <div className="ph-right">
          <p className="ph-sub">Generated: {generated}</p>
          <p className="ph-sub">{filters.length ? 'Filtered report' : 'Full report'}</p>
        </div>
      </div>
      <p className="ph-title">{title}</p>
      {filters.length > 0 && <p className="ph-filters">{filters.join(' · ')}</p>}
      <hr className="ph-rule" />
    </div>
  )
}

// Print-only signature block at the end of the report.
function PrintFooter() {
  return (
    <div className="print-footer">
      <p className="ph-cert">— End of report —</p>
      <div className="ph-sign-row">
        {['Prepared by', 'Checked / Verified by', 'Noted by'].map((role) => (
          <div className="ph-sign" key={role}>
            <div className="ph-line" />
            <span>{role}</span>
            <small>Signature over printed name / Date</small>
          </div>
        ))}
      </div>
    </div>
  )
}

function ReportLoading({ loading }) {
  return loading ? <p className="rp-muted">Loading report data…</p> : null
}

export function ReportsPage() {
  const [tab, setTab] = useState('inventory')
  const active = REPORT_TABS.find((t) => t.id === tab)
  return (
    <div className="reports-page">
      <div className="page-header">
        <div><h2>Reports & Analytics</h2><p>{active.blurb}</p></div>
        <div className="no-print" style={{ display: 'flex', gap: 10 }}>
          <button className="btn btn-ghost" onClick={() => window.print()}>Print / PDF</button>
        </div>
      </div>

      <div className="pay-tabs no-print" role="tablist">
        {REPORT_TABS.map((t) => (
          <button key={t.id} className={`pay-tab${tab === t.id ? ' active' : ''}`} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'inventory'    && <LotStatusReport />}
      {tab === 'occupancy'    && <OccupancyReport />}
      {tab === 'interments'   && <IntermentReport />}
      {tab === 'reservations' && <ReservationsReport />}
      {tab === 'income'       && <IncomeReport />}
    </div>
  )
}

// ── Lot Status Report ─────────────────────────────────────────────────────────
// The detailed per-lot inventory: every lot in the park with its status, so the
// office can answer "which lots are available / occupied / reserved" per block.
function LotStatusReport() {
  const { blocks } = useBlocks()
  const { lots, loading, error, reload } = useAllLots()
  const [blockId, setBlockId] = useState('all')
  const [status, setStatus] = useState('all')
  const [cls, setCls] = useState('all')
  const [query, setQuery] = useState('')

  const nameOf = (id) => blocks.find((b) => b.id === id)?.name || id
  const statuses = [...new Set(lots.map((l) => l.status))]
    .sort((a, b) => (statusLabel(a) || '').localeCompare(statusLabel(b) || ''))
  const classes = [...new Set(lots.map((l) => l.classification).filter(Boolean))].sort()

  const q = query.trim().toLowerCase()
  const rows = lots.filter((l) =>
    (blockId === 'all' || l.blockId === blockId) &&
    (status === 'all' || l.status === status) &&
    (cls === 'all' || l.classification === cls) &&
    (!q ||
      String(l.lotNo ?? '').includes(q) ||
      nameOf(l.blockId).toLowerCase().includes(q) ||
      (l.deceasedNames || []).join(' ').toLowerCase().includes(q))
  )

  const vacant   = rows.filter((l) => l.status === STATUS.AVAILABLE).length
  const occupied = rows.filter((l) => OCCUPIED_STATUSES.has(l.status)).length
  const reserved = rows.filter((l) => l.status === STATUS.RESERVE_LOT).length

  const exportCsv = () => downloadCSV(
    `gravelocator-lot-status-${blockId}-${status}.csv`,
    rows,
    [
      ['Block', (l) => nameOf(l.blockId)],
      ['Lot No.', (l) => l.lotNo ?? '—'],
      ['Class', (l) => l.classification],
      ['Status', (l) => statusLabel(l.status)],
      ['Interments', (l) => l.intermentCount || 0],
      ['Interred', (l) => (l.deceasedNames || []).join('; ')],
    ],
  )

  return (
    <>
      <div className="card no-print rp-filters">
        <label>Block
          <select className="filter-select" value={blockId} onChange={(e) => setBlockId(e.target.value)}>
            <option value="all">All blocks</option>
            {blocks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <label>Lot status
          <select className="filter-select" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">All statuses</option>
            {statuses.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
          </select>
        </label>
        <label>Class
          <select className="filter-select" value={cls} onChange={(e) => setCls(e.target.value)}>
            <option value="all">All classes</option>
            {classes.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <input className="filter-input" placeholder="Search lot no., block, or interred name…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="btn btn-ghost btn-sm" onClick={reload}>Refresh</button>
        <button className="btn btn-primary btn-sm" onClick={exportCsv} disabled={!rows.length}>Export CSV</button>
      </div>

      {error && <div className="card rp-alert rp-alert-err">Could not load lots: {error.message}</div>}

      <PrintHeader
        title={`Lot Status Report — ${blockId === 'all' ? 'All Blocks' : nameOf(blockId)}`}
        filters={[
          `Block: ${blockId === 'all' ? 'All' : nameOf(blockId)}`,
          `Status: ${status === 'all' ? 'All' : statusLabel(status)}`,
          `Class: ${cls === 'all' ? 'All' : cls}`,
          ...(q ? [`Search: "${query}"`] : []),
        ]}
      />

      <div className="rp-stats">
        <div className="card rp-stat"><span>Matching lots</span><b>{rows.length}</b></div>
        <div className="card rp-stat"><span>Vacant</span><b>{vacant}</b></div>
        <div className="card rp-stat"><span>Occupied (sold / interred)</span><b>{occupied}</b></div>
        <div className="card rp-stat"><span>Reserved</span><b>{reserved}</b></div>
      </div>

      <div className="card" style={{ marginTop: 18 }}>
        <div className="flex justify-between items-center mb-16">
          <p className="chart-title" style={{ marginBottom: 0 }}>
            Lot Status Report{blockId === 'all' ? ' · All Blocks' : ` · ${nameOf(blockId)}`}
          </p>
          <span className="rp-total">{rows.length} lot{rows.length === 1 ? '' : 's'}</span>
        </div>
        <ReportLoading loading={loading} />
        <div className="table-wrap">
          <table>
            <thead><tr><th>Block</th><th>Lot No.</th><th>Class</th><th>Status</th><th style={{ textAlign: 'right' }}>Interments</th><th>Interred</th></tr></thead>
            <tbody>
              {!loading && rows.length === 0 && (
                <tr><td colSpan={6} className="rp-muted" style={{ textAlign: 'center', padding: 24 }}>No lots match these filters.</td></tr>
              )}
              {rows.map((l) => (
                <tr key={l.id}>
                  <td>{nameOf(l.blockId)}</td>
                  <td style={{ fontWeight: 700 }}>{l.lotNo ?? '—'}</td>
                  <td>{l.classification}</td>
                  <td><LotStatusBadge status={l.status} /></td>
                  <td style={{ textAlign: 'right' }}>{l.intermentCount || 0}</td>
                  <td className="rp-muted">{(l.deceasedNames || []).join(', ') || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <PrintFooter />
    </>
  )
}

// ── Occupancy by Block ─────────────────────────────────────────────────────────
// Per-block counts of vacant / occupied / reserved lots plus the statuses the
// office tracks (not-for-sale, delinquent, map furniture).
function OccupancyReport() {
  const { blocks } = useBlocks()
  const { lots, loading, error, reload } = useAllLots()

  const groups = blocks.map((b) => {
    const bl = lots.filter((l) => l.blockId === b.id)
    const by = (s) => bl.filter((l) => l.status === s).length
    const vacant = by(STATUS.AVAILABLE)
    const sold = by(STATUS.SOLD)
    const inter = by(STATUS.WITH_INTERMENT)
    const reserved = by(STATUS.RESERVE_LOT)
    const nfs = by(STATUS.NOT_FOR_SALE)
    const delinquent = by(STATUS.DELINQUENT)
    const other = bl.length - vacant - sold - inter - reserved - nfs - delinquent
    const occupied = sold + inter
    return {
      blockId: b.id, name: b.name, lawnName: b.lawnName,
      total: bl.length, vacant, sold, inter, occupied, reserved, nfs, delinquent, other,
      rate: bl.length ? occupied / bl.length : 0,
    }
  }).filter((g) => g.total > 0)

  const sum = (k) => groups.reduce((s, g) => s + g[k], 0)
  const totals = {
    total: sum('total'), vacant: sum('vacant'), occupied: sum('occupied'),
    reserved: sum('reserved'), nfs: sum('nfs'), delinquent: sum('delinquent'), other: sum('other'),
  }

  const exportCsv = () => downloadCSV('gravelocator-occupancy-by-block.csv', groups, [
    ['Block', (g) => g.name],
    ['Lawn', (g) => g.lawnName || ''],
    ['Total Lots', (g) => g.total],
    ['Vacant', (g) => g.vacant],
    ['Occupied', (g) => g.occupied],
    ['  · Sold', (g) => g.sold],
    ['  · With Interment', (g) => g.inter],
    ['Reserved', (g) => g.reserved],
    ['Not For Sale', (g) => g.nfs],
    ['Delinquent', (g) => g.delinquent],
    ['Other (trees/lamp/block-off)', (g) => g.other],
    ['Occupancy Rate', (g) => `${Math.round(g.rate * 100)}%`],
  ])

  return (
    <>
      <div className="card no-print rp-filters">
        <p className="rp-muted" style={{ margin: 0, alignSelf: 'center' }}>
          Vacant = for sale · Occupied = sold or has a burial · Reserved = held by the office.
        </p>
        <button className="btn btn-ghost btn-sm" onClick={reload}>Refresh</button>
        <button className="btn btn-primary btn-sm" onClick={exportCsv} disabled={!groups.length}>Export CSV</button>
      </div>

      {error && <div className="card rp-alert rp-alert-err">Could not load lots: {error.message}</div>}

      <PrintHeader
        title="Lot Occupancy Report — All Blocks"
        filters={['Scope: All blocks', 'Occupied = Sold + With Interment', 'Reserved = held by the office']}
      />

      <div className="rp-stats">
        <div className="card rp-stat"><span>Total digitized lots</span><b>{totals.total}</b></div>
        <div className="card rp-stat"><span>Vacant</span><b>{totals.vacant}</b></div>
        <div className="card rp-stat"><span>Occupied</span><b>{totals.occupied}</b></div>
        <div className="card rp-stat"><span>Reserved</span><b>{totals.reserved}</b></div>
      </div>

      <div className="card" style={{ marginTop: 18 }}>
        <p className="chart-title">Occupancy Rate by Block</p>
        <ReportLoading loading={loading} />
        <div className="progress-bar-list">
          {groups.map((g) => (
            <div key={g.blockId} className="progress-item">
              <div className="progress-label"><span>{g.name}</span><span style={{ fontWeight: 700, color: 'var(--sage)' }}>{Math.round(g.rate * 100)}% occupied</span></div>
              <div className="progress-track"><div className="progress-fill" style={{ width: `${Math.round(g.rate * 100)}%` }}/></div>
            </div>
          ))}
        </div>
      </div>

      <div className="card" style={{ marginTop: 18 }}>
        <p className="chart-title">Lot Counts per Block</p>
        <div className="table-wrap">
          <table>
            <thead><tr>
              <th>Block</th><th style={{ textAlign: 'right' }}>Total</th><th style={{ textAlign: 'right' }}>Vacant</th>
              <th style={{ textAlign: 'right' }}>Occupied</th><th style={{ textAlign: 'right' }}>Reserved</th>
              <th style={{ textAlign: 'right' }}>Not For Sale</th><th style={{ textAlign: 'right' }}>Delinquent</th>
              <th style={{ textAlign: 'right' }}>Other</th><th style={{ textAlign: 'right' }}>Occupancy</th>
            </tr></thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.blockId}>
                  <td style={{ fontWeight: 600 }}>{g.name}</td>
                  <td style={{ textAlign: 'right' }}>{g.total}</td>
                  <td style={{ textAlign: 'right' }}>{g.vacant}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{g.occupied}</td>
                  <td style={{ textAlign: 'right' }}>{g.reserved}</td>
                  <td style={{ textAlign: 'right' }}>{g.nfs}</td>
                  <td style={{ textAlign: 'right' }}>{g.delinquent}</td>
                  <td style={{ textAlign: 'right' }}>{g.other}</td>
                  <td style={{ textAlign: 'right' }}>{Math.round(g.rate * 100)}%</td>
                </tr>
              ))}
            </tbody>
            {groups.length > 0 && (
              <tfoot><tr>
                <td style={{ fontWeight: 700 }}>All blocks</td>
                <td style={{ textAlign: 'right', fontWeight: 700 }}>{totals.total}</td>
                <td style={{ textAlign: 'right', fontWeight: 700 }}>{totals.vacant}</td>
                <td style={{ textAlign: 'right', fontWeight: 700 }}>{totals.occupied}</td>
                <td style={{ textAlign: 'right', fontWeight: 700 }}>{totals.reserved}</td>
                <td style={{ textAlign: 'right', fontWeight: 700 }}>{totals.nfs}</td>
                <td style={{ textAlign: 'right', fontWeight: 700 }}>{totals.delinquent}</td>
                <td style={{ textAlign: 'right', fontWeight: 700 }}>{totals.other}</td>
                <td style={{ textAlign: 'right', fontWeight: 700 }}>{totals.total ? Math.round((totals.occupied / totals.total) * 100) : 0}%</td>
              </tr></tfoot>
            )}
          </table>
        </div>
      </div>

      <PrintFooter />
    </>
  )
}

// ── Interments ────────────────────────────────────────────────────────────────
// Burial records pulled from the lots: which lots have interments, how many
// burials each holds, and the recorded names of the deceased.
function IntermentReport() {
  const { blocks } = useBlocks()
  const { lots, loading, error, reload } = useAllLots()
  const [blockId, setBlockId] = useState('all')
  const [query, setQuery] = useState('')

  const nameOf = (id) => blocks.find((b) => b.id === id)?.name || id
  const burialLots = lots.filter((l) =>
    l.status === STATUS.WITH_INTERMENT || (l.intermentCount || 0) > 0 || (l.deceasedNames || []).length > 0)

  const q = query.trim().toLowerCase()
  const rows = burialLots.filter((l) =>
    (blockId === 'all' || l.blockId === blockId) &&
    (!q ||
      String(l.lotNo ?? '').includes(q) ||
      (l.deceasedNames || []).join(' ').toLowerCase().includes(q))
  )
  const totalBurials = rows.reduce((s, l) => s + Math.max(l.intermentCount || 0, (l.deceasedNames || []).length), 0)
  const blocksCovered = new Set(rows.map((l) => l.blockId)).size

  const exportCsv = () => downloadCSV(`gravelocator-interments-${blockId}.csv`, rows, [
    ['Block', (l) => nameOf(l.blockId)],
    ['Lot No.', (l) => l.lotNo ?? '—'],
    ['Interred', (l) => (l.deceasedNames || []).join('; ')],
    ['Burials', (l) => Math.max(l.intermentCount || 0, (l.deceasedNames || []).length)],
  ])

  return (
    <>
      <div className="card no-print rp-filters">
        <label>Block
          <select className="filter-select" value={blockId} onChange={(e) => setBlockId(e.target.value)}>
            <option value="all">All blocks</option>
            {blocks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <input className="filter-input" placeholder="Search lot no. or name of deceased…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="btn btn-ghost btn-sm" onClick={reload}>Refresh</button>
        <button className="btn btn-primary btn-sm" onClick={exportCsv} disabled={!rows.length}>Export CSV</button>
      </div>

      {error && <div className="card rp-alert rp-alert-err">Could not load lots: {error.message}</div>}

      <PrintHeader
        title={`Interment Report — ${blockId === 'all' ? 'All Blocks' : nameOf(blockId)}`}
        filters={[
          `Block: ${blockId === 'all' ? 'All' : nameOf(blockId)}`,
          ...(q ? [`Search: "${query}"`] : []),
        ]}
      />

      <div className="rp-stats">
        <div className="card rp-stat"><span>Lots with interment</span><b>{rows.length}</b></div>
        <div className="card rp-stat"><span>Total burials</span><b>{totalBurials}</b></div>
        <div className="card rp-stat"><span>Blocks covered</span><b>{blocksCovered}</b></div>
      </div>

      <div className="card" style={{ marginTop: 18 }}>
        <div className="flex justify-between items-center mb-16">
          <p className="chart-title" style={{ marginBottom: 0 }}>
            Interment Report{blockId === 'all' ? ' · All Blocks' : ` · ${nameOf(blockId)}`}
          </p>
          <span className="rp-total">{rows.length} lot{rows.length === 1 ? '' : 's'} · <b>{totalBurials} burials</b></span>
        </div>
        <ReportLoading loading={loading} />
        <div className="table-wrap">
          <table>
            <thead><tr><th>Block</th><th>Lot No.</th><th>Interred</th><th style={{ textAlign: 'right' }}>Burials</th></tr></thead>
            <tbody>
              {!loading && rows.length === 0 && (
                <tr><td colSpan={4} className="rp-muted" style={{ textAlign: 'center', padding: 24 }}>No interments match these filters.</td></tr>
              )}
              {rows.map((l) => (
                <tr key={l.id}>
                  <td>{nameOf(l.blockId)}</td>
                  <td style={{ fontWeight: 700 }}>{l.lotNo ?? '—'}</td>
                  <td>{(l.deceasedNames || []).join(', ') || '—'}</td>
                  <td style={{ textAlign: 'right' }}>{Math.max(l.intermentCount || 0, (l.deceasedNames || []).length)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <PrintFooter />
    </>
  )
}

// ── Reservations ──────────────────────────────────────────────────────────────
// Reservation activity: who reserved which plot, its status, and when —
// filterable by block, status, and a from/to date range.
function ReservationsReport() {
  const { blocks } = useBlocks()
  const { reservations, loading, error, reload } = useReservations()
  const [blockId, setBlockId] = useState('all')
  const [status, setStatus] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [query, setQuery] = useState('')

  const dateOf = (r) => String(r.reservationDate || r.createdAt || '').slice(0, 10)
  const q = query.trim().toLowerCase()
  const rows = reservations.filter((r) =>
    (blockId === 'all' || r.blockId === blockId) &&
    (status === 'all' || r.status === status) &&
    (!from || dateOf(r) >= from) &&
    (!to || dateOf(r) <= to) &&
    (!q || `${r.applicantName} ${r.blockName} ${r.lotNo}`.toLowerCase().includes(q))
  )
  const countOf = (s) => rows.filter((r) => r.status === s).length
  const valueTotal = rows
    .filter((r) => ['confirmed', 'completed'].includes(r.status))
    .reduce((s, r) => s + (Number(r.price) || 0), 0)

  const exportCsv = () => downloadCSV('gravelocator-reservations.csv', rows, [
    ['Date', dateOf],
    ['Applicant', (r) => r.applicantName],
    ['Block', (r) => r.blockName],
    ['Lot No.', (r) => r.lotNo],
    ['Status', (r) => RESERVATION_STATUS_META[r.status]?.label || r.status],
    ['Payment Option', (r) => PAYMENT_OPTION_LABEL[r.paymentOption] || r.paymentOption || ''],
    ['Price (PHP)', (r) => r.price ?? ''],
  ])

  return (
    <>
      <div className="card no-print rp-filters">
        <label>Block
          <select className="filter-select" value={blockId} onChange={(e) => setBlockId(e.target.value)}>
            <option value="all">All blocks</option>
            {blocks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <label>Status
          <select className="filter-select" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">All statuses</option>
            {Object.entries(RESERVATION_STATUS_META).map(([key, meta]) => (
              <option key={key} value={key}>{meta.label}</option>
            ))}
          </select>
        </label>
        <label>From
          <input type="date" className="filter-input" style={{ flex: 'none', minWidth: 0 }} value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>To
          <input type="date" className="filter-input" style={{ flex: 'none', minWidth: 0 }} value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <input className="filter-input" placeholder="Search applicant or plot…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="btn btn-ghost btn-sm" onClick={reload}>Refresh</button>
        <button className="btn btn-primary btn-sm" onClick={exportCsv} disabled={!rows.length}>Export CSV</button>
      </div>

      {error && <div className="card rp-alert rp-alert-err">Could not load reservations: {error.message}</div>}

      <PrintHeader
        title="Reservations Report"
        filters={[
          `Block: ${blockId === 'all' ? 'All' : (blocks.find((b) => b.id === blockId)?.name || blockId)}`,
          `Status: ${status === 'all' ? 'All' : (RESERVATION_STATUS_META[status]?.label || status)}`,
          ...(from || to ? [`Period: ${from || '…'} to ${to || '…'}`] : []),
          ...(q ? [`Search: "${query}"`] : []),
        ]}
      />

      <div className="rp-stats">
        <div className="card rp-stat"><span>Reservations</span><b>{rows.length}</b></div>
        <div className="card rp-stat"><span>Pending</span><b>{countOf('pending')}</b></div>
        <div className="card rp-stat"><span>Confirmed</span><b>{countOf('confirmed')}</b></div>
        <div className="card rp-stat"><span>Confirmed value</span><b>{peso(valueTotal)}</b></div>
      </div>

      <div className="card" style={{ marginTop: 18 }}>
        <div className="flex justify-between items-center mb-16">
          <p className="chart-title" style={{ marginBottom: 0 }}>
            Reservations Report{from || to ? ` · ${from || '…'} to ${to || '…'}` : ''}
          </p>
          <span className="rp-total">{rows.length} reservation{rows.length === 1 ? '' : 's'}</span>
        </div>
        <ReportLoading loading={loading} />
        <div className="table-wrap">
          <table>
            <thead><tr><th>Date</th><th>Applicant</th><th>Plot</th><th>Payment</th><th>Status</th><th style={{ textAlign: 'right' }}>Price</th></tr></thead>
            <tbody>
              {!loading && rows.length === 0 && (
                <tr><td colSpan={6} className="rp-muted" style={{ textAlign: 'center', padding: 24 }}>No reservations match these filters.</td></tr>
              )}
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>{formatDate(dateOf(r))}</td>
                  <td style={{ fontWeight: 600 }}>{r.applicantName}</td>
                  <td>{r.blockName}{r.lotNo != null ? ` · Lot ${r.lotNo}` : ''}</td>
                  <td>{PAYMENT_OPTION_LABEL[r.paymentOption] || r.paymentOption || '—'}</td>
                  <td><span className={`badge ${RESERVATION_STATUS_META[r.status]?.badge || ''}`}>{RESERVATION_STATUS_META[r.status]?.label || r.status}</span></td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{r.price != null ? peso(r.price) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <PrintFooter />
    </>
  )
}

// ── Income & Payments ──────────────────────────────────────────────────────────
// Monthly income (from paid payments) + the paid-payments ledger.
// "Export CSV" opens in Excel; "Print / PDF" uses the browser's print dialog.
function IncomeReport() {
  const { payments, warnings, loading, error, reload } = usePaidPayments()

  const now = new Date()
  const thisYear = now.getFullYear()
  const [year, setYear] = useState(thisYear)
  const [month, setMonth] = useState('all') // 'all' | 0..11
  const [query, setQuery] = useState('')

  // Years that have payments (always include the current year).
  const years = [...new Set([thisYear, ...payments.map((p) => Number(p.date.slice(0, 4)))])]
    .filter(Boolean).sort((a, b) => b - a)

  const yearPayments = payments.filter((p) => Number(p.date.slice(0, 4)) === year)

  // Monthly income for the selected year.
  const monthly = MONTHS.map((label, i) => {
    const items = yearPayments.filter((p) => Number(p.date.slice(5, 7)) === i + 1)
    return { label, i, total: items.reduce((s, p) => s + p.amount, 0), count: items.length }
  })
  const maxMonth = Math.max(1, ...monthly.map((m) => m.total))
  const yearTotal = monthly.reduce((s, m) => s + m.total, 0)
  const thisMonthTotal = year === thisYear ? monthly[now.getMonth()].total : 0
  const activeMonths = monthly.filter((m) => m.total > 0).length
  const avgMonth = activeMonths ? yearTotal / activeMonths : 0

  // Paid payments table (year + month + search).
  const q = query.trim().toLowerCase()
  const rows = yearPayments
    .filter((p) => month === 'all' || Number(p.date.slice(5, 7)) === month + 1)
    .filter((p) => !q || `${p.payer} ${p.plot} ${p.type} ${p.method}`.toLowerCase().includes(q))
  const rowsTotal = rows.reduce((s, p) => s + p.amount, 0)

  const exportCsv = () => {
    const period = month === 'all' ? `${year}` : `${MONTHS[month]}-${year}`
    downloadCsv(`gravelocator-paid-payments-${period}.csv`, [
      ['Date', 'Payer', 'Plot', 'Type', 'Method', 'Amount (PHP)'],
      ...rows.map((p) => [p.date, p.payer, p.plot, p.type, METHOD_LABEL[p.method] || p.method, p.amount]),
      [],
      ['', '', '', '', 'Total', rowsTotal],
      [],
      ['Monthly income', year],
      ...monthly.map((m) => [m.label, m.total]),
      ['Year total', yearTotal],
    ])
  }

  return (
    <>
      <div className="card no-print rp-filters">
        <label>Year
          <select className="filter-select" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        <label>Month
          <select className="filter-select" value={month} onChange={(e) => setMonth(e.target.value === 'all' ? 'all' : Number(e.target.value))}>
            <option value="all">All months</option>
            {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
          </select>
        </label>
        <input className="filter-input" placeholder="Search payer, plot, type…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="btn btn-ghost btn-sm" onClick={reload}>Refresh</button>
        <button className="btn btn-primary btn-sm" onClick={exportCsv} disabled={!rows.length}>Export CSV</button>
      </div>

      {error && <div className="card rp-alert rp-alert-err">Could not load payments: {error.message}</div>}
      {warnings.map((w) => <div key={w} className="card rp-alert">{w}</div>)}

      <PrintHeader
        title={`Income & Payments Report — ${month === 'all' ? year : `${MONTHS[month]} ${year}`}`}
        filters={[
          `Year: ${year}`,
          `Month: ${month === 'all' ? 'All' : MONTHS[month]}`,
          ...(q ? [`Search: "${query}"`] : []),
        ]}
      />

      <div className="rp-stats">
        <div className="card rp-stat"><span>Total income · {year}</span><b>{peso(yearTotal)}</b></div>
        <div className="card rp-stat"><span>This month</span><b>{year === thisYear ? peso(thisMonthTotal) : '—'}</b></div>
        <div className="card rp-stat"><span>Paid payments · {year}</span><b>{yearPayments.length}</b></div>
        <div className="card rp-stat"><span>Average / active month</span><b>{peso(Math.round(avgMonth))}</b></div>
      </div>

      {/* Monthly income chart */}
      <div className="card" style={{ marginTop: 18 }}>
        <p className="chart-title">Monthly Income · {year}</p>
        {loading ? <p className="rp-muted">Loading payments…</p> : (
          <div className="rp-chart" role="img" aria-label={`Monthly income for ${year}`}>
            {monthly.map((m) => (
              <button
                key={m.label}
                type="button"
                className={`rp-bar-col${month === m.i ? ' active' : ''}`}
                onClick={() => setMonth(month === m.i ? 'all' : m.i)}
                title={`${m.label} ${year}: ${peso(m.total)} (${m.count} payment${m.count === 1 ? '' : 's'})`}
              >
                <span className="rp-bar-val">{m.total ? peso(m.total) : ''}</span>
                <span className="rp-bar-track"><span className="rp-bar" style={{ height: `${(m.total / maxMonth) * 100}%` }} /></span>
                <span className="rp-bar-label">{m.label}</span>
              </button>
            ))}
          </div>
        )}
        <p className="rp-muted" style={{ marginTop: 8 }}>Tap a month to filter the paid payments list.</p>
      </div>

      {/* Paid payments */}
      <div className="card" style={{ marginTop: 18 }}>
        <div className="flex justify-between items-center mb-16">
          <p className="chart-title" style={{ marginBottom: 0 }}>
            Paid Payments · {month === 'all' ? year : `${MONTHS[month]} ${year}`}
          </p>
          <span className="rp-total">{rows.length} payment{rows.length === 1 ? '' : 's'} · <b>{peso(rowsTotal)}</b></span>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Date</th><th>Payer</th><th>Plot</th><th>Type</th><th>Method</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
            <tbody>
              {!loading && rows.length === 0 && (
                <tr><td colSpan={6} className="rp-muted" style={{ textAlign: 'center', padding: 24 }}>No paid payments for this period.</td></tr>
              )}
              {rows.map((p) => (
                <tr key={p.id}>
                  <td>{formatDate(p.date)}</td>
                  <td>{p.payer}</td>
                  <td>{p.plot}</td>
                  <td>{p.type}</td>
                  <td><span className={`badge rp-method rp-method-${p.method === 'gcash' ? 'gcash' : 'cash'}`}>{METHOD_LABEL[p.method] || p.method}</span></td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{peso(p.amount)}</td>
                </tr>
              ))}
            </tbody>
            {rows.length > 0 && (
              <tfoot><tr><td colSpan={5} style={{ textAlign: 'right', fontWeight: 700 }}>Total</td><td style={{ textAlign: 'right', fontWeight: 700 }}>{peso(rowsTotal)}</td></tr></tfoot>
            )}
          </table>
        </div>
      </div>

      <PrintFooter />
    </>
  )
}

// ── Notifications ──────────────────────────────────────────────────────────────
export function NotificationsPage() {
  const { sent, stats, alerts, loading } = useNotifications()
  const { openModal, runAction, notify } = useAdmin()
  const [recipients, setRecipients] = useState('All Users')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [scheduling, setScheduling] = useState(false)
  const [scheduleAt, setScheduleAt] = useState('')

  const draft = () => ({ title: subject || 'Announcement', body: message, recipients })

  const send = async (scheduledFor) => {
    if (!message.trim()) return
    setSending(true)
    const ok = await runAction(
      () => api.sendNotification({ ...draft(), ...(scheduledFor ? { scheduledFor } : {}) }),
      scheduledFor ? `Scheduled for ${new Date(scheduledFor).toLocaleString()}.` : 'Notification sent.',
    )
    setSending(false)
    if (ok) { setSubject(''); setMessage(''); setScheduling(false); setScheduleAt('') }
  }

  const confirmSchedule = () => {
    if (!scheduleAt) { notify('Pick a date and time first.', 'error'); return }
    if (new Date(scheduleAt) <= new Date()) { notify('Choose a time in the future.', 'error'); return }
    send(new Date(scheduleAt).toISOString())
  }

  return (
    <div>
      <div className="page-header">
        <div><h2>Notifications & Alerts</h2><p>Send bulk notifications and review system alerts.</p></div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 380px', gap: 18 }}>
        <div>
          <div className="notif-compose">
            <h3>Compose Notification</h3>
            <div className="modal-row" style={{ marginBottom: 14 }}>
              <div className="modal-field">
                <label>Recipients</label>
                <select className="filter-select" style={{ width: '100%' }} value={recipients} onChange={e => setRecipients(e.target.value)}><option>All Users</option><option>Users with Plots</option><option>Specific User</option></select>
              </div>
              <div className="modal-field">
                <label>Subject</label>
                <input className="filter-input" style={{ width: '100%' }} placeholder="Notification subject…" maxLength={100} value={subject} onChange={e => setSubject(e.target.value)} />
              </div>
            </div>
            <div className="modal-field">
              <label>Message</label>
              <textarea className="filter-input" style={{ width: '100%', minHeight: 100, resize: 'vertical' }} placeholder="Write your notification message here…" maxLength={1000} value={message} onChange={e => setMessage(e.target.value)} />
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
              <button className="btn btn-primary" onClick={() => send()} disabled={sending || !message.trim()}>{sending ? 'Sending…' : 'Send Now'}</button>
              <button className="btn btn-ghost" onClick={() => setScheduling((v) => !v)} disabled={sending || !message.trim()}>Schedule</button>
              <button className="btn btn-outline" onClick={() => openModal('modal-notif-preview', draft())}>Preview</button>
            </div>
            {scheduling && (
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 12, flexWrap: 'wrap' }}>
                <input type="datetime-local" className="filter-input" value={scheduleAt} onChange={e => setScheduleAt(e.target.value)} />
                <button className="btn btn-primary btn-sm" onClick={confirmSchedule} disabled={sending}>Confirm Schedule</button>
                <button className="btn btn-outline btn-sm" onClick={() => setScheduling(false)}>Cancel</button>
              </div>
            )}
          </div>

          <div className="card">
            <div className="flex justify-between items-center mb-16">
              <p className="chart-title" style={{ marginBottom: 0 }}>Sent Notifications</p>
            </div>
            <div>
              {!loading && sent.map((n) => (
                <div key={n.id} className="notif-list-item">
                  <div className={`notif-dot ${n.unread ? 'unread' : 'read'}`}/>
                  <div style={{ flex: 1 }}>
                    <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--charcoal)' }}>{n.title}</p>
                    <p style={{ fontSize: 12, color: 'var(--dgray)', marginTop: 2 }}>{n.body}</p>
                  </div>
                  <span style={{ fontSize: 11, color: 'var(--dgray)', flexShrink: 0, textAlign: 'right' }}>
                    {n.scheduledFor ? `Scheduled ${new Date(n.scheduledFor).toLocaleString()}` : new Date(n.sentAt).toLocaleDateString()}
                    {n.recipients && <><br />{n.recipients}</>}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="card">
            <p className="chart-title">Notification Stats</p>
            {stats && [
              ['Sent Today', stats.sentToday],
              ['This Week', stats.sentThisWeek],
              ['Total Users Reached', stats.usersReached],
              ['Open Rate', `${Math.round(stats.openRate * 100)}%`],
            ].map(([l, v]) => (
              <div key={l} className="detail-row">
                <span className="detail-label">{l}</span>
                <span style={{ fontWeight: 700, color: 'var(--charcoal)' }}>{v}</span>
              </div>
            ))}
          </div>
          <div className="card">
            <p className="chart-title">System Alerts</p>
            {alerts.map((a) => {
              const color = a.level === 'urgent' ? '#DC2626' : a.level === 'warning' ? '#B45309' : '#16A34A'
              return (
                <div key={a.id} style={{ display: 'flex', gap: 10, padding: '10px 0', borderBottom: '1px solid var(--lgray)', alignItems: 'flex-start' }}>
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: color, marginTop: 5, flexShrink: 0 }}/>
                  <p style={{ fontSize: 13, color: 'var(--charcoal)' }}>{a.message}</p>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Change Password (signed-in admin) ────────────────────────────────────────
function ChangePasswordCard() {
  const { runAction } = useAdmin()
  const empty = { current: '', next: '', confirm: '' }
  const [pw, setPw] = useState(empty)
  const [showPw, setShowPw] = useState(false)
  const [saving, setSaving] = useState(false)
  const { touch, reset, setTried, shown } = useValidation()

  const set = (k) => (e) => {
    const value = e.target.value
    setPw((p) => ({ ...p, [k]: value }))
  }
  const errors = {
    current: pw.current ? '' : 'Enter your current password.',
    next: passwordError(pw.next) || (pw.next && pw.next === pw.current ? 'New password must be different from the current one.' : ''),
    confirm: confirmPasswordError(pw.next, pw.confirm),
  }
  const err = shown(errors)

  const submit = async () => {
    setTried(true)
    if (hasErrors(errors)) return
    setSaving(true)
    const ok = await runAction(() => api.changeOwnPassword(pw.current, pw.next), 'Password changed.')
    setSaving(false)
    if (ok) { setPw(empty); reset() }
  }

  const type = showPw ? 'text' : 'password'
  return (
    <div className="card settings-section" style={{ marginTop: 18 }}>
      <h3>Change Password</h3>
      {!USE_REMOTE && (
        <p style={{ fontSize: 12, color: 'var(--dgray)', marginBottom: 12 }}>
          Available once the dashboard is connected to Supabase.
        </p>
      )}
      {[
        ['Current Password', 'current', 'current-password'],
        ['New Password', 'next', 'new-password'],
        ['Confirm New Password', 'confirm', 'new-password'],
      ].map(([label, k, auto]) => (
        <div key={k} className="modal-field" style={{ marginBottom: 12 }}>
          <label>{label}</label>
          <input
            type={type} autoComplete={auto} maxLength={72}
            value={pw[k]} onChange={set(k)} onBlur={touch(k)}
            disabled={!USE_REMOTE || saving} style={invalidStyle(err(k))}
          />
          <FieldError msg={err(k)} />
        </div>
      ))}

      {/* Live checklist for the new password */}
      <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 12px', fontSize: 12 }}>
        {PASSWORD_RULES.map((r) => {
          const ok = r.test(pw.next)
          return (
            <li key={r.label} style={{ color: ok ? '#16A34A' : 'var(--dgray)', marginBottom: 2 }}>
              {ok ? '✓' : '•'} {r.label.charAt(0).toUpperCase() + r.label.slice(1)}
            </li>
          )
        })}
      </ul>

      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--dgray)', marginBottom: 12 }}>
        <input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} /> Show passwords
      </label>
      <button className="btn btn-primary btn-sm" onClick={submit} disabled={!USE_REMOTE || saving}>
        {saving ? 'Saving…' : 'Update Password'}
      </button>
    </div>
  )
}

// ── Settings ─────────────────────────────────────────────────────────────────
export function SettingsPage() {
  const { staff, loading } = useAdminStaff()
  const { settings } = useSettings()
  const { openModal, confirmAction, runAction } = useAdmin()
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const { touch, setTried, shown } = useValidation()

  useEffect(() => { if (settings && !form) setForm(settings) }, [settings, form])

  const setField = (k, filter) => (e) => {
    const value = filter ? filter(e.target.value) : e.target.value
    setForm((f) => ({ ...f, [k]: value }))
  }
  const toggle = (k) => setForm((f) => ({ ...f, [k]: !f[k] }))
  const dirty = form && settings && JSON.stringify(form) !== JSON.stringify(settings)

  const errors = form ? {
    cemeteryName: textError(form.cemeteryName, { label: 'Cemetery name', required: true, min: 2, max: 100 }),
    address: textError(form.address, { label: 'Address', max: 200 }),
    contactNumber: contactError(form.contactNumber),
    tagline: textError(form.tagline, { label: 'Tagline', max: 120 }),
  } : {}
  const err = shown(errors)

  const save = async () => {
    setTried(true)
    if (hasErrors(errors)) return
    setSaving(true)
    await runAction(() => api.saveSettings(form), 'Settings saved.')
    setSaving(false)
  }

  const removeStaff = (a) => confirmAction({
    title: 'Remove staff member?',
    message: `${a.name} will lose access to the admin dashboard.`,
    confirmLabel: 'Remove',
    successMessage: `${a.name} removed.`,
    onConfirm: () => api.removeAdminStaff(a.id),
  })

  return (
    <div>
      <div className="page-header">
        <div><h2>Settings</h2><p>Configure system preferences and admin access.</p></div>
        <button className="btn btn-primary" onClick={save} disabled={saving || !dirty}>{saving ? 'Saving…' : 'Save Changes'}</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }}>
        <div>
          <div className="card settings-section">
            <h3>Cemetery Information</h3>
            {form && [
              ['Cemetery Name', 'cemeteryName', 100],
              ['Address', 'address', 200],
              ['Contact Number', 'contactNumber', 20, onlyPhoneChars, 'tel'],
              ['Tagline', 'tagline', 120],
            ].map(([l, k, max, filter, mode]) => (
              <div key={k} className="modal-field" style={{ marginBottom: 12 }}>
                <label>{l}</label>
                <input
                  value={form[k] || ''} onChange={setField(k, filter)} onBlur={touch(k)}
                  maxLength={max} inputMode={mode} style={invalidStyle(err(k))}
                />
                <FieldError msg={err(k)} />
              </div>
            ))}
            <p style={{ fontSize: 11, color: 'var(--dgray)', marginTop: 4 }}>
              Saved on this device for now. Once a settings table exists, both
              dashboards can read these from one place.
            </p>
          </div>
          <ChangePasswordCard />
        </div>

        <div>
          <div className="card settings-section">
            <h3>Notification Preferences</h3>
            {form && [
              ['Email notifications', 'emailNotifications'],
              ['SMS notifications', 'smsNotifications'],
              ['Memorial submission alerts', 'memorialAlerts'],
              ['New user registration alerts', 'newUserAlerts'],
              ['System alerts', 'systemAlerts'],
            ].map(([label, k]) => (
              <div key={k} className="settings-row">
                <span style={{ fontSize: 13, color: 'var(--charcoal)' }}>{label}</span>
                <div
                  className={`toggle-switch ${form[k] ? '' : 'off'}`}
                  role="switch" aria-checked={!!form[k]} aria-label={label} tabIndex={0}
                  onClick={() => toggle(k)}
                  onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggle(k) } }}
                />
              </div>
            ))}
          </div>

          <div className="card settings-section" style={{ marginTop: 18 }}>
            <h3>Admin Staff</h3>
            {!loading && staff.map(a => (
              <div key={a.id} className="settings-row">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: 'var(--mint)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 700, fontSize: 13 }}>{a.avatar}</div>
                  <div>
                    <p style={{ fontSize: 13, fontWeight: 600 }}>{a.name}</p>
                    <p style={{ fontSize: 11, color: 'var(--dgray)' }}>{a.role}</p>
                  </div>
                </div>
                <button className="btn btn-danger btn-xs" onClick={() => removeStaff(a)}>Remove</button>
              </div>
            ))}
            <button className="btn btn-outline btn-sm" style={{ marginTop: 12 }} onClick={() => openModal('modal-addadmin')}>+ Add Staff</button>
          </div>
        </div>
      </div>
    </div>
  )
}