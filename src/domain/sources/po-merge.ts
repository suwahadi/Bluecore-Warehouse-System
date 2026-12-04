import type { DerivedOrder } from './derive'
import type { SourceOrder, StoredOrder } from './types'
import { lockChanges, orderKey, type DiffRow, type DiffView, type OrderLock } from './versions'

export const COMPARED_FIELDS = ['planned', 'issued', 'deadline', 'product', 'variant', 'sku', 'qty'] as const
export type ComparedField = (typeof COMPARED_FIELDS)[number]

export const FIELD_LABEL: Record<ComparedField, string> = {
  planned: 'Tanggal rencana',
  issued: 'Tanggal terbit',
  deadline: 'Deadline kirim',
  product: 'Produk',
  variant: 'Varian',
  sku: 'Kode SKU',
  qty: 'Qty',
}

const PRODUCT_FIELDS: readonly ComparedField[] = ['product', 'variant', 'sku']

export type FieldChange = { field: ComparedField; before: string; after: string }
export type PoConflict = { key: string; number: string; label: string; changes: FieldChange[] }
export type MasterPoPlan = { added: SourceOrder[]; same: number; conflicts: PoConflict[]; problems: string[] }

const foldedKey = (order: { producerId: string; number: string }): string => `${order.producerId}:${order.number.toUpperCase()}`

const fieldChanges = (old: SourceOrder, file: SourceOrder): FieldChange[] =>
  COMPARED_FIELDS.filter(field => String(file[field]).trim() !== '' && String(old[field]) !== String(file[field])).map(field => ({
    field,
    before: String(old[field]),
    after: String(file[field]),
  }))

export const planMasterPo = (current: StoredOrder[], incoming: SourceOrder[]): MasterPoPlan => {
  const byKey = new Map(current.map(order => [orderKey(order), order]))
  const byFolded = new Map(current.map(order => [foldedKey(order), order]))
  const plan: MasterPoPlan = { added: [], same: 0, conflicts: [], problems: [] }
  for (const file of incoming) {
    const key = orderKey(file)
    const old = byKey.get(key)
    if (!old) {
      const twin = byFolded.get(foldedKey(file))
      if (twin) plan.problems.push(`Nomor ${file.number} sudah ada sebagai ${twin.number}. Samakan huruf besar-kecilnya di file.`)
      else plan.added.push(file)
      continue
    }
    const changes = fieldChanges(old, file)
    if (changes.length === 0) plan.same += 1
    else plan.conflicts.push({ key, number: old.number, label: `${old.number} · ${old.product} ${old.variant}`, changes })
  }
  return plan
}

const replaceFields = (old: StoredOrder, changes: FieldChange[], file: SourceOrder): StoredOrder => {
  const next: StoredOrder = { ...old }
  for (const { field } of changes) {
    if (field === 'qty') next.qty = file.qty
    else next[field] = file[field]
  }
  return changes.some(change => PRODUCT_FIELDS.includes(change.field)) ? { ...next, ean13: null } : next
}

export const applyMasterPoPlan = (current: StoredOrder[], incoming: SourceOrder[], replace: ReadonlySet<string>): StoredOrder[] => {
  const fileByKey = new Map(incoming.map(order => [orderKey(order), order]))
  const updated = current.map(old => {
    const file = fileByKey.get(orderKey(old))
    if (!file) return old
    const refreshed: StoredOrder = { ...old, fileBox: { perBox: file.fileBox.perBox ?? old.fileBox.perBox, box: file.fileBox.box || old.fileBox.box } }
    return replace.has(orderKey(old)) ? replaceFields(refreshed, fieldChanges(old, file), file) : refreshed
  })
  const lastNo = new Map<string, number>()
  for (const order of current) lastNo.set(order.producerId, Math.max(lastNo.get(order.producerId) ?? 0, order.no))
  const added = planMasterPo(current, incoming).added.map(file => {
    const no = (lastNo.get(file.producerId) ?? 0) + 1
    lastNo.set(file.producerId, no)
    return { ...file, no, origin: 'file' as const }
  })
  return [...updated, ...added]
}

export const AUDIT_LISTED_NUMBERS = 500

export type MergeAudit = { added: number; same: number; replaced: number; ignored: number; replacedNumbers: string[] }

export const mergeAudit = (plan: MasterPoPlan, chosen: ReadonlySet<string>): MergeAudit => {
  const replacedNumbers = plan.conflicts.filter(conflict => chosen.has(conflict.key)).map(conflict => conflict.number)
  return {
    added: plan.added.length,
    same: plan.same,
    replaced: replacedNumbers.length,
    ignored: plan.conflicts.length - replacedNumbers.length,
    replacedNumbers: replacedNumbers.slice(0, AUDIT_LISTED_NUMBERS),
  }
}

export type ConflictOutcome = { locked: string | null; notes: string[] }

const PREPARED_NOTE = 'Tanggal produksi sudah diisi admin. Bila diganti, PO menjadi Perlu review sampai BN dan ED disimpan ulang.'

export const conflictOutcome = (kept: DerivedOrder, replaced: DerivedOrder, lock: OrderLock | undefined): ConflictOutcome => {
  const changes = lock ? lockChanges(replaced, lock) : []
  if (lock?.state === 'printed' && changes.length > 0) return { locked: `Label kardus sudah dicetak: ${changes.join(', ')} tidak bisa diubah.`, notes: [] }
  const prepared = lock?.state === 'prepared' && changes.length > 0 && lockChanges(kept, lock).length === 0 ? [PREPARED_NOTE] : []
  const issues = replaced.issues.filter(issue => !kept.issues.includes(issue)).map(issue => `Bila diganti, PO menjadi Perlu review (${issue}).`)
  return { locked: null, notes: [...prepared, ...issues] }
}

export type MergeConflictView = { key: string; number: string; label: string; changes: Array<{ label: string; before: string; after: string }>; locked: string | null; notes: string[] }
export type MergeView = { same: number; conflicts: MergeConflictView[]; missingColumns: string[] }

export type MergeConfirmation = { facts: Array<[string, string]>; diff: DiffView; problems: string[]; warnings: string[] }

export const NOTHING_CHOSEN = 'Tidak ada PO baru atau perubahan yang dipilih.'

export const mergeConfirmation = (
  review: { label: string; totals: DiffView['totals']; added: DiffRow[]; problems: string[]; warnings: string[]; merge: MergeView },
  replace: ReadonlySet<string>,
): MergeConfirmation => {
  const chosen = review.merge.conflicts.filter(conflict => conflict.locked === null && replace.has(conflict.key))
  const added = review.totals.added
  const nothing = added + chosen.length === 0
  return {
    facts: [
      ['Sumber', review.label],
      ['PO baru ditambahkan', String(added)],
      ['Sama persis, dilewati', String(review.merge.same)],
      ['Berbeda: diganti / diabaikan', `${chosen.length} / ${review.merge.conflicts.length - chosen.length}`],
      ['PO lain', 'Tetap dipakai, tidak dihapus'],
    ],
    diff: {
      summary: nothing ? 'Tidak ada perbedaan' : `${added} baru, ${chosen.length} berubah, 0 hilang`,
      totals: { added, changed: chosen.length, removed: 0 },
      added: review.added,
      changed: chosen.map(conflict => ({
        key: conflict.key,
        label: conflict.label,
        before: conflict.changes.map(change => `${change.label} ${change.before}`).join(', '),
        after: conflict.changes.map(change => `${change.label} ${change.after}`).join(', '),
      })),
      removed: [],
    },
    problems: [...review.problems, ...(nothing ? [NOTHING_CHOSEN] : [])],
    warnings: [...review.warnings, ...chosen.flatMap(conflict => conflict.notes.map(note => `${conflict.number}: ${note}`))],
  }
}
