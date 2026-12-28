import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { StoredOrder } from '@/domain/sources/types'
import { checkOrderInput, checkRejectInput, reviewRows, suggestNumber, type OrderFormContext, type PoInput, type ProductOption, type RejectInput } from '@/domain/po/order-form'

const probiomaxOption: ProductOption = { ean13: '8992005050024', label: 'Probiomax 500 ml · 8992005050024 (isi kardus 15 · Kardus L)', name: 'Probiomax', size: '500 ml', code: 'PX', perBox: 15, box: 'Kardus L', disabledReason: null }
const noCartonOption: ProductOption = { ean13: '8991001010018', label: 'Max Oil 100 ml · 8991001010018 (isi kardus belum ada di 03B)', name: 'Max Oil', size: '100 ml', code: 'MO', perBox: null, box: null, disabledReason: 'Isi per kardus Max Oil 100 ml belum ada di Standar Kardus 03B.' }

const base: PoInput = { producerId: 'c', number: 'PO.003/CNTG/FLEXO/2026', issued: '2026-11-17', planned: '', deadline: '2026-11-30', ean13: '8992005050024', qty: 30 }
const context: OrderFormContext = {
  producer: { id: 'c', code: 'CNTG', name: 'Cantiga' },
  existing: [{ key: 'c:PO.001/CNTG/FLEXO/2026', producerId: 'c', number: 'PO.001/CNTG/FLEXO/2026', issued: '2026-11-02', no: 1 }],
  edit: null,
  products: [probiomaxOption, noCartonOption],
  closures: new Map(),
}

test('saran nomor PO berikutnya per produsen', () => {
  assert.equal(suggestNumber([{ producerId: 'c', number: 'PO.001/CNTG/FLEXO/2026' }, { producerId: 'c', number: 'PO.0020/CNTG/FLEXO/2026' }], { id: 'c', code: 'CNTG' }, 2026), 'PO.021/CNTG/FLEXO/2026')
  assert.equal(suggestNumber([], { id: 'c', code: 'CNTG' }, 2027), 'PO.0001/CNTG/FLEXO/2027')
})

test('nomor berikutnya melewati nomor yang pernah dihapus', () => {
  const orders = [{ producerId: 'c', number: 'PO.0002/CNTG/FLEXO/2026' }]
  assert.equal(suggestNumber(orders, { id: 'c', code: 'CNTG' }, 2026, ['PO.0003/CNTG/FLEXO/2026', 'PO.0009/CNTG/FLEXO/2025']), 'PO.0004/CNTG/FLEXO/2026')
  assert.equal(suggestNumber([], { id: 'c', code: 'CNTG' }, 2026, ['PO.0001/CNTG/FLEXO/2026']), 'PO.0002/CNTG/FLEXO/2026')
})

test('validasi Buat PO memakai pesan prototipe', () => {
  assert.deepEqual(checkOrderInput({ ...base, number: 'PO.001/CNTG/FLEXO/2026' }, context).problems, ['PO.001/CNTG/FLEXO/2026 sudah ada untuk Cantiga.'])
  assert.deepEqual(checkOrderInput({ ...base, number: 'PO.003/SJBT/FLEXO/2026' }, context).problems, ['Nomor PO harus memuat kode CNTG.'])
  assert.deepEqual(checkOrderInput({ ...base, deadline: '2026-11-01' }, context).problems, ['Deadline lebih awal dari tanggal terbit.'])
  assert.deepEqual(checkOrderInput({ ...base, ean13: noCartonOption.ean13 }, context).problems, ['Isi per kardus Max Oil 100 ml belum ada di Standar Kardus 03B.'])
  assert.deepEqual(checkOrderInput({ ...base, qty: 15 * 1000 }, context).problems, ['Lebih dari 999 kardus. Pecah menjadi beberapa PO.'])
  const created = checkOrderInput(base, context)
  assert.deepEqual([created.problems, created.order?.no, created.order?.origin, created.order?.product, created.order?.planned], [[], 2, 'aplikasi', 'Probiomax', '2026-11-17'])
  assert.deepEqual(reviewRows(created.order!, 'Cantiga', probiomaxOption), [
    ['Produsen', 'Cantiga'],
    ['Nomor PO', 'PO.003/CNTG/FLEXO/2026'],
    ['Produk', 'Probiomax 500 ml · EAN 8992005050024'],
    ['Qty', '30 pcs · 2 kardus L'],
    ['Terbit / deadline', '2026-11-17 / 2026-11-30'],
  ])
})

test('Ubah PO: label tercetak mengunci selain deadline', () => {
  const stored = { ...checkOrderInput(base, context).order!, origin: 'file' as const }
  const printed: OrderFormContext = { ...context, edit: { order: stored, lock: 'printed' } }
  assert.deepEqual(checkOrderInput({ ...base, qty: 45 }, printed).problems, ['Label kardus sudah dicetak: hanya deadline dan rencana terbit yang bisa diubah.'])
  const moved = checkOrderInput({ ...base, deadline: '2026-12-05' }, printed)
  assert.deepEqual([moved.problems, moved.order?.deadline, moved.warnings], [[], '2026-12-05', ['PO ini dari file Master PO. Ubah juga di file; impor berikutnya menampilkan bedanya untuk dipilih.']])
  assert.deepEqual(checkOrderInput({ ...base }, printed).problems, ['Tidak ada perubahan.'])
})

test('tanggal yang tidak ada di kalender ditolak', () => {
  assert.ok(checkOrderInput({ ...base, issued: '2026-13-01' }, context).problems.includes('Isi tanggal terbit.'))
  assert.ok(checkOrderInput({ ...base, deadline: '2026-02-30' }, context).problems.includes('Isi deadline kirim.'))
  assert.ok(checkOrderInput({ ...base, planned: '2026-11-31' }, context).problems.includes('Tanggal rencana terbit tidak sah.'))
})

test('nomor yang sama dengan nol berbeda sudah ada, pesannya menyebut nomor yang tersimpan', () => {
  assert.deepEqual(checkOrderInput({ ...base, number: 'PO.0001/CNTG/FLEXO/2026' }, context).problems, ['PO.0001/CNTG/FLEXO/2026 sudah ada untuk Cantiga sebagai PO.001/CNTG/FLEXO/2026.'])
})

test('nomor yang pernah dihapus memakai lagi nomor yang tersimpan', () => {
  const deleted = { ...checkOrderInput(base, context).order!, number: 'PO.0003/CNTG/FLEXO/2026' }
  const closures = new Map([['c:PO.3/CNTG/FLEXO/2026', { rejects: 0, deleted: { number: deleted.number, order: deleted } }]])
  assert.equal(checkOrderInput(base, { ...context, closures }).order?.number, 'PO.0003/CNTG/FLEXO/2026')
})

test('nomor PO yang menghasilkan kode kardus sama dengan PO lain ditolak', () => {
  assert.deepEqual(checkOrderInput({ ...base, number: 'PO.1/CNTG/AGRO/2026' }, context).problems, ['Nomor PO.001/CNTG/FLEXO/2026 dan PO.1/CNTG/AGRO/2026 menghasilkan kode kardus yang sama'])
  assert.deepEqual(checkOrderInput({ ...base, number: 'PO.1/CNTG/FLEXO/2027', issued: '2027-01-05', deadline: '2027-01-30' }, context).problems, [])
})

test('Buat PO menolak nomor yang hanya beda huruf besar-kecil dari PO yang ada', () => {
  assert.ok(checkOrderInput({ ...base, number: 'PO.001/Cntg/Flexo/2026' }, context).problems.some(problem => problem.endsWith('sudah ada untuk Cantiga.')))
})

const oldOrder: StoredOrder = { producerId: 'c', no: 4, number: 'PO.004/CNTG/FLEXO/2026', planned: '2026-11-01', issued: '2026-11-02', deadline: '2026-11-20', product: 'Probiomax Lama', variant: '500 ml', sku: 'PX-500', qty: 300, fileBox: { perBox: 15, box: 'L' }, origin: 'file', ean13: '8992005050024' }
const rejecting: OrderFormContext = { ...context, edit: { order: oldOrder, lock: 'printed' } }
const reject: RejectInput = { reason: 'barang ditarik', issued: '2026-12-28', deadline: '2027-01-10', product: null }

test('Reject tanpa mengubah produk hanya mengganti tanggal, walaupun produknya tidak dikenal lagi', () => {
  const expected = { ...oldOrder, planned: '2026-12-28', issued: '2026-12-28', deadline: '2027-01-10' }
  assert.deepEqual(checkRejectInput(reject, rejecting), { problems: [], order: expected })
  assert.deepEqual(checkRejectInput(reject, { ...rejecting, products: [] }), { problems: [], order: expected })
})

test('Reject dengan produk atau qty baru memakai aturan Buat PO', () => {
  const qtyOnly = checkRejectInput({ ...reject, product: { ean13: '8992005050024', qty: 30 } }, rejecting)
  assert.deepEqual([qtyOnly.problems, qtyOnly.order?.qty, qtyOnly.order?.product, qtyOnly.order?.sku], [[], 30, 'Probiomax Lama', 'PX-500'])
  const other = checkRejectInput({ ...reject, product: { ean13: '8992005050024', qty: 30 } }, { ...rejecting, edit: { order: { ...oldOrder, ean13: '8990000000000' }, lock: 'none' } })
  assert.deepEqual([other.order?.product, other.order?.variant, other.order?.sku, other.order?.fileBox], ['Probiomax', '500 ml', '', { perBox: null, box: '' }])
  assert.deepEqual(checkRejectInput({ ...reject, product: { ean13: '', qty: 0 } }, rejecting), { problems: ['Pilih produk.', 'Isi qty dengan bilangan bulat, minimal 1.'], order: null })
  assert.deepEqual(checkRejectInput({ ...reject, product: { ean13: '8992005050024', qty: 15_000 } }, rejecting).problems, ['Lebih dari 999 kardus. Pecah menjadi beberapa PO.'])
})

test('Reject menolak alasan pendek dan tanggal yang salah', () => {
  assert.deepEqual(checkRejectInput({ ...reject, reason: ' ab ' }, rejecting).problems, ['Isi alasan minimal 3 karakter.'])
  assert.deepEqual(checkRejectInput({ ...reject, issued: '', deadline: '' }, rejecting).problems, ['Isi tanggal terbit.', 'Isi deadline kirim.'])
  assert.deepEqual(checkRejectInput({ ...reject, deadline: '2026-12-27' }, rejecting).problems, ['Deadline lebih awal dari tanggal terbit.'])
})

test('Ubah PO tidak bisa mengganti nomor yang pernah di-reject atau memakai nomor yang ditutup', () => {
  const editing = (closures: OrderFormContext['closures']): OrderFormContext => ({ ...context, edit: { order: oldOrder, lock: 'none' }, closures })
  const rename = { ...base, number: 'PO.005/CNTG/FLEXO/2026' }
  const closedNumber = (key: string, rejects: number, deleted: StoredOrder | null): OrderFormContext['closures'] => new Map([[key, { rejects, deleted: deleted && { number: deleted.number, order: deleted } }]])
  assert.deepEqual(checkOrderInput(rename, editing(new Map())).problems, [])
  assert.deepEqual(checkOrderInput(rename, editing(closedNumber('c:PO.4/CNTG/FLEXO/2026', 1, null))).problems, ['Nomor PO yang pernah di-reject tidak bisa diganti.'])
  assert.deepEqual(checkOrderInput({ ...rename, number: 'PO.0005/CNTG/FLEXO/2026' }, editing(closedNumber('c:PO.5/CNTG/FLEXO/2026', 0, { ...oldOrder, number: 'PO.005/CNTG/FLEXO/2026' }))).problems, ['Nomor PO.0005/CNTG/FLEXO/2026 pernah dihapus atau di-reject. Pakai nomor lain.'])
  assert.deepEqual(checkOrderInput(rename, editing(closedNumber('c:PO.5/CNTG/FLEXO/2026', 0, null))).problems, [])
})
