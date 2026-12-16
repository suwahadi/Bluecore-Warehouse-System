export type SourceDocument = { id: string; name: string; file: string; use: string; link: string; sourceDate: string }

const googleDoc = (id: string): string => `https://docs.google.com/document/d/${id}/edit`

export const SOURCE_DOCUMENTS: readonly SourceDocument[] = [
  {
    id: 'sop-karton',
    name: 'SOP Packing Kardus',
    file: 'SOP Packing Kardus.docs',
    use: 'Panduan susunan di Packing',
    link: googleDoc('1U66sxaJR1BaXDIQ2ambKp1YRBDVOIKE6uvC86fL__FY'),
    sourceDate: '2026-11-19',
  },
  {
    id: 'sop-bn',
    name: 'SOP Stiker BN dan ED',
    file: 'SOP Cetak Sticker Exp Date dan Kode Batch.docx',
    use: 'Format nomor batch dan kedaluwarsa',
    link: googleDoc('1cCzk-qpgm3Xi9zUubhmzVqivLDU6DsSo'),
    sourceDate: '2026-11-19',
  },
  {
    id: 'sop-barcode',
    name: 'SOP Kode Batang Produk',
    file: 'SOP Kode Batang Produk.docx',
    use: 'Ukuran dan posisi barcode EAN-13',
    link: googleDoc('1cpAkwzBmNuvaJjPx7LnntGrLMJe1aXbI'),
    sourceDate: '2026-11-19',
  },
  {
    id: 'sop-label',
    name: 'SOP Cetak Label Bluecore',
    file: '[1.19.2.0.7.1.1] SOP Cetak Label',
    use: 'Mutu label produk dan QA Picking',
    link: googleDoc('18NGLdCFCe7TxfSM-5l_ZgKUaJaiVqbkqFWYpCZRRYro'),
    sourceDate: '2026-11-26',
  },
  {
    id: 'sop-distribusi',
    name: 'SOP Distribusi Label',
    file: 'SOP Distribusi Label.docx',
    use: 'Alur file label dari Designer ke vendor',
    link: googleDoc('1tLbN4KT3ucmpC372u2MP-E3L-8jAnaXB'),
    sourceDate: '2026-11-19',
  },
  {
    id: 'layout-label',
    name: 'Layout Cetak Label',
    file: 'Folder [4.2.1.12] Layout Cetak Label',
    use: 'Acuan barcode pada label produk',
    link: 'https://drive.google.com/drive/folders/1hBQpvrFEh5rYRzLQiiRPsB821-0MMYGt',
    sourceDate: '2026-11-24',
  },
  {
    id: 'template-label',
    name: 'Template Label Outbound',
    file: 'Template Label Kardus Bluecore - SJB.xlsm',
    use: 'Bentuk label kardus',
    link: 'https://drive.google.com/file/d/1bj6QF4yV0TD4jZy8mR5loiQ1Ip6TuRgy/view',
    sourceDate: '2026-11-25',
  },
  {
    id: 'template-po',
    name: 'Template PO',
    file: 'kop.jpg (kop surat jalan Bluecore)',
    use: 'Bentuk surat PO',
    link: '/surat-jalan/kop.jpg',
    sourceDate: '2026-12-04',
  },
  {
    id: 'sop-kirim',
    name: 'SOP Pengiriman',
    file: 'Belum ditemukan di Drive',
    use: 'Serah terima ke Flexofast',
    link: '',
    sourceDate: '',
  },
]

export const documentOf = (id: string): SourceDocument | undefined => SOURCE_DOCUMENTS.find(document => document.id === id)

const VIEWABLE_LINK = /^https:\/\/(docs|drive)\.google\.com\/(document|file|drive)\//

export const documentLinkShown = (link: string): boolean => VIEWABLE_LINK.test(link)
