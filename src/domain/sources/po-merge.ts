import type { DerivedOrder } from './derive'
import { numberKeyOf } from '../po/number'
import { orderFinder, wasRejected, type OrderClosures } from './closed-orders'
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
export type MasterPoPlan = { added: SourceOrder[]; same: number; conflicts: PoConflict[]; protectedNumbers: string[]; deleted: Array<{ key: string; number: string }> }

const fieldChanges = (old: SourceOrder, file: SourceOrder): FieldChange[] =>
  COMPARED_FIELDS.filter(field => String(file[field]).trim() !== '' && String(old[field]) !== String(file[field])).map(field => ({
    field,
    before: String(old[field]),
    after: String(file[field]),
  }))

export const planMasterPo = (current: StoredOrder[], incoming: SourceOrder[], closures: OrderClosures): MasterPoPlan => {
  const find = orderFinder(current)
  const plan: MasterPoPlan = { added: [], same: 0, conflicts: [], protectedNumbers: [], deleted: [] }
  for (const file of incoming) {
    const old = find(file)
    if (!old) {
      const key = numberKeyOf(file)
      const deleted = closures.get(key)?.deleted
      if (deleted) plan.deleted.push({ key, number: deleted.number })
      else plan.added.push(file)
      continue
    }
    const changes = fieldChanges(old, file)
    if (changes.length === 0) plan.same += 1
    else if (wasRejected(closures, old)) plan.protectedNumbers.push(old.number)
    else plan.conflicts.push({ key: orderKey(old), number: old.number, label: `${old.number} · ${old.product} ${old.variant}`, changes })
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

const withFileBox = (old: StoredOrder, file: SourceOrder): StoredOrder => ({ ...old, fileBox: { perBox: file.fileBox.perBox ?? old.fileBox.perBox, box: file.fileBox.box || old.fileBox.box } })

const replacedBy = (old: StoredOrder, file: SourceOrder): StoredOrder => replaceFields(withFileBox(old, file), fieldChanges(old, file), file)

export const applyMasterPoPlan = (current: StoredOrder[], incoming: SourceOrder[], replace: ReadonlySet<string>, closures: OrderClosures, includeDeleted: boolean): StoredOrder[] => {
  const find = orderFinder(current)
  const fileByOld = new Map(
    incoming.flatMap(file => {
      const old = find(file)
      return old ? [[orderKey(old), file] as const] : []
    }),
  )
  const updated = current.map(old => {
    const file = fileByOld.get(orderKey(old))
    if (!file || wasRejected(closures, old)) return old
    return replace.has(orderKey(old)) ? replacedBy(old, file) : withFileBox(old, file)
  })
  const entering = incoming.flatMap((file): StoredOrder[] => {
    if (find(file)) return []
    const closure = closures.get(numberKeyOf(file))
    if (!closure?.deleted) return [{ ...file, origin: 'file' }]
    if (!includeDeleted) return []
    return [closure.rejects > 0 ? closure.deleted.order : replacedBy(closure.deleted.order, file)]
  })
  const lastNo = new Map<string, number>()
  for (const order of current) lastNo.set(order.producerId, Math.max(lastNo.get(order.producerId) ?? 0, order.no))
  const added = entering.map(order => {
    const no = (lastNo.get(order.producerId) ?? 0) + 1
    lastNo.set(order.producerId, no)
    return { ...order, no }
  })
  return [...updated, ...added]
}

export const AUDIT_LISTED_NUMBERS = 500

export type MergeAudit = { added: number; same: number; replaced: number; ignored: number; replacedNumbers: string[]; readdedNumbers: string[] }

export const mergeAudit = (plan: MasterPoPlan, chosen: ReadonlySet<string>, includeDeleted: boolean): MergeAudit => {
  const replacedNumbers = plan.conflicts.filter(conflict => chosen.has(conflict.key)).map(conflict => conflict.number)
  const readdedNumbers = includeDeleted ? plan.deleted.map(order => order.number) : []
  return {
    added: plan.added.length + readdedNumbers.length,
    same: plan.same,
    replaced: replacedNumbers.length,
    ignored: plan.conflicts.length - replacedNumbers.length,
    replacedNumbers: replacedNumbers.slice(0, AUDIT_LISTED_NUMBERS),
    readdedNumbers: readdedNumbers.slice(0, AUDIT_LISTED_NUMBERS),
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
export type MergeView = { same: number; conflicts: MergeConflictView[]; missingColumns: string[]; deleted: string[] }

export type MergeConfirmation = { facts: Array<[string, string]>; diff: DiffView; problems: string[]; warnings: string[] }

export const NOTHING_CHOSEN = 'Tidak ada PO baru atau perubahan yang dipilih.'

export const mergeConfirmation = (
  review: { label: string; totals: DiffView['totals']; added: DiffRow[]; problems: string[]; warnings: string[]; merge: MergeView },
  replace: ReadonlySet<string>,
  includeDeleted: boolean,
): MergeConfirmation => {
  const readded = includeDeleted ? review.merge.deleted : []
  const chosen = review.merge.conflicts.filter(conflict => conflict.locked === null && replace.has(conflict.key))
  const added = review.totals.added + readded.length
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
      added: [...review.added, ...readded.map(number => ({ key: number, label: number, value: 'pernah dihapus, ditambahkan lagi' }))],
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
