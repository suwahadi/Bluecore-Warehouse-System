import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ShipmentCartonState, ShipmentDetail, ShipmentRow } from '@/domain/shipping/shipment'
import { judgeSjDocument, listMatch, matchSjCartons, resolveSjNumber, SJ_BLURRY } from '@/domain/shipping/sj-match'
import { readSjDocument, type SjDocument } from '@/domain/shipping/sj-text'

const NUMBER = 'SJ/CNTG/12-2026/008'
const PO_A = 'PO.0028/CNTG/FLEXO/2026'
const PO_B = 'PO.0031/CNTG/FLEXO/2026'

const carton = (id: string, index: number, pcs: number, state: ShipmentCartonState = 'dicetak') => ({ id, index, code: `CNTG-26-00${id.startsWith('a') ? '28' : '31'}-${String(index).padStart(3, '0')}`, state, pcs })

const detail: ShipmentDetail = {
  id: 's1',
  number: NUMBER,
  batch: null,
  status: 'siap_jalan',
  version: 3,
  files: [],
  pos: [
    { number: PO_A, product: 'Probiomax', variant: '500 ml', total: 25, cartons: [carton('a1', 1, 24), carton('a2', 2, 24), carton('a3', 3, 24), carton('a4', 4, 24, 'tidak_ikut'), carton('a5', 5, 24)] },
    { number: PO_B, product: 'Produk Uji', variant: '250 ml', total: 2, cartons: [carton('b1', 1, 12), carton('b2', 2, 6)] },
  ],
}

const doc = (ranges: Array<[string, number, number]>, extra: Partial<SjDocument> = {}): SjDocument => ({
  letters: 400,
  title: true,
  numbers: [NUMBER],
  parties: true,
  table: true,
  poNumbers: [...new Set(ranges.map(([po]) => po))],
  ranges: ranges.map(([po, index, total]) => ({ po, index, total })),
  codes: [],
  loose: [],
  ...extra,
})

const row = (id: string, number: string, status: ShipmentRow['status']): ShipmentRow => ({
  id,
  number,
  producer: { id: 'p1', code: 'CNTG', name: 'Cantiga' },
  status,
  batch: null,
  poNumbers: [],
  cartons: { printed: 1, delivered: 0, open: 1, withdrawn: 0 },
  printed: { at: '2026-12-11T03:00:00.000Z', by: 'Admin', note: null },
  delivered: null,
  cancelled: null,
  files: [],
  reprint: null,
  version: 1,
})

const statuses = (match: ReturnType<typeof matchSjCartons>) => match.pos.map(po => [po.number, po.rows.map(item => `${item.label} ${item.status} ${item.detail}`), po.missing])

test('semua kardus surat jalan terbaca: semua Cocok dengan pcs, Update boleh', () => {
  const match = matchSjCartons(detail, doc([[PO_A, 1, 25], [PO_A, 2, 25], [PO_A, 3, 25], [PO_A, 5, 25], [PO_B, 1, 2], [PO_B, 2, 2]]))
  assert.equal(match.ok, true)
  assert.deepEqual(match.matched, ['a1', 'a2', 'a3', 'a5', 'b1', 'b2'])
  assert.deepEqual(statuses(match), [
    [PO_A, ['Kardus 1/25 cocok 24 pcs', 'Kardus 2/25 cocok 24 pcs', 'Kardus 3/25 cocok 24 pcs', 'Kardus 5/25 cocok 24 pcs'], []],
    [PO_B, ['Kardus 1/2 cocok 12 pcs', 'Kardus 2/2 cocok 6 pcs'], []],
  ])
})

test('kardus surat jalan yang tidak terbaca masuk Belum ikut, Update tetap boleh', () => {
  const match = matchSjCartons(detail, doc([[PO_A, 1, 25], [PO_A, 2, 25], [PO_A, 3, 25], [PO_B, 1, 2], [PO_B, 2, 2]]))
  assert.equal(match.ok, true)
  assert.deepEqual(match.pos[0]?.missing, ['Kardus 5/25'])
  assert.equal(match.missing, 1)
})

test('kardus yang tidak tercetak di surat jalan ini ditandai dan Update diblokir', () => {
  const match = matchSjCartons(detail, doc([[PO_A, 4, 25], [PO_A, 5, 25]]))
  assert.equal(match.ok, false)
  assert.deepEqual(match.pos[0]?.rows.map(item => [item.label, item.status, item.detail]), [
    ['Kardus 4/25', 'luar', `Kardus ini tidak tercetak di ${NUMBER}`],
    ['Kardus 5/25', 'cocok', '24 pcs'],
  ])
})

test('nomor kardus di luar total PO atau total yang beda menjadi Tidak dikenal', () => {
  const match = matchSjCartons(detail, doc([[PO_A, 1, 25], [PO_B, 3, 2], [PO_A, 2, 30]]))
  assert.equal(match.ok, false)
  assert.deepEqual(match.unknown, [
    { label: `${PO_B} · Kardus 3/2`, detail: 'Tidak ada di surat jalan ini atau milik produsen lain' },
    { label: `${PO_A} · Kardus 2/30`, detail: 'Tidak ada di surat jalan ini atau milik produsen lain' },
  ])
})

test('kardus yang tertulis dua kali menjadi Ganda di dokumen', () => {
  const match = matchSjCartons(detail, doc([[PO_A, 1, 25], [PO_A, 1, 25]]))
  assert.equal(match.ok, false)
  assert.deepEqual(match.pos[0]?.rows.map(item => [item.status, item.detail]), [['ganda', 'Tertulis 2 kali di dokumen']])
})

test('kardus yang terbaca lewat rentang dan kode sekaligus dihitung sekali', () => {
  const match = matchSjCartons(detail, doc([[PO_A, 1, 25]], { codes: ['CNTG-26-0028-001'] }))
  assert.deepEqual(match.matched, ['a1'])
  assert.equal(match.ok, true)
})

test('kode kardus yang tidak ada di surat jalan menjadi Tidak dikenal', () => {
  const match = matchSjCartons(detail, doc([], { poNumbers: [PO_A], codes: ['CNTG-26-0099-001'] }))
  assert.deepEqual(match.unknown, [{ label: 'CNTG-26-0099-001', detail: 'Tidak ada di surat jalan ini atau milik produsen lain' }])
})

test('tanpa kardus terbaca dipakai daftar surat jalan, dan PO yang tidak tertulis di dokumen menolak Update', () => {
  const match = matchSjCartons(detail, doc([], { poNumbers: [PO_A] }))
  assert.equal(match.fromList, true)
  assert.deepEqual(match.matched, ['a1', 'a2', 'a3', 'a5', 'b1', 'b2'])
  assert.deepEqual(match.problems, [`PO ${PO_B} tidak tertulis di surat jalan ini.`])
  assert.equal(match.ok, false)
})

test('nomor PO yang terpotong atau ekornya salah baca tetap cocok lewat nomor urut dan kode produsen', () => {
  const match = matchSjCartons(detail, doc([['PO.0028/CNTG/500', 1, 25]]))
  assert.deepEqual(match.matched, ['a1'])
})

test('Cari nomor: semua kardus terbuka surat jalan menjadi Cocok', () => {
  const match = listMatch(detail)
  assert.equal(match.ok, true)
  assert.equal(match.fromList, true)
  assert.deepEqual(match.matched, ['a1', 'a2', 'a3', 'a5', 'b1', 'b2'])
})

test('nilai dokumen sah: lima cek terbaca, tanpa masalah', () => {
  const judged = judgeSjDocument(doc([[PO_A, 1, 25]]), { ocr: false, ownCode: 'CNTG', problem: null, detail })
  assert.deepEqual(judged.problems, [])
  assert.deepEqual(
    judged.checks.map(check => `${check.ok ? '✓' : '✕'} ${check.label}`),
    ['✓ Judul SURAT JALAN', '✓ Nomor surat jalan (SJ/KODE/MM-YYYY/NNN)', '✓ Kotak DARI dan KEPADA', '✓ Tabel barang (Nama Barang, Jumlah, Satuan, Nomor PO)', '✓ Nomor PO yang dikenal'],
  )
})

test('dokumen tanpa judul ditolak sebagai bukan surat jalan', () => {
  const judged = judgeSjDocument(readSjDocument('INVOICE\nNo. INV/2026/001'), { ocr: false, ownCode: 'CNTG', problem: null, detail: null })
  assert.deepEqual(judged.problems, ['Bukan surat jalan: judul SURAT JALAN tidak ditemukan.'])
  assert.ok(judged.checks.every(check => !check.ok))
})

test('surat jalan tanpa nomor, kotak, tabel, dan PO mendapat semua masalahnya', () => {
  const judged = judgeSjDocument(doc([], { numbers: [], parties: false, table: false, poNumbers: [] }), { ocr: false, ownCode: 'CNTG', problem: null, detail: null })
  assert.deepEqual(judged.problems, ['Nomor surat jalan tidak terbaca.', 'Kotak DARI/KEPADA tidak ditemukan.', 'Tabel barang (No / Nama Barang / Jumlah / Satuan / Kardus / Nomor PO) tidak ditemukan.', 'Nomor PO tidak terbaca.'])
})

test('PO produsen lain dan PO yang tidak ada di surat jalan ditolak', () => {
  const judged = judgeSjDocument(doc([[PO_A, 1, 25]], { poNumbers: [PO_A, 'PO.0001/SJBT/FLEXO/2026', 'PO.0099/CNTG/FLEXO/2026'] }), { ocr: false, ownCode: 'CNTG', problem: null, detail })
  assert.deepEqual(judged.problems, ['PO PO.0001/SJBT/FLEXO/2026 milik produsen lain.', `PO PO.0099/CNTG/FLEXO/2026 tidak ada di surat jalan ${NUMBER}.`])
})

test('masalah nomor surat jalan dari sistem ikut ditampilkan', () => {
  const judged = judgeSjDocument(doc([[PO_A, 1, 25]]), { ocr: false, ownCode: 'CNTG', problem: 'Surat jalan ini sudah dibatalkan. Gunakan nomor baru.', detail: null })
  assert.deepEqual(judged.problems, ['Surat jalan ini sudah dibatalkan. Gunakan nomor baru.'])
})

test('foto dengan huruf terlalu sedikit hanya mendapat pesan foto kurang jelas', () => {
  const judged = judgeSjDocument(doc([], { letters: 10 }), { ocr: true, ownCode: 'CNTG', problem: null, detail: null })
  assert.deepEqual(judged.problems, [SJ_BLURRY])
  assert.deepEqual(judged.checks, [])
})

test('foto yang punya masalah lain ditambah pesan foto kurang jelas', () => {
  const judged = judgeSjDocument(doc([[PO_A, 1, 25]], { parties: false }), { ocr: true, ownCode: 'CNTG', problem: null, detail })
  assert.deepEqual(judged.problems, ['Kotak DARI/KEPADA tidak ditemukan.', SJ_BLURRY])
})

test('nomor surat jalan dicari di daftar produsen ini', () => {
  const rows = [row('s1', NUMBER, 'siap_jalan'), row('s2', 'SJ/CNTG/12-2026/006', 'batal'), row('s3', 'SJ/CNTG/12-2026/005', 'terkirim')]
  assert.deepEqual(resolveSjNumber([NUMBER], rows, 'CNTG'), { number: NUMBER, row: rows[0], problem: null })
  assert.equal(resolveSjNumber(['SJ/CNTG/12-2026/006'], rows, 'CNTG').problem, 'Surat jalan ini sudah dibatalkan. Gunakan nomor baru.')
  assert.equal(resolveSjNumber(['SJ/CNTG/12-2026/005'], rows, 'CNTG').problem, 'Surat jalan SJ/CNTG/12-2026/005 sudah divalidasi (Terkirim).')
  assert.equal(resolveSjNumber(['SJ/SJBT/12-2026/001'], rows, 'CNTG').problem, 'Surat jalan SJ/SJBT/12-2026/001 milik produsen lain.')
  assert.equal(resolveSjNumber(['SJ/CNTG/12-2026/099'], rows, 'CNTG').problem, 'Surat jalan SJ/CNTG/12-2026/099 tidak ditemukan di daftar Siap jalan. Cetak surat jalan dari panel Cetak surat jalan dulu.')
  assert.equal(resolveSjNumber([NUMBER, 'SJ/CNTG/12-2026/099'], rows, 'CNTG').row?.id, 's1')
  assert.equal(resolveSjNumber([NUMBER, 'SJ/CNTG/12-2026/005'], rows, 'CNTG').row?.id, 's1')
  assert.equal(resolveSjNumber(['SJ/CNTG/12-2026/006', NUMBER], rows, 'CNTG').row?.id, 's1')
  const twoReady = [...rows, row('s4', 'SJ/CNTG/12-2026/009', 'siap_jalan')]
  assert.equal(resolveSjNumber([NUMBER, 'SJ/CNTG/12-2026/009'], twoReady, 'CNTG').problem, `Ada lebih dari satu surat jalan di file: ${NUMBER}, SJ/CNTG/12-2026/009. Upload satu surat jalan saja.`)
  assert.deepEqual(resolveSjNumber([], rows, 'CNTG'), { number: '', row: null, problem: null })
})

test('nomor PO yang ekornya tersambung teks sel lain (OCR) tetap cocok lewat nomor urut', () => {
  const read = readSjDocument(`SURAT JALAN ${NUMBER}\nKardus 1-3, 5/25 PO.0028/\n500 ml CNTG/\nFLEXO/\n2026\nKardus 1-2/2 PO.0031/CNTG/FLEXO/2026`)
  const judged = judgeSjDocument(read, { ocr: true, ownCode: 'CNTG', problem: null, detail })
  assert.deepEqual(judged.problems.filter(problem => problem.startsWith('PO ')), [])
  const match = matchSjCartons(detail, read)
  assert.equal(match.ok, true)
  assert.deepEqual(match.matched, ['a1', 'a2', 'a3', 'a5', 'b1', 'b2'])
})

test('rentang kardus tanpa nomor PO terbaca menjadi Tidak dikenal dan memblokir Update', () => {
  const match = matchSjCartons(detail, doc([[PO_B, 1, 2], [PO_B, 2, 2]], { loose: [{ list: '1-3, 5', total: 25 }] }))
  assert.equal(match.ok, false)
  assert.deepEqual(match.unknown, [{ label: 'Kardus 1-3, 5/25', detail: 'Nomor PO di baris ini tidak terbaca' }])
})

test('PO yang tertulis tetapi kolom Kardusnya tidak terbaca memblokir Update, bukan pengiriman sebagian', () => {
  const match = matchSjCartons(detail, doc([[PO_B, 1, 2], [PO_B, 2, 2]], { poNumbers: [PO_A, PO_B] }))
  assert.equal(match.ok, false)
  assert.deepEqual(statuses(match)[0], [PO_A, ['Kolom Kardus tak_terbaca Foto ulang lebih jelas, atau pakai Cari nomor surat jalan.'], []])
  assert.deepEqual(match.matched, ['b1', 'b2'])
})

test('foto buram yang terbaca sebagai huruf acak tanpa judul ikut mendapat pesan foto kurang jelas', () => {
  const judged = judgeSjDocument(readSjDocument('Xkjsd lorem ipsum gelap buram tidak terbaca sama sekali'), { ocr: true, ownCode: 'CNTG', problem: null, detail: null })
  assert.deepEqual(judged.problems, ['Bukan surat jalan: judul SURAT JALAN tidak ditemukan.', SJ_BLURRY])
})

test('awalan PO yang terbaca P0O atau PO0 dan huruf O yang terbaca 0 (OCR PDF printer Adobe) tetap cocok', () => {
  for (const prefix of ['P0O.', 'PO0.', 'P00.']) {
    const read = readSjDocument(`SURAT JALAN ${NUMBER}\nProduk Uji 250 ml Kardus 1-2/2 ${prefix}0031/CNTG/FLEX0O/2026`)
    assert.equal(read.poNumbers.length, 1, prefix)
    const judged = judgeSjDocument(read, { ocr: true, ownCode: 'CNTG', problem: null, detail })
    assert.deepEqual(judged.problems.filter(problem => problem.startsWith('Nomor PO') || problem.startsWith('PO ')), [], prefix)
    assert.deepEqual(matchSjCartons(detail, read).matched, ['b1', 'b2'], prefix)
  }
})

const withdrawnDetail = (states: ShipmentCartonState[]): ShipmentDetail => ({ ...detail, pos: [{ ...detail.pos[1]!, total: states.length, cartons: states.map((state, offset) => carton(`b${offset + 1}`, offset + 1, 12, state)) }] })

test('kardus ditarik tidak menggagalkan dokumen dan tidak ikut cocok', () => {
  const partly = withdrawnDetail(['dicetak', 'ditarik'])
  const match = matchSjCartons(partly, doc([[PO_B, 1, 2], [PO_B, 2, 2]]))
  assert.deepEqual([match.ok, match.matched, match.allWithdrawn, match.pos[0]?.rows[1]?.status, match.pos[0]?.rows[1]?.detail], [true, ['b1'], false, 'ditarik', 'Ditarik, PO di-reject'])
  assert.deepEqual(statuses(listMatch(partly)), [[PO_B, ['Kardus 1/2 cocok 12 pcs', 'Kardus 2/2 ditarik Ditarik, PO di-reject'], []]])
  assert.equal(listMatch(partly).ok, true)
})

test('kardus ditarik yang tidak tertulis di dokumen tidak disebut Belum ikut', () => {
  assert.deepEqual(matchSjCartons(withdrawnDetail(['dicetak', 'ditarik']), doc([[PO_B, 1, 2]])).pos[0]?.missing, [])
})

test('semua kardus ditarik: tidak ada yang bisa divalidasi', () => {
  const all = withdrawnDetail(['ditarik', 'ditarik'])
  for (const match of [listMatch(all), matchSjCartons(all, doc([[PO_B, 1, 2], [PO_B, 2, 2]]))]) assert.deepEqual([match.ok, match.matched, match.allWithdrawn], [false, [], true])
})
