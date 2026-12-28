import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkOrderInput, reviewRows, suggestNumber, type OrderFormContext, type PoInput, type ProductOption } from '@/domain/po/order-form'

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
