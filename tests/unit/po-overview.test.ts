import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dashboardOf, deadlineLabel, type OverviewCarton, type OverviewPo } from '@/domain/po/overview'

const TODAY = '2026-11-20'

let serial = 0

const po = (overrides: Partial<OverviewPo> = {}): OverviewPo => {
  serial += 1
  return {
    id: `po-${serial}`,
    no: serial,
    number: `PO.${String(serial).padStart(3, '0')}/CNTG/FLEXO/2026`,
    issue: 1,
    deadline: '2026-11-20',
    product: 'Probiomax',
    variant: '500 ml',
    internal: 'Baru',
    status: 'Baru',
    late: false,
    cartonsTotal: 10,
    cartons: [],
    batchLabel: null,
    reprintOk: false,
    notes: [],
    ...overrides,
  }
}

const printedOn = (...days: string[]): OverviewCarton => ({ status: 'siap', onShipment: false, closedOn: null, printedOn: days })

test('tile Lewat Deadline dan Deadline Hari Ini hanya menghitung PO belum Terkirim', () => {
  const d = dashboardOf(
    [
      po({ deadline: '2026-11-19', internal: 'Siap picking' }),
      po({ deadline: '2026-11-19', internal: 'Selesai' }),
      po({ deadline: '2026-11-20', internal: 'Packing' }),
      po({ deadline: '2026-11-21' }),
      po({ deadline: '' }),
    ],
    TODAY,
  )
  assert.equal(d.lateCount, 1)
  assert.equal(d.dueToday, 1)
})

test('PO Tercetak Hari Ini menghitung cetak pertama atau ulang hari ini, angka cincin menghitung PO yang pernah dicetak', () => {
  const d = dashboardOf([po({ cartons: [printedOn('2026-11-18', '2026-11-20')] }), po({ cartons: [printedOn('2026-11-19')] }), po()], TODAY)
  assert.equal(d.printedToday, 1)
  assert.equal(d.printedEver, 2)
  assert.equal(d.total, 3)
})

test('Sedang Diproduksi menghitung juga PO yang lewat deadline, PO Baru tetap mengikuti status yang tampil', () => {
  const d = dashboardOf(
    [
      po({ internal: 'Berjalan', status: 'Sedang diproduksi' }),
      po({ internal: 'Berjalan', status: 'Sedang diproduksi' }),
      po({ internal: 'Berjalan', status: 'Terlambat', late: true, deadline: '2026-11-19' }),
      po({ internal: 'Baru', status: 'Baru' }),
      po({ internal: 'Baru', status: 'Terlambat', late: true, deadline: '2026-11-19' }),
      po({ internal: 'Perlu review', status: 'Perlu review' }),
    ],
    TODAY,
  )
  assert.equal(d.producing, 3)
  assert.equal(d.producingRows.length, 3)
  assert.equal(d.fresh, 1)
})

test('Deadline Terdekat: PO pengajuan diterima dulu, lalu PO belum Terkirim urut deadline lalu nomor urut', () => {
  const approved = po({ internal: 'Selesai', deadline: '2026-12-01', reprintOk: true })
  const fifth = po({ no: 5, deadline: '2026-11-19', internal: 'Siap picking' })
  const second = po({ no: 2, deadline: '2026-11-19', internal: 'Siap picking' })
  const d = dashboardOf([fifth, po({ deadline: '' }), second, approved, po({ internal: 'Selesai', deadline: '2026-11-18' })], TODAY)
  assert.deepEqual(
    d.deadlineRows.map(row => row.number),
    [approved.number, second.number, fifth.number],
  )
})

test('Deadline Terdekat paling banyak 8 baris, lebih bila PO pengajuan diterima lebih dari 8', () => {
  assert.equal(dashboardOf(Array.from({ length: 12 }, () => po()), TODAY).deadlineRows.length, 8)
  const many = [...Array.from({ length: 10 }, () => po({ reprintOk: true })), ...Array.from({ length: 3 }, () => po())]
  assert.equal(dashboardOf(many, TODAY).deadlineRows.length, 10)
})

test('Sedang Diproduksi menampilkan paling banyak 12 PO dengan tanggal dan pencetak label batch', () => {
  const d = dashboardOf(
    Array.from({ length: 14 }, () => po({ internal: 'Berjalan', status: 'Sedang diproduksi', batchLabel: { on: '2026-11-18', by: 'Admin Uji' } })),
    TODAY,
  )
  assert.equal(d.producing, 14)
  assert.equal(d.producingRows.length, 12)
  assert.equal(d.producingRows[0]?.batchOn, '2026-11-18')
  assert.equal(d.producingRows[0]?.batchBy, 'Admin Uji')
})

test('catatan packing paling banyak 10 PO, digabung dengan titik koma', () => {
  const notes = ['Hold barang 2 pcs BN X: penyok. Dilaporkan Staf', 'Kardus 3: isi 15, discan 14 (kurang 1), dilaporkan Staf']
  const d = dashboardOf([...Array.from({ length: 11 }, () => po({ notes })), po()], TODAY)
  assert.equal(d.notes.length, 10)
  assert.equal(d.notes[0]?.text, 'Hold barang 2 pcs BN X: penyok. Dilaporkan Staf; Kardus 3: isi 15, discan 14 (kurang 1), dilaporkan Staf')
})

test('deadlineLabel memakai tanggal id-ID, kosong menjadi tanda pisah', () => {
  assert.equal(deadlineLabel('2026-11-20'), '20 Nov 2026')
  assert.equal(deadlineLabel(''), '—')
})

test('PO pengajuan diterima tanpa deadline tetap tampil di Deadline Terdekat, PO lain tanpa deadline tidak', () => {
  const approved = po({ deadline: '', reprintOk: true, internal: 'Selesai' })
  const d = dashboardOf([po({ deadline: '' }), approved, po({ deadline: '2026-11-22' })], TODAY)
  assert.deepEqual(d.deadlineRows.map(row => row.number), [approved.number, d.deadlineRows[1]?.number])
  assert.equal(d.deadlineRows.length, 2)
  assert.equal(d.deadlineRows[1]?.deadline, '2026-11-22')
  assert.equal(d.lateCount, 0)
  assert.equal(d.dueToday, 0)
})

test('nomor terbitan ikut ke tabel deadline, tabel produksi, dan catatan selisih', () => {
  const d = dashboardOf([po({ issue: 3, internal: 'Berjalan', status: 'Sedang diproduksi', notes: ['Kardus 1: berat menyimpang'] })], TODAY)
  assert.deepEqual([d.deadlineRows[0]?.issue, d.producingRows[0]?.issue, d.notes[0]?.issue], [3, 3, 3])
})
