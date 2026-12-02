import type { JobSnapshot } from '../po/status'
import type { DerivedOrder } from './derive'
import type { SourceProduct } from './ean'
import { cartonRowKey, type KartonContent } from './karton'
import type { Manufacturer, ProductCode } from './kode'
import type { SourceOrder, StoredOrder } from './types'

export const SOURCE_KINDS = ['ean', 'karton', 'kode', 'po'] as const
export type SourceKind = (typeof SOURCE_KINDS)[number]

export const isSourceKind = (value: string): value is SourceKind => (SOURCE_KINDS as readonly string[]).includes(value)

export const SOURCE_INFO: Record<SourceKind, { name: string; file: string; use: string }> = {
  ean: { name: 'Master EAN-13', file: 'Master Kode Batang EAN-13 Bluecore', use: 'Mencocokkan produk PO dan kode produk' },
  karton: { name: 'Standar Kardus 03B', file: 'Standard Product BC FP Vendor - Revisi, tab 03B_Standar_Karton', use: 'Isi per kardus dan total kardus PO' },
  kode: { name: 'Kode Produk dan Manufacturer', file: 'Kode Produk dan Manufacturer Bluecore.xlsm', use: 'Kode PP dan M pada nomor batch (BN)' },
  po: { name: 'Master PO', file: 'MASTER PO - November.xlsm', use: 'PO, produsen, dan jumlah per produk' },
}

export type SourceContent = {
  ean: { products: SourceProduct[] }
  karton: KartonContent
  kode: { codes: ProductCode[]; manufacturers: Manufacturer[] }
  po: { orders: StoredOrder[] }
}

export type DiffRow = { key: string; label: string; value: string }
export type ChangedRow = { key: string; label: string; before: string; after: string }
export type RowDiff = { added: DiffRow[]; changed: ChangedRow[]; removed: DiffRow[]; summary: string }
export type DiffView = { summary: string; totals: { added: number; changed: number; removed: number }; added: DiffRow[]; changed: ChangedRow[]; removed: DiffRow[] }

export const diffView = (diff: RowDiff, limit: number): DiffView => ({
  summary: diff.summary,
  totals: { added: diff.added.length, changed: diff.changed.length, removed: diff.removed.length },
  added: diff.added.slice(0, limit),
  changed: diff.changed.slice(0, limit),
  removed: diff.removed.slice(0, limit),
})

export const orderKey = (order: { producerId: string; number: string }): string => `${order.producerId}:${order.number}`

const dash = (text: string): string => text || '—'

const weightSummary = (grams: number | null): string =>
  grams === null ? 'berat belum diisi' : `berat ${(grams / 1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg`

const withUniqueKeys = (rows: DiffRow[]): DiffRow[] => {
  const seen = new Map<string, number>()
  return rows.map(row => {
    const count = (seen.get(row.key) ?? 0) + 1
    seen.set(row.key, count)
    return count === 1 ? row : { ...row, key: `${row.key}#${count}` }
  })
}

const sourceRows = <K extends SourceKind>(kind: K, content: SourceContent[K]): DiffRow[] => {
  if (kind === 'po')
    return (content as SourceContent['po']).orders.map(order => ({
      key: orderKey(order),
      label: `${order.number} · ${order.product} ${order.variant}`,
      value: `${order.qty} pcs, terbit ${dash(order.issued)}, deadline ${dash(order.deadline)}, rencana ${dash(order.planned)}, ${order.product} ${order.variant}, no ${order.no}`,
    }))
  if (kind === 'ean')
    return (content as SourceContent['ean']).products.map(product => ({
      key: product.ean13,
      label: `${product.ean13} · ${product.name} ${product.size}`,
      value: `${product.code ?? '—'} ${product.name} ${product.size}, ${dash(product.producerName)}`,
    }))
  if (kind === 'kode') {
    const { codes, manufacturers } = content as SourceContent['kode']
    return [
      ...codes.map(code => ({ key: `kode ${code.code}`, label: code.code, value: code.name })),
      ...manufacturers.map(manufacturer => ({ key: `m ${manufacturer.m}`, label: `M ${manufacturer.m}`, value: manufacturer.name })),
    ]
  }
  return (content as SourceContent['karton']).rows.map(row => ({
    key: cartonRowKey(row),
    label: `${row.package} ${row.size}`,
    value: [weightSummary(row.weightGrams ?? null), `${row.perBox} per ${row.box}`, row.layout, row.layer && `layer ${row.layer}`, row.partition && `partisi ${row.partition}`, row.users.join(', ')].filter(Boolean).join(', '),
  }))
}

export const rowsOf = <K extends SourceKind>(kind: K, content: SourceContent[K]): DiffRow[] => withUniqueKeys(sourceRows(kind, content))

export const diffRows = (before: DiffRow[], after: DiffRow[]): RowDiff => {
  const previous = new Map(before.map(row => [row.key, row]))
  const next = new Map(after.map(row => [row.key, row]))
  const added = after.filter(row => !previous.has(row.key))
  const removed = before.filter(row => !next.has(row.key))
  const changed = after.flatMap(row => {
    const old = previous.get(row.key)
    return old && old.value !== row.value ? [{ key: row.key, label: row.label, before: old.value, after: row.value }] : []
  })
  const summary = added.length + changed.length + removed.length === 0 ? 'Tidak ada perbedaan' : `${added.length} baru, ${changed.length} berubah, ${removed.length} hilang`
  return { added, changed, removed, summary }
}

export const mergeMasterPo = (previous: StoredOrder[], incoming: SourceOrder[]): { orders: StoredOrder[]; warnings: string[] } => {
  const incomingKeys = new Set(incoming.map(orderKey))
  const previousByKey = new Map(previous.map(order => [orderKey(order), order]))
  const kept = previous.filter(order => !incomingKeys.has(orderKey(order)))
  const keptApp = kept.filter(order => order.origin === 'aplikasi').map(order => order.number)
  const keptFile = kept.filter(order => order.origin === 'file').map(order => order.number)
  const warnings = [
    ...incoming.filter(order => previousByKey.get(orderKey(order))?.origin === 'aplikasi').map(order => `${order.number} yang dibuat di aplikasi sekarang ada di file; data file yang dipakai.`),
    ...(keptApp.length ? [`${keptApp.length} PO yang dibuat di aplikasi tidak ada di file dan tetap dipakai: ${keptApp.join(', ')}. Tambahkan juga ke Master PO.`] : []),
    ...(keptFile.length ? [`${keptFile.length} PO tidak ada di file ini dan tetap dipakai: ${keptFile.join(', ')}. Hapus lewat Hapus PO bila memang batal.`] : []),
  ]
  return { orders: [...incoming.map(order => ({ ...order, origin: 'file' as const })), ...kept], warnings }
}

export type OrderLock = { state: 'prepared' | 'printed'; snapshot: JobSnapshot }

export const lockViolations = (before: DerivedOrder[], after: DerivedOrder[], locks: ReadonlyMap<string, OrderLock>): { problems: string[]; warnings: string[] } => {
  const problems: string[] = []
  const warnings: string[] = []
  const afterByKey = new Map(after.map(order => [orderKey(order), order]))
  for (const old of before) {
    const lock = locks.get(orderKey(old))
    if (!lock) continue
    const next = afterByKey.get(orderKey(old))
    if (!next) {
      if (lock.state === 'printed') problems.push(`${old.number}: label kardus sudah dicetak, PO tidak bisa dihapus.`)
      else warnings.push(`${old.number}: Tanggal produksi (BN dan ED) yang diisi admin produsen ikut tidak dipakai.`)
      continue
    }
    const frozen = lock.snapshot
    const changes = [
      frozen.ean13 !== next.ean13 || frozen.code !== next.code || frozen.product !== next.product || frozen.variant !== next.variant ? 'produk' : '',
      frozen.qty !== next.qty ? 'qty' : '',
      (lock.state === 'printed' ? frozen.issued.slice(0, 4) !== next.issued.slice(0, 4) : frozen.issued !== next.issued) ? 'tahun terbit' : '',
      frozen.perBox !== next.perBox || frozen.box !== next.box ? 'isi kardus' : '',
    ].filter(Boolean)
    if (changes.length === 0) continue
    if (lock.state === 'printed') problems.push(`${old.number}: label kardus sudah dicetak, ${changes.join(', ')} tidak bisa diubah.`)
    else warnings.push(`${old.number}: tanggal produksi sudah diisi admin. PO menjadi Perlu review sampai BN dan ED disimpan ulang.`)
  }
  return { problems, warnings }
}
