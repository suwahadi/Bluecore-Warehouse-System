import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { CartonStatusKey } from '@/domain/packing/next-carton'
import { stockRowsOf, stockStatusOf, stockSummaryOf, stockTone, type StockCarton, type StockPo } from '@/domain/producer/stock'

const po = (overrides: Partial<StockPo> = {}): StockPo => ({
  producerId: 'p1',
  producer: 'Cantiga',
  product: 'Probiomax',
  variant: '500 ml',
  ean13: '8990000000011',
  qty: 50,
  perBox: 24,
  cartons: [],
  ...overrides,
})

const carton = (index: number, status: CartonStatusKey, closedAt: string | null = null): StockCarton => ({ index, status, closedAt })

test('dua PO ber-EAN sama digabung: jumlah PO, dipesan, dipacking dari kardus selesai dan terkirim, terkirim hanya kardus terkirim', () => {
  const rows = stockRowsOf([
    po({ qty: 50, cartons: [carton(1, 'terkirim'), carton(2, 'selesai'), carton(3, 'selesai')] }),
    po({ qty: 30, cartons: [carton(1, 'packing'), carton(2, 'siap')] }),
  ])
  assert.deepEqual(
    rows.map(row => [row.key, row.poCount, row.ordered, row.packed, row.shipped, row.status]),
    [['p1:8990000000011', 2, 80, 50, 24, 'Proses packing']],
  )
})

test('tanpa EAN dikelompokkan per nama dan ukuran; EAN berbeda, produsen berbeda, dan PO tanpa EAN tidak digabung', () => {
  const rows = stockRowsOf([po(), po({ ean13: null }), po({ ean13: null, qty: 10 }), po({ producerId: 'p2', producer: 'Bina' })])
  assert.deepEqual(
    rows.map(row => [row.producer, row.key, row.ean13, row.poCount, row.ordered]),
    [
      ['Bina', 'p2:8990000000011', '8990000000011', 1, 50],
      ['Cantiga', 'p1:8990000000011', '8990000000011', 1, 50],
      ['Cantiga', 'p1:Probiomax|500 ml', null, 2, 60],
    ],
  )
})

test('urutan baris: produsen, produk, ukuran', () => {
  const rows = stockRowsOf([
    po({ product: 'Zinc', variant: '1 L', ean13: '1' }),
    po({ product: 'Amino', variant: '500 ml', ean13: '2' }),
    po({ product: 'Amino', variant: '1 L', ean13: '3' }),
    po({ producerId: 'p2', producer: 'Bina', ean13: '4' }),
  ])
  assert.deepEqual(
    rows.map(row => `${row.producer} ${row.product} ${row.variant}`),
    ['Bina Probiomax 500 ml', 'Cantiga Amino 1 L', 'Cantiga Amino 500 ml', 'Cantiga Zinc 1 L'],
  )
})

test('isi kardus tidak negatif saat qty PO turun setelah dicetak', () => {
  const [row] = stockRowsOf([po({ qty: 30, perBox: 24, cartons: [carton(3, 'selesai')] })])
  assert.equal(row?.packed, 0)
})

test('status mengikuti dipesan, dipacking, terkirim', () => {
  assert.deepEqual(
    [stockStatusOf(10, 0, 0), stockStatusOf(10, 4, 0), stockStatusOf(10, 10, 0), stockStatusOf(10, 12, 3), stockStatusOf(10, 10, 10)],
    ['Belum dipacking', 'Proses packing', 'Selesai packing', 'Selesai packing', 'Terkirim'],
  )
  assert.deepEqual(
    (['Belum dipacking', 'Proses packing', 'Selesai packing', 'Terkirim'] as const).map(stockTone),
    ['ready', 'ready', 'done', 'done'],
  )
})

test('terakhir dipacking adalah waktu tutup kardus terbaru', () => {
  const [row] = stockRowsOf([po({ cartons: [carton(1, 'selesai', '2026-12-01T03:00:00.000Z'), carton(2, 'terkirim', '2026-12-02T03:00:00.000Z'), carton(3, 'packing')] })])
  assert.equal(row?.lastPacked, '2026-12-02T03:00:00.000Z')
  assert.equal(stockRowsOf([po()])[0]?.lastPacked, null)
})

test('ringkasan produsen: produk, dipesan, kardus selesai dari rencana, kardus terkirim, terakhir dipacking', () => {
  const summary = stockSummaryOf([
    po({ qty: 50, perBox: 24, cartons: [carton(1, 'terkirim', '2026-12-02T03:00:00.000Z'), carton(2, 'selesai', '2026-12-01T03:00:00.000Z'), carton(3, 'packing')] }),
    po({ qty: 30, perBox: 24 }),
    po({ ean13: '8990000000028', qty: 10, perBox: null }),
  ])
  assert.deepEqual(summary, { products: 2, ordered: 90, cartonsDone: 2, cartonsTotal: 5, cartonsShipped: 1, lastPacked: '2026-12-02T03:00:00.000Z' })
})

test('ringkasan tanpa PO', () => {
  assert.deepEqual(stockSummaryOf([]), { products: 0, ordered: 0, cartonsDone: 0, cartonsTotal: 0, cartonsShipped: 0, lastPacked: null })
})
