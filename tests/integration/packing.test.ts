import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eq, inArray } from 'drizzle-orm'
import { cartonBarcode14, poBarcodeText, spacedCartonBarcode } from '@/domain/po/barcode'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { cartonLacks, cartonPrints, cartons, packingCancellations, productionJobs } from '@/server/db/schema'
import { newId } from '@/server/security'
import { listPurchaseOrders, purchaseOrderDetail } from '@/server/services/po-service'
import { AppError } from '@/domain/errors'
import { cancelPacking, closeCarton, openCarton, packableCount, reportHold, retargetCarton, stationOverview, touchCarton, unpackCarton } from '@/server/services/packing-service'
import { markPrepared, PROBIOMAX_SNAPSHOT } from '../support/production'
import { contextOf, PACKING_NOW, packOne, packingSetup, recordingFor, secondStaff } from '../support/packing'
import { confirmStepUp, signedIn } from './flows'
import { auditCount, createProducer, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000007', ip: '10.0.0.11', userAgent: 'integration-test' }
const NOW = PACKING_NOW

test('kardus tercetak belum punya data packing', async () => {
  const { staff } = await packingSetup()
  assert.equal(staff.stationCode, 'ST-01')
  const [carton] = await db().select({ status: cartons.status, packingBy: cartons.packingBy, recording: cartons.recording }).from(cartons).where(eq(cartons.index, 1))
  assert.deepEqual(carton, { status: 'siap', packingBy: null, recording: null })
})

test('Staf membuka kardus lewat BARCODE KARDUS dan kardus terkunci untuknya', async () => {
  const { staff, cantigaId, printed } = await packingSetup()
  const opened = await openCarton(staff, { text: printed[0]!.barcode! }, meta, NOW)
  assert.deepEqual([opened.carton.code, opened.carton.qty, opened.carton.bn, opened.carton.ed, opened.carton.label], ['CNTG-26-0001-001', 15, 'PX/2/261117-01', '17/11/28', null])
  assert.deepEqual(opened.carton.poCartons.slice(0, 5), [
    { index: 1, status: 'packing', qty: 15, scanned: null },
    { index: 2, status: 'siap', qty: 15, scanned: null },
    { index: 3, status: 'siap', qty: 15, scanned: null },
    { index: 4, status: 'belum', qty: 15, scanned: null },
    { index: 5, status: 'belum', qty: 15, scanned: null },
  ])
  const other = await secondStaff(cantigaId, 'Staf Dua', 'ST-02')
  await assert.rejects(openCarton(other, { text: printed[0]!.barcode! }, meta, NOW), { message: 'Kardus ini sedang dikerjakan Staf Satu di ST-01.' })
})

test('dua Staf scan kardus yang sama bersamaan: hanya satu yang membuka', async () => {
  const { staff, cantigaId, printed } = await packingSetup()
  const other = await secondStaff(cantigaId, 'Staf Dua', 'ST-02')
  const results = await Promise.allSettled([staff, other].map(ctx => openCarton(ctx, { text: printed[0]!.barcode! }, meta, NOW)))
  assert.deepEqual(results.map(result => result.status).sort(), ['fulfilled', 'rejected'])
  const rejected = results.find(result => result.status === 'rejected')
  assert.match(String(rejected?.status === 'rejected' ? rejected.reason.message : ''), /^Kardus ini sedang dikerjakan Staf (Satu|Dua) di ST-0[12].$/)
})

test('akun yang sama membuka lagi kardusnya, layar lama ditolak', async () => {
  const { staff, printed } = await packingSetup()
  const first = await openCarton(staff, { text: printed[0]!.barcode! }, meta, NOW)
  const second = await openCarton(staff, { text: printed[0]!.barcode! }, meta, NOW)
  assert.notEqual(first.openId, second.openId)
  await assert.rejects(touchCarton(staff, first.carton.id, first.openId, NOW), { message: 'Kardus ini tidak sedang dikerjakan akun Anda.' })
  await touchCarton(staff, second.carton.id, second.openId, NOW)
})

test('kunci diperpanjang tanda hidup dan habis 20 menit tanpa aktivitas', async () => {
  const { staff, cantigaId, printed } = await packingSetup()
  const other = await secondStaff(cantigaId, 'Staf Dua', 'ST-02')
  const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)
  const opened = await openCarton(staff, { text: printed[0]!.barcode! }, meta, NOW)
  await touchCarton(staff, opened.carton.id, opened.openId, at(15))
  await assert.rejects(openCarton(other, { text: printed[0]!.barcode! }, meta, at(30)), /sedang dikerjakan/)
  await openCarton(other, { text: printed[0]!.barcode! }, meta, at(35))
  assert.equal(await auditCount('packing.taken_over'), 1)
})

test('kardus produsen lain, nomor PO ketik, barcode berspasi, dan BN yang tidak cocok', async () => {
  const { staff, printed } = await packingSetup()
  await assert.rejects(openCarton(staff, { text: cartonBarcode14({ manufacturerNo: 4, serial: 1, issuedYear: '2026', batch: 1, index: 1 }) }, meta, NOW), { message: 'Barcode kardus ini belum dikenal: label belum dicetak admin atau milik produsen lain.' })
  await assert.rejects(openCarton(staff, { text: cartonBarcode14({ manufacturerNo: 2, serial: 1, issuedYear: '2026', batch: 2, index: 4 }) }, meta, NOW), { message: 'Barcode kardus Kardus 4/25 tidak cocok dengan BN di sistem. Lapor admin.' })
  await assert.rejects(openCarton(staff, { text: cartonBarcode14({ manufacturerNo: 2, serial: 1, issuedYear: '2026', batch: 1, index: 5 }) }, meta, NOW), { message: 'Label kardus ini belum dicetak admin atau milik produsen lain.' })
  assert.equal((await openCarton(staff, { text: spacedCartonBarcode(printed[1]!.barcode!) }, meta, NOW)).carton.index, 2)
  await assert.rejects(openCarton(staff, { text: '0099' }, meta, NOW), { message: 'PO 0099 tidak ditemukan atau labelnya belum disiapkan admin.' })
  await assert.rejects(openCarton(staff, { text: '12345' }, meta, NOW), { message: 'Ini bukan barcode NOMER PO di label kardus.' })
})

test('scan NOMOR PO membuka kardus berikutnya; dua Staf bersamaan mendapat kardus berbeda', async () => {
  const { staff, cantigaId } = await packingSetup()
  const other = await secondStaff(cantigaId, 'Staf Dua', 'ST-02')
  const text = poBarcodeText('PO.001/CNTG/FLEXO/2026')
  const opened = await Promise.all([staff, other].map(ctx => openCarton(ctx, { text }, meta, NOW)))
  assert.deepEqual(opened.map(item => item.carton.index).sort(), [1, 2])
  const again = await openCarton(staff, { text: '0001' }, meta, NOW)
  assert.equal(again.carton.id, opened[0]!.carton.id)
  assert.equal((await openCarton(staff, { text: 'po.001/cntg/flexo/2026' }, meta, NOW)).carton.id, opened[0]!.carton.id)
})

test('scan NOMOR PO tanpa kardus siap: dikerjakan staf lain, belum dicetak', async () => {
  const { staff, cantigaId, printed } = await packingSetup({ printTo: 2 })
  const other = await secondStaff(cantigaId, 'Staf Dua', 'ST-02')
  await packOne(staff, printed[0]!)
  await openCarton(other, { text: printed[1]!.barcode! }, meta, NOW)
  await assert.rejects(openCarton(staff, { text: '0001' }, meta, NOW), { message: 'Kardus PO.001/CNTG/FLEXO/2026 berikutnya sedang dikerjakan staf lain atau belum ada label tercetak. Lapor admin.' })
  const second = await openCarton(other, { text: printed[1]!.barcode! }, meta, NOW)
  await closeCarton(other, second.carton.id, second.openId, { labelText: printed[1]!.barcode!, scanned: 15, weightGrams: 12550, recording: recordingFor(second.carton.code, NOW), weightConfirmation: null }, meta, NOW)
  await assert.rejects(openCarton(staff, { text: '0001' }, meta, NOW), { message: 'Label kardus PO.001/CNTG/FLEXO/2026 berikutnya belum dicetak admin (2 dari 25 kardus selesai).' })
})

test('scan BARCODE KARDUS yang sudah selesai membuka kardus berikutnya dan stikernya dipakai untuk menutup', async () => {
  const { staff, printed } = await packingSetup()
  await packOne(staff, printed[0]!)
  const next = await openCarton(staff, { text: printed[0]!.barcode! }, meta, NOW)
  assert.deepEqual([next.carton.index, next.carton.label], [2, printed[0]!.barcode])
  const closed = await closeCarton(staff, next.carton.id, next.openId, { labelText: spacedCartonBarcode(printed[0]!.barcode!), scanned: 15, weightGrams: 12550, recording: recordingFor(next.carton.code, NOW), weightConfirmation: null }, meta, NOW)
  assert.equal(closed.message, 'Kardus 2 dari 25 tersimpan.')
})

test('pindah ke kardus fisik lain dari PO yang sama saat menutup', async () => {
  const { staff, cantigaId, admin, printed } = await packingSetup()
  const other = await secondStaff(cantigaId, 'Staf Dua', 'ST-02')
  const one = await openCarton(staff, { text: printed[0]!.barcode! }, meta, NOW)
  const recording = recordingFor(one.carton.code, NOW)
  await assert.rejects(closeCarton(staff, one.carton.id, one.openId, { labelText: printed[1]!.barcode!, scanned: 15, weightGrams: 12550, recording, weightConfirmation: null }, meta, NOW), { message: 'Untuk menutup, scan BARCODE KARDUS di stiker PRODUKSI kardus ini.' })
  await openCarton(other, { text: printed[2]!.barcode! }, meta, NOW)
  await assert.rejects(retargetCarton(staff, one.carton.id, { openId: one.openId, labelText: printed[2]!.barcode! }, meta, NOW), { message: 'Kardus ini sudah selesai dipacking atau sedang dikerjakan. Ambil stiker kardus lain.' })
  const maxicure = (await listPurchaseOrders(admin, NOW)).find(item => item.number === 'PO.002/CNTG/FLEXO/2026')
  assert.ok(maxicure)
  await assert.rejects(retargetCarton(staff, one.carton.id, { openId: one.openId, labelText: cartonBarcode14({ manufacturerNo: 2, serial: 2, issuedYear: '2026', batch: 1, index: 1 }) }, meta, NOW), { message: 'Kode kardus ini milik PO lain. Scan kode kardus PO.001/CNTG/FLEXO/2026.' })
  const moved = await retargetCarton(staff, one.carton.id, { openId: one.openId, labelText: printed[1]!.barcode! }, meta, NOW)
  assert.equal(moved.carton.index, 2)
  assert.equal(moved.carton.labelWeightGrams, 12550)
  assert.notEqual(moved.openId, one.openId)
  const [left] = await db().select({ status: cartons.status, packingBy: cartons.packingBy }).from(cartons).where(eq(cartons.id, one.carton.id))
  assert.deepEqual(left, { status: 'siap', packingBy: null })
  assert.equal((await db().select().from(cartonLacks)).length, 0)
  await closeCarton(staff, moved.carton.id, moved.openId, { labelText: printed[1]!.barcode!, scanned: 15, weightGrams: 12550, recording: recordingFor(moved.carton.code, NOW), weightConfirmation: null }, meta, NOW)
  assert.equal(await auditCount('packing.retargeted'), 1)
})

test('PO dengan perubahan yang belum disimpan ulang tidak bisa dipacking', async () => {
  const { staff, printed } = await packingSetup()
  await db().update(productionJobs).set({ snapshot: { ...PROBIOMAX_SNAPSHOT, qty: 400 } })
  await assert.rejects(openCarton(staff, { text: printed[0]!.barcode! }, meta, NOW), { message: 'PO berubah di Bluecore: qty 400 menjadi 375. Simpan ulang tanggal produksi supaya memakai data baru.' })
})

test('Superadmin ditolak, Staf tanpa stasiun diminta menghubungi Admin', async () => {
  const { cantigaId, superadminCtx } = await packingSetup()
  await assert.rejects(openCarton(superadminCtx, { text: '0001' }, meta, NOW), { code: 'FORBIDDEN', message: 'Superadmin melihat tanpa mengubah.' })
  const noStation = await contextOf((await signedIn('staff', 'Staf Tanpa Meja', cantigaId)).cookie)
  await assert.rejects(openCarton(noStation, { text: '0001' }, meta, NOW), { message: 'Akun ini belum punya stasiun packing aktif. Minta Admin mengatur stasiun di Akun & Stasiun, lalu masuk lagi.' })
})

test('panel stasiun: kardus pending produsen dan jumlahnya', async () => {
  const { staff } = await packingSetup()
  const overview = await stationOverview(staff, NOW)
  assert.deepEqual([overview.station, overview.pendingTotal, overview.pending.map(row => row.index), overview.doneToday], ['ST-01', 3, [1, 2, 3], []])
})

test('Hold barang dicatat dengan BN kardus yang terbuka', async () => {
  const { staff, printed } = await packingSetup()
  const one = await openCarton(staff, { text: printed[0]!.barcode! }, meta, NOW)
  await assert.rejects(reportHold(staff, one.carton.id, one.openId, { qty: 1, reason: 'ab' }, meta, NOW), { message: 'Isi alasan Hold.' })
  assert.equal((await reportHold(staff, one.carton.id, one.openId, { qty: 1, reason: 'botol penyok' }, meta, NOW)).message, 'Hold 1 pcs BN PX/2/261117-01 dilaporkan ke Admin. Pisahkan, jangan masuk kardus.')
  assert.equal(await auditCount('packing.hold_reported'), 1)
})

test('batal mengembalikan kardus ke antrean; barang kurang tercatat', async () => {
  const { staff, printed } = await packingSetup()
  const one = await openCarton(staff, { text: printed[0]!.barcode! }, meta, NOW)
  await cancelPacking(staff, one.carton.id, one.openId, { scanned: 12, lack: true }, meta, NOW)
  const [carton] = await db().select({ status: cartons.status, packingBy: cartons.packingBy }).from(cartons).where(eq(cartons.id, one.carton.id))
  assert.deepEqual(carton, { status: 'siap', packingBy: null })
  assert.equal((await db().select().from(cartonLacks)).length, 1)
  assert.equal((await openCarton(staff, { text: printed[0]!.barcode! }, meta, NOW)).carton.id, one.carton.id)
  await assert.rejects(cancelPacking(staff, one.carton.id, one.openId, { scanned: 0, lack: false }, meta, NOW), { message: 'Kardus ini tidak sedang dikerjakan akun Anda.' })
  assert.equal(await auditCount('packing.cancelled'), 1)
})

test('tutup kardus: isi, berat, dan rekaman diperiksa, lalu Siap kirim', async () => {
  const { staff, printed } = await packingSetup()
  const one = await openCarton(staff, { text: printed[0]!.barcode! }, meta, NOW)
  const recording = recordingFor(one.carton.code, NOW)
  await assert.rejects(closeCarton(staff, one.carton.id, one.openId, { labelText: one.carton.barcode ?? '', scanned: 14, weightGrams: 12550, recording, weightConfirmation: null }, meta, NOW), { message: 'Isi belum lengkap: 14 dari 15 pcs.' })
  await assert.rejects(closeCarton(staff, one.carton.id, one.openId, { labelText: one.carton.barcode ?? '', scanned: 15, weightGrams: 0, recording, weightConfirmation: null }, meta, NOW), { message: 'Isi berat kardus.' })
  await assert.rejects(closeCarton(staff, one.carton.id, one.openId, { labelText: one.carton.barcode ?? '', scanned: 15, weightGrams: 12550, recording: { ...recording, bytes: 0 }, weightConfirmation: null }, meta, NOW), { message: 'Rekaman belum tersimpan.' })
  const closed = await closeCarton(staff, one.carton.id, one.openId, { labelText: one.carton.barcode ?? '', scanned: 15, weightGrams: 12550, recording, weightConfirmation: null }, meta, NOW)
  assert.equal(closed.message, 'Kardus 1 dari 25 tersimpan.')
  const [stored] = await db().select().from(cartons).where(eq(cartons.id, one.carton.id))
  assert.deepEqual([stored?.weightCheck, stored?.weightLabelGrams, stored?.weightConfirmedAt], ['sesuai', 12550, null])
  const again = await closeCarton(staff, one.carton.id, one.openId, { labelText: one.carton.barcode ?? '', scanned: 15, weightGrams: 12550, recording, weightConfirmation: null }, meta, NOW)
  assert.equal(again.message, closed.message)
  assert.equal(await auditCount('packing.closed'), 1)
  await assert.rejects(closeCarton(staff, one.carton.id, one.openId, { labelText: one.carton.barcode ?? '', scanned: 15, weightGrams: 12550, recording: recordingFor(one.carton.code, NOW), weightConfirmation: null }, meta, NOW), { message: 'Kardus ini sudah selesai dipacking oleh Staf Satu dan siap kirim.' })
  const overview = await stationOverview(staff, NOW)
  assert.deepEqual([overview.doneToday.map(row => [row.index, row.weightGrams]), overview.pendingTotal], [[[1, 12550]], 2])
})

test('tutup dari layar lama atau akun lain ditolak; tutup setelah 25 menit tanpa pengambilalihan berhasil', async () => {
  const { staff, cantigaId, printed } = await packingSetup()
  const other = await secondStaff(cantigaId, 'Staf Dua', 'ST-02')
  const first = await openCarton(staff, { text: printed[0]!.barcode! }, meta, NOW)
  const second = await openCarton(staff, { text: printed[0]!.barcode! }, meta, NOW)
  const input = { scanned: 15, weightGrams: 12550, recording: recordingFor(first.carton.code, NOW), labelText: first.carton.barcode ?? '', weightConfirmation: null }
  await assert.rejects(closeCarton(staff, first.carton.id, first.openId, input, meta, NOW), { message: 'Kardus ini tidak sedang dikerjakan akun Anda.' })
  await assert.rejects(closeCarton(other, second.carton.id, second.openId, input, meta, NOW), { message: 'Kardus ini tidak sedang dikerjakan akun Anda.' })
  const later = new Date(NOW.getTime() + 25 * 60_000)
  assert.ok(await closeCarton(staff, second.carton.id, second.openId, input, meta, later))
})

test('semua kardus PO ditutup: PO Siap kirim dan Kardus selesai terisi', async () => {
  const { staff, admin, po, printed } = await packingSetup({ printTo: 25 })
  for (const sticker of printed) {
    const opened = await openCarton(staff, { text: sticker.barcode! }, meta, NOW)
    await closeCarton(staff, opened.carton.id, opened.openId, { labelText: opened.carton.barcode ?? '', scanned: opened.carton.qty, weightGrams: 12550, recording: recordingFor(opened.carton.code, NOW), weightConfirmation: null }, meta, NOW)
  }
  const item = (await listPurchaseOrders(admin, NOW)).find(row => row.id === po.id)
  assert.deepEqual([item?.status, item?.cartonsDone, item?.cartonsLeft], ['Selesai packing', 25, 0])
  await assert.rejects(openCarton(staff, { text: '0001' }, meta, NOW), { message: 'Semua kardus PO.001/CNTG/FLEXO/2026 sudah selesai dipacking.' })
})

test('detail PO memuat Hold, catatan, kolom Packing, dan status Proses', async () => {
  const { staff, admin, po, printed } = await packingSetup()
  const one = await openCarton(staff, { text: printed[0]!.barcode! }, meta, NOW)
  await reportHold(staff, one.carton.id, one.openId, { qty: 1, reason: 'botol penyok' }, meta, NOW)
  await closeCarton(staff, one.carton.id, one.openId, { labelText: one.carton.barcode ?? '', scanned: 15, weightGrams: 12550, recording: recordingFor(one.carton.code, NOW), weightConfirmation: null }, meta, NOW)
  const two = await openCarton(staff, { text: printed[1]!.barcode! }, meta, NOW)
  await cancelPacking(staff, two.carton.id, two.openId, { scanned: 12, lack: true }, meta, NOW)
  await openCarton(staff, { text: printed[2]!.barcode! }, meta, NOW)
  const detail = await purchaseOrderDetail(admin, po.id, NOW)
  assert.deepEqual(detail.numbers, { asked: 375, packed: 15, held: 1, left: 360 })
  const lines = [
    'Hold barang 1 pcs BN PX/2/261117-01: botol penyok. Dilaporkan Staf Satu',
    'Kardus 2: isi 15, discan 12 (kurang 3), dilaporkan Staf Satu',
  ]
  assert.deepEqual(detail.packingNotes, lines)
  assert.deepEqual(detail.notes.slice(-2), lines)
  assert.deepEqual(detail.job?.cartons.slice(0, 3).map(row => [row.status, row.packing]), [
    ['Selesai packing', { by: 'Staf Satu', done: true, weightGrams: 12550, at: NOW.toISOString(), weightCheck: 'sesuai', labelGrams: 12550, diffGrams: 0, confirmedAt: null }],
    ['Siap packing', null],
    ['Dipacking', { by: 'Staf Satu', done: false, weightGrams: null, at: null, weightCheck: null, labelGrams: null, diffGrams: null, confirmedAt: null }],
  ])
  assert.equal(detail.status, 'Proses packing')
})

test('beranda Staf menghitung kardus siap dipacking', async () => {
  const { staff, printed } = await packingSetup()
  assert.equal(await packableCount(staff), 3)
  const one = await openCarton(staff, { text: printed[0]!.barcode! }, meta, NOW)
  assert.equal(await packableCount(staff), 3)
  await closeCarton(staff, one.carton.id, one.openId, { labelText: one.carton.barcode ?? '', scanned: 15, weightGrams: 12550, recording: recordingFor(one.carton.code, NOW), weightConfirmation: null }, meta, NOW)
  assert.equal(await packableCount(staff), 2)
})

test('kardus tercetak milik produsen lain tidak pernah terbuka', async () => {
  const { staff } = await packingSetup()
  const otherProducer = await createProducer('TBBS', 'Tiga Berkah', 'active', { manufacturerNo: 4 })
  const job = await markPrepared(otherProducer, 'PO.002/TBBS/FLEXO/2026', { ...PROBIOMAX_SNAPSHOT, number: 'PO.002/TBBS/FLEXO/2026' }, staff.userId)
  const cartonId = newId()
  const barcode = cartonBarcode14({ manufacturerNo: 4, serial: 2, issuedYear: '2026', batch: 1, index: 1 })
  await db().insert(cartons).values({ id: cartonId, jobId: job, index: 1, code: 'TBBS-26-0002-001', createdAt: NOW })
  await db().insert(cartonPrints).values({ id: newId(), cartonId, runId: newId(), printedAt: NOW, printedBy: staff.userId, reason: null, barcode })
  await assert.rejects(openCarton(staff, { text: barcode }, meta, NOW), { message: 'Barcode kardus ini belum dikenal: label belum dicetak admin atau milik produsen lain.' })
  await assert.rejects(openCarton(staff, { text: 'TBBS-26-0002-001' }, meta, NOW), { message: 'Label kardus ini belum dicetak admin atau milik produsen lain.' })
})

test('qty Hold paling banyak sebesar qty PO', async () => {
  const { staff, printed } = await packingSetup()
  const one = await openCarton(staff, { text: printed[0]!.barcode! }, meta, NOW)
  await assert.rejects(reportHold(staff, one.carton.id, one.openId, { qty: 376, reason: 'botol penyok' }, meta, NOW), { message: 'Qty Hold paling banyak 375 pcs.' })
})

test('tutup kardus menyimpan scan salah dan ketik manual; kios lama tanpa angka tetap diterima', async () => {
  const { staff, printed } = await packingSetup()
  const counted = await packOne(staff, printed[0]!, PACKING_NOW, { wrongScans: 2, typedInputs: 1 })
  const legacy = await packOne(staff, printed[1]!)
  const rows = await db().select({ id: cartons.id, wrong: cartons.wrongScans, typed: cartons.typedInputs }).from(cartons).where(inArray(cartons.id, [counted.id, legacy.id]))
  assert.deepEqual(new Map(rows.map(row => [row.id, [row.wrong, row.typed]])), new Map([
    [counted.id, [2, 1]],
    [legacy.id, [null, null]],
  ]))
})

test('Admin membatalkan packing kardus yang selesai dengan alasan dan konfirmasi password', async () => {
  const { staff, staffCookie, adminCookie, printed } = await packingSetup()
  const closed = await packOne(staff, printed[0]!, PACKING_NOW, { wrongScans: 1, typedInputs: 1 })
  const admin = await contextOf(adminCookie)
  await assert.rejects(unpackCarton(admin, closed.id, { reason: 'isi tertukar', packedAt: PACKING_NOW.toISOString() }, meta, PACKING_NOW), (error: unknown) => error instanceof AppError && error.code === 'STEP_UP_REQUIRED')
  await confirmStepUp(adminCookie)
  const fresh = await contextOf(adminCookie)
  await assert.rejects(unpackCarton(fresh, closed.id, { reason: 'ab', packedAt: PACKING_NOW.toISOString() }, meta, PACKING_NOW), { message: 'Isi alasan pembatalan.' })
  await assert.rejects(unpackCarton(fresh, printed[1] ? (await openCarton(staff, { text: printed[1].barcode ?? '' }, meta, PACKING_NOW)).carton.id : '', { reason: 'isi tertukar', packedAt: PACKING_NOW.toISOString() }, meta, PACKING_NOW), { message: 'Hanya kardus Selesai packing yang dapat dibatalkan.' })
  const detail = await unpackCarton(fresh, closed.id, { reason: 'isi tertukar', packedAt: PACKING_NOW.toISOString() }, meta, PACKING_NOW)
  const row = detail.job?.cartons.find(carton => carton.index === closed.index)
  assert.deepEqual([row?.status, row?.packing, row?.cancellations.map(item => [item.by, item.reason])], ['Siap packing', null, [['Admin Cantiga', 'isi tertukar']]])
  assert.equal(await auditCount('packing.unpacked'), 1)
  const [cleared] = await db().select({ label: cartons.weightLabelGrams, check: cartons.weightCheck, confirmedAt: cartons.weightConfirmedAt, wrong: cartons.wrongScans, typed: cartons.typedInputs }).from(cartons).where(eq(cartons.id, closed.id))
  assert.deepEqual(cleared, { label: null, check: null, confirmedAt: null, wrong: null, typed: null })
  const [cancelled] = await db().select({ recording: packingCancellations.recording }).from(packingCancellations).where(eq(packingCancellations.cartonId, closed.id))
  assert.equal((cancelled?.recording as { weight?: { check: string } } | null)?.weight?.check, 'sesuai')
  await assert.rejects(unpackCarton(await contextOf(staffCookie), closed.id, { reason: 'isi tertukar', packedAt: PACKING_NOW.toISOString() }, meta, PACKING_NOW), (error: unknown) => error instanceof AppError && error.code === 'FORBIDDEN')
  const reopened = await openCarton(staff, { text: printed[0]!.barcode ?? '' }, meta, PACKING_NOW)
  assert.equal(reopened.carton.id, closed.id)
})

test('Batalkan packing dari layar lama ditolak bila kardus sudah dipacking ulang', async () => {
  const { staff, adminCookie, printed } = await packingSetup()
  const first = await packOne(staff, printed[0]!)
  await confirmStepUp(adminCookie)
  const admin = await contextOf(adminCookie)
  await unpackCarton(admin, first.id, { reason: 'isi tertukar', packedAt: PACKING_NOW.toISOString() }, meta, PACKING_NOW)
  const later = new Date(PACKING_NOW.getTime() + 30 * 60_000)
  await packOne(staff, printed[0]!, later)
  await assert.rejects(unpackCarton(admin, first.id, { reason: 'isi tertukar', packedAt: PACKING_NOW.toISOString() }, meta, later), { message: 'Rekaman packing telah berubah. Periksa kembali kardus ini.' })
  const detail = await unpackCarton(admin, first.id, { reason: 'isi tertukar lagi', packedAt: later.toISOString() }, meta, later)
  assert.equal(detail.job?.cartons[0]?.cancellations.length, 2)
})

test('berat menyimpang harus dikonfirmasi dengan kasus dan berat label yang sama', async () => {
  const { staff, admin, po, printed } = await packingSetup()
  const one = await openCarton(staff, { text: printed[0]!.barcode! }, meta, NOW)
  assert.equal(one.carton.labelWeightGrams, 12550)
  const base = { labelText: one.carton.barcode ?? '', scanned: 15, weightGrams: 12900, recording: recordingFor(one.carton.code, NOW) }
  const mismatch = { message: 'BERAT TIDAK SESUAI (selisih +350 g). Tampilkan isi kardus ke kamera dengan jelas, lalu tekan Enter.' }
  await assert.rejects(closeCarton(staff, one.carton.id, one.openId, { ...base, weightConfirmation: null }, meta, NOW), mismatch)
  await assert.rejects(closeCarton(staff, one.carton.id, one.openId, { ...base, weightConfirmation: { check: 'manual', labelGrams: null } }, meta, NOW), mismatch)
  await assert.rejects(closeCarton(staff, one.carton.id, one.openId, { ...base, weightConfirmation: { check: 'menyimpang', labelGrams: 12000 } }, meta, NOW), mismatch)
  await closeCarton(staff, one.carton.id, one.openId, { ...base, weightConfirmation: { check: 'menyimpang', labelGrams: 12550 } }, meta, NOW)
  const [row] = await db().select().from(cartons).where(eq(cartons.id, one.carton.id))
  assert.deepEqual(
    [row?.weightGrams, row?.weightLabelGrams, row?.weightCheck, row?.weightConfirmedAt?.toISOString(), row?.recording?.weight],
    [12900, 12550, 'menyimpang', NOW.toISOString(), { check: 'menyimpang', labelGrams: 12550, diffGrams: 350, confirmedAt: NOW.toISOString() }],
  )
  const packing = (await purchaseOrderDetail(admin, po.id, NOW)).job?.cartons.find(item => item.index === 1)?.packing
  assert.deepEqual([packing?.weightCheck, packing?.labelGrams, packing?.diffGrams, packing?.confirmedAt], ['menyimpang', 12550, 350, NOW.toISOString()])
})

test('kardus yang dicetak tanpa berat masuk jalur manual dan tetap bisa ditutup', async () => {
  const { staff, printed } = await packingSetup()
  await db().update(cartonPrints).set({ weightGrams: null })
  const one = await openCarton(staff, { text: printed[0]!.barcode! }, meta, NOW)
  assert.equal(one.carton.labelWeightGrams, null)
  const base = { labelText: one.carton.barcode ?? '', scanned: 15, weightGrams: 8400, recording: recordingFor(one.carton.code, NOW) }
  await assert.rejects(closeCarton(staff, one.carton.id, one.openId, { ...base, weightConfirmation: null }, meta, NOW), {
    message: 'Berat 8.400 gram. Pastikan angka timbangan dan isi kardus terlihat di kamera dan berat sudah ditulis di label, lalu tekan Enter sekali lagi.',
  })
  await closeCarton(staff, one.carton.id, one.openId, { ...base, weightConfirmation: { check: 'manual', labelGrams: null } }, meta, NOW)
  const [row] = await db().select().from(cartons).where(eq(cartons.id, one.carton.id))
  assert.deepEqual([row?.weightCheck, row?.weightLabelGrams], ['manual', null])
})
