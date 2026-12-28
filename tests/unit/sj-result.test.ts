import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { SjResultView } from '@/app/pengiriman/sj-result-view'
import { fileResult, lookupResult, lookupTarget, readingProof, rejectedResult, updateState, type SjResult } from '@/app/pengiriman/sj-result'
import type { ShipmentDetail, ShipmentRow } from '@/domain/shipping/shipment'
import { readSjDocument } from '@/domain/shipping/sj-text'

const NUMBER = 'SJ/CNTG/12-2026/008'

const detail: ShipmentDetail = {
  id: 's1',
  number: NUMBER,
  batch: null,
  status: 'siap_jalan',
  version: 4,
  files: [],
  pos: [
    {
      number: 'PO.0028/CNTG/FLEXO/2026',
      product: 'Probiomax',
      variant: '500 ml',
      total: 25,
      cartons: [1, 2, 3].map(index => ({ id: `a${index}`, index, code: `CNTG-26-0028-00${index}`, state: 'dicetak' as const, pcs: 24 })),
    },
  ],
}

const row = (overrides: Partial<ShipmentRow> = {}): ShipmentRow => ({
  id: 's1',
  number: NUMBER,
  producer: { id: 'p1', code: 'CNTG', name: 'Cantiga' },
  status: 'siap_jalan',
  batch: null,
  poNumbers: ['PO.0028/CNTG/FLEXO/2026'],
  cartons: { printed: 3, delivered: 0, open: 3, withdrawn: 0 },
  printed: { at: '2026-12-11T03:00:00.000Z', by: 'Admin', note: null },
  delivered: null,
  cancelled: null,
  files: [],
  reprint: null,
  version: 4,
  ...overrides,
})

const sheetText = (ranges: string) => `SURAT JALAN\nNo. Surat ${NUMBER}\nDARI (Pengirim) KEPADA (Penerima)\nNama Barang Jumlah Satuan Kardus Nomor PO\n1 Probiomax 500 ml 2 Kardus ${ranges} PO.0028/CNTG/FLEXO/2026`

const file = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'sj-ttd.pdf')

const read = (text: string, method: 'pdf' | 'ocr' = 'pdf'): SjResult => {
  const reading = { text, pages: 1, method }
  return fileResult({ files: [file], reading, doc: readSjDocument(text), target: { number: NUMBER, row: row(), problem: null }, detail, ownCode: 'CNTG' })
}

const view = (result: SjResult | null) => renderToStaticMarkup(createElement(SjResultView, { result, busy: false, note: '', onNote: () => undefined, onCancel: () => undefined, onUpdate: () => undefined, last: 'Belum pernah diupdate' }))

test('surat jalan yang benar: kardus Cocok, Belum ikut, dan Update aktif', () => {
  const result = read(sheetText('1-2/25'))
  assert.equal(updateState(result), 'ok')
  assert.equal(result.note, 'Teks PDF dibaca · 1 halaman · 1 PO · 2 kardus.')
  const markup = view(result)
  assert.ok(markup.includes(`Nomor surat jalan: <b>${NUMBER}</b>.`))
  assert.ok(markup.includes('<strong>Kardus 1/25</strong>'))
  assert.ok(markup.includes('<b>Cocok</b> · 24 pcs'))
  assert.ok(markup.includes('Belum ikut (1): Kardus 3/25. Pengiriman sebagian boleh; kardus ini kembali ke Selesai packing.'))
  assert.match(markup, /<button type="button" class="is-primary">.*Update \(2 kardus\)<\/button>/)
  assert.ok(!markup.includes('Ditolak'))
})

test('file yang bukan surat jalan ditolak dengan daftar cek dan Update nonaktif', () => {
  const text = 'INVOICE\nNo. INV/2026/001'
  const result = fileResult({ files: [file], reading: { text, pages: 1, method: 'pdf' }, doc: readSjDocument(text), target: { number: '', row: null, problem: null }, detail: null, ownCode: 'CNTG' })
  assert.equal(updateState(result), 'rejected')
  assert.equal(result.note, '1 halaman PDF dibaca.')
  const markup = view(result)
  assert.ok(markup.includes('<div class="sj-reject" role="alert"><h3>Ditolak, bukan surat jalan yang valid</h3>'))
  assert.ok(markup.includes('<li>Bukan surat jalan: judul SURAT JALAN tidak ditemukan.</li>'))
  assert.ok(markup.includes('✕ Kurang: Judul SURAT JALAN'))
  assert.ok(markup.includes('Upload surat jalan yang benar: PDF digital dari sistem, atau foto yang jelas dengan cahaya cukup.'))
  assert.match(markup, /<button type="button" class="is-primary" disabled="">.*Update \(0 kardus\)<\/button>/)
})

test('galat saat membaca file menjadi penolakan dengan catatan Ditolak', () => {
  const result = rejectedResult([file], 'PDF terkunci password. Simpan ulang tanpa password.')
  assert.equal(updateState(result), 'rejected')
  assert.ok(view(result).includes('<li>PDF terkunci password. Simpan ulang tanpa password.</li>'))
})

test('baris bertanda silang memblokir Update dengan petunjuk upload ulang', () => {
  const result = read(sheetText('1-2, 7/25'))
  assert.equal(updateState(result), 'rows')
  const markup = view(result)
  assert.ok(markup.includes('<b>Tidak di surat jalan ini</b> · Kardus ini tidak tercetak di SJ/CNTG/12-2026/008'))
  assert.ok(markup.includes('Update nonaktif: perbaiki dulu baris bertanda ✕ di surat jalan, lalu upload ulang.'))
})

test('foto dibaca OCR dicatat sebagai OCR, dan bukti pembacaan dikirim dengan nomor surat jalan', () => {
  const result = read(sheetText('1-3/25'), 'ocr')
  assert.equal(result.note, 'Dibaca dengan OCR · 1 halaman · 1 PO · 3 kardus.')
  assert.deepEqual(readingProof(result), { method: 'ocr', pages: 1, number: NUMBER })
})

test('Cari nomor tanpa file: daftar kardus tampil, Update menunggu file', () => {
  const result = lookupResult(null, row(), detail)
  assert.equal(result.note, `Memakai daftar kardus surat jalan ${NUMBER}.`)
  assert.equal(updateState(result), 'file')
  assert.equal(readingProof(result), null)
  assert.ok(view(result).includes('Upload foto atau PDF surat jalan bertanda tangan sebagai bukti, lalu Update.'))
})

test('Cari nomor dengan file sah memakai daftar penuh dan tetap membawa file', () => {
  const result = lookupResult(read(sheetText('1/25')), row(), detail)
  assert.deepEqual(result.match?.matched, ['a1', 'a2', 'a3'])
  assert.equal(result.files.length, 1)
  assert.equal(updateState(result), 'ok')
  assert.deepEqual(readingProof(result), { method: 'pdf', pages: 1, number: NUMBER })
})

test('pesan Cari: file ditolak, nomor tidak ada, dibatalkan, Terkirim, dan beda dengan file', () => {
  const rows = [row(), row({ id: 's2', number: 'SJ/CNTG/12-2026/006', status: 'batal' }), row({ id: 's3', number: 'SJ/CNTG/12-2026/005', status: 'terkirim' }), row({ id: 's4', number: 'SJ/CNTG/12-2026/009' })]
  assert.deepEqual(lookupTarget(rows, ' sj/cntg/12-2026/008 ', null), { row: rows[0] })
  assert.deepEqual(lookupTarget(rows, NUMBER, rejectedResult([file], 'x')), { error: 'File yang diupload bukan surat jalan yang valid. Upload surat jalan yang benar dulu.' })
  assert.deepEqual(lookupTarget(rows, 'SJ/CNTG/12-2026/099', null), { error: 'Surat jalan SJ/CNTG/12-2026/099 tidak ditemukan.' })
  assert.deepEqual(lookupTarget(rows, 'SJ/CNTG/12-2026/006', null), { error: 'Surat jalan ini sudah dibatalkan. Gunakan nomor baru.' })
  assert.deepEqual(lookupTarget(rows, 'SJ/CNTG/12-2026/005', null), { error: 'Surat jalan SJ/CNTG/12-2026/005 sudah divalidasi (Terkirim).' })
  assert.deepEqual(lookupTarget(rows, 'SJ/CNTG/12-2026/009', read(sheetText('1/25'))), { error: `Nomor ini beda dengan nomor di file (${NUMBER}).` })
  assert.deepEqual(lookupTarget(rows, '', null), { error: 'Isi nomor surat jalan.' })
})

test('tanpa hasil: hanya keterangan terakhir diupdate', () => {
  assert.equal(view(null), '<p class="sj-last">Belum pernah diupdate</p>')
})

const withStates = (states: Array<'dicetak' | 'ditarik'>): ShipmentDetail => ({
  ...detail,
  pos: detail.pos.map(po => ({ ...po, cartons: states.map((state, offset) => ({ id: `a${offset + 1}`, index: offset + 1, code: `CNTG-26-0028-00${offset + 1}`, state, pcs: 24 })) })),
})

test('kardus yang ditarik tampil dengan alasannya dan tidak dihitung di tombol Update', () => {
  const result: SjResult = { ...lookupResult(read(sheetText('1-2/25')), row(), withStates(['dicetak', 'ditarik'])) }
  assert.equal(updateState(result), 'ok')
  const markup = view(result)
  assert.ok(markup.includes('<b>Ditarik, PO di-reject</b>'))
  assert.ok(markup.includes('class="is-withdrawn"'))
  assert.ok(markup.includes('Update (1 kardus)'))
})

test('semua kardus ditarik: Update nonaktif dengan ajakan membatalkan surat jalan', () => {
  const result = lookupResult(read(sheetText('1-2/25')), row(), withStates(['ditarik', 'ditarik']))
  assert.equal(updateState(result), 'withdrawn')
  assert.ok(view(result).includes('Semua kardus di surat jalan ini ditarik karena PO-nya di-reject. Batalkan surat jalannya.'))
})
