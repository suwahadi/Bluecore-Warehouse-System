import { test } from 'node:test'
import assert from 'node:assert/strict'
import { monitorRings, monitorStatsOf, ringAria, ringArc, ringText, type MonitorStats, type OverviewCarton, type OverviewPo } from '@/domain/po/overview'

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

const carton = (status: OverviewCarton['status'], extra: Partial<OverviewCarton> = {}): OverviewCarton => ({ status, onShipment: false, closedOn: null, printedOn: ['2026-11-18'], ...extra })

const times = (count: number, make: () => OverviewCarton): OverviewCarton[] => Array.from({ length: count }, make)

const ZERO: MonitorStats = { target: 0, targetDone: 0, targetBatch: 0, produksiPo: 0, packedToday: 0, ready: 0, packing: 0, siapJalan: 0, toShip: 0, backlog: 0, readyToday: 0 }

const ringOf = (stats: Partial<MonitorStats>, key: string) => {
  const ring = monitorRings({ ...ZERO, ...stats }).find(item => item.key === key)
  assert.ok(ring, key)
  return ring
}

test('target menghitung kardus PO deadline hari ini atau lewat yang belum Terkirim semua', () => {
  const late = po({ deadline: '2026-11-19', cartons: [...times(2, () => carton('terkirim')), ...times(3, () => carton('selesai', { onShipment: true })), carton('selesai')] })
  const shipped = po({ deadline: '2026-11-20', cartonsTotal: 5, cartons: times(5, () => carton('terkirim')) })
  const later = po({ deadline: '2026-11-21', cartonsTotal: 4 })
  const stats = monitorStatsOf([late, shipped, later], TODAY, 0)
  assert.equal(stats.target, 10)
  assert.equal(stats.targetDone, 5)
})

test('Produksi menghitung kardus target yang PO-nya punya label batch, PO sedang diproduksi = label batch tanpa kardus tercetak', () => {
  const batch = { on: '2026-11-18', by: 'Admin Uji' }
  const stats = monitorStatsOf([po({ deadline: '2026-11-19', batchLabel: batch, cartons: [carton('siap')] }), po({ deadline: '2026-11-25', batchLabel: batch })], TODAY, 0)
  assert.equal(stats.targetBatch, 10)
  assert.equal(stats.produksiPo, 1)
})

test('Packing menghitung kardus ditutup hari ini dan kardus Siap packing serta Dipacking', () => {
  const cartons = [...times(2, () => carton('selesai', { closedOn: '2026-11-20' })), carton('selesai', { closedOn: '2026-11-19' }), ...times(3, () => carton('siap')), carton('packing')]
  const stats = monitorStatsOf([po({ deadline: '2026-11-25', cartons })], TODAY, 0)
  assert.equal(stats.packedToday, 2)
  assert.equal(stats.ready, 3)
  assert.equal(stats.packing, 1)
})

test('Siap jalan memisahkan Selesai packing dengan dan tanpa surat jalan', () => {
  const stats = monitorStatsOf([po({ cartons: [...times(2, () => carton('selesai', { onShipment: true })), ...times(3, () => carton('selesai'))] })], TODAY, 0)
  assert.equal(stats.siapJalan, 2)
  assert.equal(stats.toShip, 3)
})

test('backlog = kardus rencana semua PO dikurangi Terkirim dan Siap jalan, readyToday diteruskan apa adanya', () => {
  const pos = [po({ cartons: [...times(2, () => carton('terkirim')), carton('selesai', { onShipment: true })] }), po({ cartonsTotal: 4 })]
  const stats = monitorStatsOf(pos, TODAY, 7)
  assert.equal(stats.backlog, 11)
  assert.equal(stats.readyToday, 7)
})

test('PO tanpa isi per kardus tidak menambah apa pun', () => {
  assert.deepEqual(monitorStatsOf([po({ cartonsTotal: 0, deadline: '2026-11-19' })], TODAY, 0), ZERO)
})

test('cincin Target dan Backlog memakai persen, target 0 tampil tanda pisah', () => {
  const empty = ringOf({}, 'target')
  assert.equal(empty.value, null)
  assert.equal(ringText(empty), '—')
  assert.equal(ringArc(empty), 0)
  assert.equal(ringAria(empty), 'Target hari ini: belum ada data')
  const idle = ringOf({}, 'backlog')
  assert.equal(idle.value, 0)
  assert.equal(ringText(idle), '0%')
  const target = ringOf({ target: 7, targetDone: 5 }, 'target')
  assert.equal(target.value, 71)
  assert.equal(ringText(target), '71%')
  assert.equal(ringOf({ readyToday: 1, backlog: 3 }, 'backlog').value, 33)
})

test('cincin biasa menampilkan jumlah kardus, busur dibatasi 0–100', () => {
  const packing = ringOf({ packedToday: 15, ready: 6, packing: 4 }, 'packing')
  assert.equal(ringArc(packing), 100)
  assert.equal(ringText(packing), '15')
  assert.equal(ringAria(packing), 'Kardus selesai packing hari ini: 15 dari 10 kardus')
  assert.equal(ringText(ringOf({ packedToday: 1250 }, 'packing')), '1.250')
})

test('urutan, judul, dan label aria lima cincin sama dengan prototipe', () => {
  assert.deepEqual(
    monitorRings(ZERO).map(ring => [ring.key, ring.title, ring.label]),
    [
      ['target', 'Target Hari Ini', 'Target hari ini'],
      ['produksi', 'Produksi', 'Kardus target yang label batch-nya sudah dicetak'],
      ['packing', 'Packing', 'Kardus selesai packing hari ini'],
      ['siapJalan', 'Siap jalan', 'Kardus Siap jalan dari Selesai packing'],
      ['backlog', 'Backlog', 'Backlog selesai hari ini'],
    ],
  )
})

test('PO yang kardusnya melebihi rencana sesudah Master PO berubah tidak membuat backlog negatif atau target di atas 100%', () => {
  const shrunk = po({ deadline: '2026-11-19', cartonsTotal: 4, cartons: [carton('terkirim'), ...times(5, () => carton('selesai', { onShipment: true }))] })
  const stats = monitorStatsOf([shrunk, po({ deadline: '2026-11-25', cartonsTotal: 1 })], TODAY, 5)
  assert.equal(stats.target, 4)
  assert.equal(stats.targetDone, 4)
  assert.equal(stats.backlog, 1)
  assert.equal(ringOf(stats, 'target').value, 100)
})

test('PO tanpa isi per kardus yang sudah punya kardus tidak mengurangi backlog', () => {
  const stats = monitorStatsOf([po({ deadline: '2026-11-19', cartonsTotal: 0, cartons: times(2, () => carton('terkirim')) }), po({ deadline: '2026-11-25', cartonsTotal: 3 })], TODAY, 0)
  assert.equal(stats.backlog, 3)
  assert.equal(stats.target, 0)
  assert.equal(stats.targetDone, 0)
})

test('PO tanpa deadline tidak masuk target Monitor, tetapi tetap masuk backlog', () => {
  const stats = monitorStatsOf([po({ deadline: '', cartonsTotal: 6, batchLabel: { on: '2026-11-18', by: 'Admin' }, cartons: [carton('terkirim')] })], TODAY, 0)
  assert.equal(stats.target, 0)
  assert.equal(stats.targetDone, 0)
  assert.equal(stats.targetBatch, 0)
  assert.equal(stats.backlog, 5)
})
