import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deleteBlocker, rejectBlocker, type ClosureCarton } from '@/domain/po/closure'

const carton = (index: number, overrides: Partial<ClosureCarton> = {}): ClosureCarton => ({ index, status: 'siap', shipmentId: null, station: null, ...overrides })
const packing = (index: number, station: string | null): ClosureCarton => carton(index, { status: 'packing', station })
const shipped = (index: number): ClosureCarton => carton(index, { status: 'terkirim', shipmentId: 'sj-1' })
const onShipment = (index: number): ClosureCarton => carton(index, { status: 'selesai', shipmentId: 'sj-2' })

test('urutan penolakan hapus: packing, lalu Terkirim, lalu surat jalan', () => {
  assert.equal(deleteBlocker([packing(12, 'ST-01'), shipped(1)]), 'Ada kardus yang sedang dipacking. Tunggu sampai sesi packing selesai. (Kardus 12 di ST-01)')
  assert.equal(deleteBlocker([shipped(1), onShipment(2)]), 'PO ini sudah punya kardus terkirim. Gunakan Reject PO.')
  assert.equal(deleteBlocker([onShipment(2)]), 'PO ini ada di surat jalan. Batalkan surat jalannya dulu.')
  assert.equal(deleteBlocker([carton(1), carton(2, { status: 'selesai' })]), null)
  assert.equal(deleteBlocker([]), null)
})

test('Reject hanya ditahan kardus yang sedang dipacking, semua kardusnya disebut', () => {
  assert.equal(rejectBlocker([packing(1, 'ST-01'), packing(4, null)]), 'Ada kardus yang sedang dipacking. Tunggu sampai sesi packing selesai, lalu reject lagi. (Kardus 1 di ST-01, Kardus 4)')
  assert.equal(rejectBlocker([shipped(1), onShipment(2), carton(3)]), null)
})
