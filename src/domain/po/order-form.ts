import type { OrderClosures } from '@/domain/sources/closed-orders'
import type { StoredOrder } from '@/domain/sources/types'
import { cartonCodeClash, cartonCodeKey, cartonTotals, serialOf } from './cartons'
import { isCalendarDate } from './lots'
import { numberKeyOf } from './number'

export type PoInput = { producerId: string; number: string; issued: string; planned: string; deadline: string; ean13: string; qty: number }

export type ProductOption = { ean13: string; label: string; name: string; size: string; code: string | null; perBox: number | null; box: string | null; disabledReason: string | null }

export type RejectInput = { reason: string; issued: string; deadline: string; product: { ean13: string; qty: number } | null }

export type OrderLockState = 'none' | 'prepared' | 'printed'

export type OrderFormContext = {
  producer: { id: string; code: string; name: string } | null
  existing: Array<{ key: string; producerId: string; number: string; issued: string; no: number }>
  edit: { order: StoredOrder; lock: OrderLockState } | null
  products: ProductOption[]
  closures: OrderClosures
}

export const suggestNumber = (orders: Array<{ producerId: string; number: string }>, producer: { id: string; code: string }, year: number, closedNumbers: string[] = []): string => {
  const sameYear = orders.filter(order => order.producerId === producer.id && order.number.endsWith(`/${year}`))
  const digits = sameYear.map(order => order.number.match(/^PO\.?\s*(\d+)/i)?.[1] ?? '').filter(Boolean)
  const counts = new Map<number, number>()
  for (const text of digits) counts.set(text.length, (counts.get(text.length) ?? 0) + 1)
  const width = digits.length === 0 ? 4 : Math.max(3, [...counts].reduce((best, entry) => (entry[1] > best[1] ? entry : best))[0])
  const closed = closedNumbers.filter(number => number.endsWith(`/${year}`)).map(number => serialOf(number) ?? 0)
  const next = Math.max(0, ...digits.map(Number), ...closed) + 1
  return `PO.${String(next).padStart(width, '0')}/${producer.code}/FLEXO/${year}`
}

const boxLetter = (box: string | null): string => (box ?? '').replace(/^Kardus\s+/i, '')

export const reviewRows = (order: StoredOrder, producerName: string, product: ProductOption): Array<[string, string]> => [
  ['Produsen', producerName],
  ['Nomor PO', order.number],
  ['Produk', `${order.product} ${order.variant} · EAN ${order.ean13 ?? ''}`],
  ['Qty', `${order.qty} pcs · ${product.perBox ? cartonTotals(order.qty, product.perBox).total : 0} kardus ${boxLetter(product.box)}`],
  ['Terbit / deadline', `${order.issued} / ${order.deadline}`],
]

const dateProblems = (input: { issued: string; planned: string; deadline: string }): string[] => {
  const problems: string[] = []
  if (!isCalendarDate(input.issued)) problems.push('Isi tanggal terbit.')
  if (input.planned && !isCalendarDate(input.planned)) problems.push('Tanggal rencana terbit tidak sah.')
  if (!isCalendarDate(input.deadline)) problems.push('Isi deadline kirim.')
  else if (isCalendarDate(input.issued) && input.deadline < input.issued) problems.push('Deadline lebih awal dari tanggal terbit.')
  return problems
}

const productProblems = (input: { ean13: string; qty: number }, products: ProductOption[]): string[] => {
  const problems: string[] = []
  const product = products.find(option => option.ean13 === input.ean13)
  if (!product) problems.push('Pilih produk.')
  else if (product.disabledReason) problems.push(product.disabledReason)
  if (!Number.isInteger(input.qty) || input.qty < 1 || input.qty > 9_999_999) problems.push('Isi qty dengan bilangan bulat, minimal 1.')
  else if (product?.perBox && cartonTotals(input.qty, product.perBox).total > 999) problems.push('Lebih dari 999 kardus. Pecah menjadi beberapa PO.')
  return problems
}

type OrderProduct = Pick<StoredOrder, 'product' | 'variant' | 'sku' | 'fileBox' | 'ean13'>

const productOf = (old: StoredOrder | null, product: ProductOption): OrderProduct =>
  old && product.ean13 === old.ean13
    ? { product: old.product, variant: old.variant, sku: old.sku, fileBox: old.fileBox, ean13: product.ean13 }
    : { product: product.name, variant: product.size, sku: '', fileBox: { perBox: null, box: '' }, ean13: product.ean13 }

const baseProblems = (input: PoInput, context: OrderFormContext): string[] => {
  const problems: string[] = []
  const producer = context.producer
  const number = input.number.trim()
  const codeKey = producer ? cartonCodeKey({ producerId: producer.id, number, issued: input.issued }) : null
  const introduced = codeKey !== null && !(context.edit && cartonCodeKey(context.edit.order) === codeKey)
  const sameCode = introduced ? context.existing.find(order => cartonCodeKey(order) === codeKey) : undefined
  const taken = producer ? context.existing.find(order => numberKeyOf(order) === numberKeyOf({ producerId: producer.id, number })) : undefined
  if (!producer) problems.push('Pilih produsen.')
  if (!number) problems.push('Isi nomor PO.')
  else if (serialOf(number) === null) problems.push('Nomor PO diawali PO. dan angka, mis. PO.0053/CNTG/FLEXO/2026.')
  else if (producer && !number.toUpperCase().split(/[/\s]+/).includes(producer.code)) problems.push(`Nomor PO harus memuat kode ${producer.code}.`)
  else if (producer && taken) problems.push(`${number} sudah ada untuk ${producer.name}${taken.number.toUpperCase() === number.toUpperCase() ? '' : ` sebagai ${taken.number}`}.`)
  else if (sameCode) problems.push(cartonCodeClash(sameCode.number, number))
  return [...problems, ...dateProblems(input), ...productProblems(input, context.products)]
}

const renameProblem = (old: StoredOrder, number: string, closures: OrderClosures): string | null => {
  const [oldKey, newKey] = [numberKeyOf(old), numberKeyOf({ producerId: old.producerId, number })]
  if ((closures.get(oldKey)?.rejects ?? 0) > 0) return 'Nomor PO yang pernah di-reject tidak bisa diganti.'
  const closed = oldKey === newKey ? undefined : closures.get(newKey)
  return closed && (closed.rejects > 0 || closed.deleted) ? `Nomor ${number} pernah dihapus atau di-reject. Pakai nomor lain.` : null
}

export const checkOrderInput = (input: PoInput, context: OrderFormContext): { problems: string[]; warnings: string[]; order: StoredOrder | null } => {
  const edit = context.edit
  const product = context.products.find(option => option.ean13 === input.ean13)
  const typed = input.number.trim()
  const reused = edit || !context.producer ? null : context.closures.get(numberKeyOf({ producerId: context.producer.id, number: typed }))?.deleted
  const number = reused?.number ?? typed
  const planned = input.planned || input.issued
  const problems = baseProblems(input, context)
  const warnings: string[] = []

  if (edit) {
    const old = edit.order
    const changed = {
      number: number !== old.number,
      issued: input.issued !== old.issued,
      planned: planned !== (old.planned || old.issued),
      deadline: input.deadline !== old.deadline,
      ean13: input.ean13 !== (old.ean13 ?? ''),
      qty: input.qty !== old.qty,
    }
    const coreChanged = changed.number || changed.issued || changed.ean13 || changed.qty
    if (!Object.values(changed).some(Boolean)) problems.push('Tidak ada perubahan.')
    const renaming = changed.number ? renameProblem(old, number, context.closures) : null
    if (renaming) problems.push(renaming)
    if (edit.lock === 'printed' && coreChanged) problems.push('Label kardus sudah dicetak: hanya deadline dan rencana terbit yang bisa diubah.')
    if (edit.lock === 'prepared' && changed.number) problems.push('Admin produsen sudah mengisi tanggal produksi untuk nomor ini. Nomor PO tidak bisa diganti.')
    if (edit.lock === 'prepared' && (changed.ean13 || changed.qty || changed.issued)) warnings.push('Admin produsen sudah mengisi tanggal produksi. PO akan tertulis Perlu review sampai admin menyimpan ulang BN dan ED.')
    if (old.origin === 'file') warnings.push('PO ini dari file Master PO. Ubah juga di file; impor berikutnya menampilkan bedanya untuk dipilih.')
  }

  if (problems.length > 0 || !product || !context.producer) return { problems, warnings, order: null }
  const producerId = context.producer.id
  const no = edit ? edit.order.no : Math.max(0, ...context.existing.filter(order => order.key.startsWith(`${producerId}:`)).map(order => order.no)) + 1
  const order: StoredOrder = {
    producerId,
    no,
    number,
    planned,
    issued: input.issued,
    deadline: input.deadline,
    ...productOf(edit?.order ?? null, product),
    qty: input.qty,
    origin: edit ? edit.order.origin : 'aplikasi',
  }
  return { problems, warnings, order }
}

export const REASON_TOO_SHORT = 'Isi alasan minimal 3 karakter.'

export const checkRejectInput = (input: RejectInput, context: OrderFormContext): { problems: string[]; order: StoredOrder | null } => {
  const old = context.edit?.order
  if (!old) return { problems: ['PO tidak ditemukan.'], order: null }
  const problems = [...(input.reason.trim().length < 3 ? [REASON_TOO_SHORT] : []), ...dateProblems({ ...input, planned: '' }), ...(input.product ? productProblems(input.product, context.products) : [])]
  if (problems.length > 0) return { problems, order: null }
  const product = context.products.find(option => option.ean13 === input.product?.ean13)
  const replaced = input.product && product ? { ...productOf(old, product), qty: input.product.qty } : {}
  return { problems, order: { ...old, planned: input.issued, issued: input.issued, deadline: input.deadline, ...replaced } }
}
