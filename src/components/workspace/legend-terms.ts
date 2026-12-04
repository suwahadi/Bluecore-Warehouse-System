export const LEGEND_TERMS: ReadonlyArray<{ term: string; tip: string }> = [
  { term: 'Kardus', tip: '1 box = 1 kardus. Satu kardus = sepasang stiker: PRODUKSI dan FULFILLMENT.' },
  {
    term: 'Label kardus',
    tip: 'Tiap kardus memakai sepasang stiker. Tempel stiker PRODUKSI sebelum packing dan stiker FULFILLMENT setelah kardus ditutup.\nIsi kardus penuh dulu; kardus yang isinya tidak penuh dikerjakan terakhir. Saat packing, scan barcode NOMOR PO untuk membuka kardus, scan EAN produk tiap pcs, lalu scan BARCODE KARDUS di stiker PRODUKSI untuk menutup kardus.\nBERAT KARDUS: kardus penuh memakai berat dari 03B. Bila hasil timbang berselisih lebih dari 200 g, tunjukkan isi kardus ke kamera lalu tekan Enter sekali lagi. Bila berat data kosong atau kardus tidak penuh, sel berat dikosongkan: tunjukkan angka timbangan dan isi kardus ke kamera, tulis beratnya di label, ketik berat, lalu Enter sekali lagi.',
  },
  { term: 'Pcs', tip: '1 pcs = 1 produk, netto sesuai PO.' },
  { term: 'BN/ED', tip: 'Dari tanggal produksi yang diisi Admin di PO.' },
  { term: 'Selesai packing', tip: 'Kardus sudah ditutup dan rekaman tersimpan. Lanjut cetak surat jalan di Pengiriman.' },
  { term: 'Siap jalan', tip: 'Surat jalan sudah dicetak. Kardus menunggu dikirim dan divalidasi.' },
  { term: 'Terkirim', tip: 'Surat jalan bertanda tangan penerima sudah diupload dan di-Update di Pengiriman (bukti serah-terima, SOP Surat Jalan).' },
]
