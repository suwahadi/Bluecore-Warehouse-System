import { test } from 'node:test'
import assert from 'node:assert/strict'
import { REPRINT_CHUNK, REPRINT_KIND_LABEL, reprintLeft, reprintStatusText, reprintTargets, sortReprints, type ReprintStatus, type ReprintView } from '@/domain/po/reprint'
import { cartonRanges, rangesText } from '@/domain/shipping/sheet'

const item = (status: ReprintStatus, at: string): ReprintView => ({ id: `${status}-${at}`, kind: 'label', poId: 'p', number: 'PO.1', producer: 'Cantiga', label: 'Kardus 1', cartons: [1], used: [], pending: [], reason: 'rusak', by: 'A', at, status, decidedBy: null, decidedAt: null, note: null, shipmentId: null, version: 1 })

test('urutan pengajuan: Superadmin menunggu dulu, Admin disetujui dulu, terbaru di atas', () => {
  const items = [item('ditolak', '3'), item('menunggu', '1'), item('disetujui', '2'), item('menunggu', '4')]
  assert.deepEqual(sortReprints(items, 'superadmin').map(row => row.id), ['menunggu-4', 'menunggu-1', 'disetujui-2', 'ditolak-3'])
  assert.deepEqual(sortReprints(items, 'admin').map(row => row.id), ['disetujui-2', 'menunggu-4', 'menunggu-1', 'ditolak-3'])
})

test('pengajuan surat jalan dan status batal berlabel, batal diurutkan sesudah yang masih terbuka', () => {
  assert.equal(REPRINT_KIND_LABEL.sj, 'Cetak ulang surat jalan')
  assert.equal(reprintStatusText({ ...item('batal', '1'), kind: 'sj' }), 'Batal, surat jalan dibatalkan')
  const items = [item('batal', '9'), item('menunggu', '1'), item('sebagian', '3'), item('disetujui', '2')]
  assert.deepEqual(
    sortReprints(items, 'admin').map(entry => entry.status),
    ['disetujui', 'sebagian', 'menunggu', 'batal'],
  )
})

const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, offset) => from + offset)

const cartonsOf = ({ total, printed, shipped = [] }: { total: number; printed: number[]; shipped?: number[] }) => range(1, total).map(index => ({ index, printed: printed.includes(index), shipped: shipped.includes(index) }))

test('rentang hanya berisi kardus yang pernah dicetak dan belum Terkirim', () => {
  const cartons = cartonsOf({ total: 30, printed: [20, 21, 22], shipped: [22] })
  assert.deepEqual(reprintTargets(cartons, 20, 23), { eligible: [20, 21], unprinted: [23], shipped: [22] })
  assert.deepEqual(reprintTargets(cartons, -5, 999).eligible, [20, 21])
  assert.deepEqual(reprintTargets(cartons, 23, 20), { eligible: [], unprinted: [], shipped: [] })
})

test('sisa izin: belum dipakai, tidak sedang ditanyakan, dan belum Terkirim', () => {
  assert.deepEqual(reprintLeft({ cartons: range(20, 25), used: [20, 21], pending: [22] }, new Set([24])), [23, 25])
  assert.equal(REPRINT_CHUNK, 50)
})

test('teks status cetak ulang', () => {
  assert.equal(reprintStatusText({ ...item('sebagian', '1'), cartons: range(20, 50), used: range(20, 35) }), 'Sebagian dicetak (16/31)')
  assert.equal(reprintStatusText(item('batal', '1')), 'Batal, PO di-reject atau dihapus')
  assert.equal(reprintStatusText({ ...item('batal', '1'), kind: 'batch' }), 'Batal, PO di-reject atau dihapus')
  assert.equal(reprintStatusText(item('menunggu', '1')), 'Menunggu Superadmin')
  assert.equal(reprintStatusText(item('disetujui', '1')), 'Disetujui, siap dicetak')
  assert.equal(reprintStatusText(item('dipakai', '1')), 'Sudah dicetak ulang')
})

test('teks rentang kardus', () => {
  assert.equal(rangesText([22, 20, 21, 30, 30]), '20–22, 30')
  assert.equal(cartonRanges([1, 2, 5], 25), '1–2, 5/25')
})
