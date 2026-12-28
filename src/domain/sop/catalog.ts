import type { Role } from '@/domain/roles'
import type { SopCartonRow } from './sop-table'

export type SopId = 'sop-karton' | 'sop-bn' | 'sop-barcode' | 'sop-label' | 'sop-distribusi' | 'sop-kirim'

export type SopSection = { title: string; items: string[] }

export type Sop = { id: SopId; title: string; summary: string; roles: readonly Role[]; paths: readonly string[]; ready: boolean; sections: SopSection[] }

export type SopBundle = { sopIds: SopId[]; cartons: SopCartonRow[]; showDiffers: boolean }

const MANAGERS: readonly Role[] = ['superadmin', 'admin']

const CATALOG: Record<SopId, Sop> = {
  'sop-karton': {
    id: 'sop-karton',
    title: 'SOP Packing Kardus',
    summary: 'Isi dan susunan per kardus menurut Standar Kardus 03B.',
    roles: MANAGERS,
    paths: ['/po', '/packing'],
    ready: true,
    sections: [
      {
        title: 'Sebelum mulai',
        items: [
          'Pilih baris sesuai produk dan ukuran di tabel susunan.',
          'Satu kardus berisi satu produsen dan satu batch.',
          'Kardus L (36 × 21,5 × 20 cm) dan XL (46 × 26 × 28 cm) dipakai semua produsen. Logisto juga punya kardus sendiri (31,5 × 22 × 9 cm).',
        ],
      },
      {
        title: 'Saat menyusun',
        items: [
          'Isi tepat sesuai jumlah di tabel.',
          'Pasang sekat dan susun tingkat sesuai tabel.',
        ],
      },
    ],
  },
  'sop-bn': {
    id: 'sop-bn',
    title: 'SOP Stiker BN dan ED',
    summary: 'Nomor batch, tanggal kedaluwarsa, ukuran stiker, dan posisi tempel.',
    roles: MANAGERS,
    paths: ['/po', '/packing', '/produsen'],
    ready: true,
    sections: [
      {
        title: 'Nomor batch (BN)',
        items: [
          'Format: PP/M/YYMMDD-NN. Contoh: BN:PXU/1/261117-01.',
          'PP = kode produk. Kode yang sama dipakai di BN, EAN-13, dan PO.',
          'M = kode manufacturer. YYMMDD = tanggal produksi. NN = urutan batch.',
          'Jika manufacturer punya standar batch sendiri, pakai nomor dari catatan produksinya.',
        ],
      },
      {
        title: 'Kedaluwarsa (ED)',
        items: [
          'Format: DD/MM/YY, tanggal produksi ditambah 2 tahun. Contoh: produksi 17/11/2026 menjadi ED:17/11/28.',
        ],
      },
      {
        title: 'Ukuran stiker',
        items: [
          'Kecil 20 × 8 mm (Tom & Jerry 112, Arial 6,88 pt): botol kecil, Agro 100 dan 250 mL, tetes, fliptop 25 mL, pouch.',
          'Medium 38 × 13 mm (Tom & Jerry 109, Arial 13,06 pt): Agro 500 mL dan 1 L.',
        ],
      },
      {
        title: 'Bahan dan cek',
        items: [
          'Vinyl, Chromo, atau Albatros yang lolos uji tahan air.',
          'Uji pada kemasan: basahi lalu usap. BN dan ED tetap terbaca, tepi tetap melekat.',
          'Cocokkan BN dan ED dengan catatan produksi. Pisahkan stiker salah, buram, robek, atau terkelupas.',
        ],
      },
      {
        title: 'Posisi tempel',
        items: [
          'Hanya di leher atau badan botol, di posisi yang mudah dilihat.',
          'Pakai ruang kosong. Jangan menimpa label utama.',
          'Stiker rata dan melekat kuat. BN dan ED terbaca utuh.',
        ],
      },
    ],
  },
  'sop-barcode': {
    id: 'sop-barcode',
    title: 'SOP Kode Batang Produk',
    summary: 'Ukuran dan posisi barcode EAN-13 pada label produk.',
    roles: MANAGERS,
    paths: ['/produsen'],
    ready: true,
    sections: [
      {
        title: 'Ukuran',
        items: [
          'Besar (area lebar lebih dari 3 cm): total 3,4 × 1,8 cm, barcode 2,6 cm, ruang kosong kiri lebih dari 4,5 mm dan kanan lebih dari 3 mm, jarak angka 1,2 mm.',
          'Minimum (lebar 2,5 cm ke bawah): total 2,4 × 1,3 cm, barcode 1,9 cm, ruang kosong kiri lebih dari 3 mm dan kanan lebih dari 2 mm, jarak angka 1 mm.',
          'Sempit (tinggi kurang dari 1,3 cm): total lebih dari 2,5 × 0,7 cm, barcode lebih dari 1,95 cm, ruang kosong kiri lebih dari 3 mm dan kanan lebih dari 2,5 mm, jarak angka 1 mm.',
        ],
      },
      {
        title: 'Posisi',
        items: [
          'Bidang datar atau botol berdiameter lebih dari 4 cm: horizontal di pojok bawah.',
          'Silinder di bawah 4 cm atau tinggi di bawah 6 cm: di sisi ujung, sebaiknya kanan.',
          'Tinggi barcode boleh dipotong dari atas selama angka masih terlihat.',
          'Jangan menaruh barcode di atas konten lain dan jangan menarik barcode dari satu sisi.',
        ],
      },
    ],
  },
  'sop-label': {
    id: 'sop-label',
    title: 'SOP Cetak Label Bluecore',
    summary: 'Mutu label produk dan pemasangannya di botol.',
    roles: ['superadmin', 'admin', 'staff'],
    paths: ['/po', '/produsen', '/packing'],
    ready: true,
    sections: [
      {
        title: 'Pemasangan label di botol',
        items: [
          'Permukaan botol bersih dan kering sebelum label dipasang.',
          'Label di tengah bagian depan botol, tegak dan simetris.',
          'Tepi label tidak menyentuh, menutupi, atau melewati garis tengah di kedua sisi botol. Garis tetap terlihat.',
          'Label tidak miring, berkerut, menggelembung, terlipat, atau terangkat di tepi.',
          'Tidak sesuai: pisahkan produk dan perbaiki pemasangan sebelum diloloskan.',
        ],
      },
      {
        title: 'File',
        items: [
          'PDF siap cetak, font sesuai desain, gambar tajam.',
          'Lembar A3 sampai A3+ (29,7 × 42–46 cm) dengan file Cut Line.',
          'Kotak kontrol CMYK di pinggir lembar, di luar area potong.',
        ],
      },
      {
        title: 'Label lolos',
        items: [
          'Gambar dan teks tajam, warna sesuai sampel yang disetujui.',
          'Bahan stiker Chromo, mudah dilepas dan ditempel.',
          'Barcode bisa dipindai dan cocok dengan kode produk.',
          'Potongan mengikuti Cut Line tanpa geser atau pinggiran putih.',
        ],
      },
      {
        title: 'Ditolak',
        items: [
          'Warna melebihi batas, cetakan luntur atau pecah, informasi salah.',
          'Bahan berbeda, barcode gagal dipindai, potongan bergeser.',
        ],
      },
    ],
  },
  'sop-distribusi': {
    id: 'sop-distribusi',
    title: 'SOP Distribusi Label',
    summary: 'SOP-BRAND-001 versi 1.2. Alur file label dari Designer ke vendor.',
    roles: ['superadmin'],
    paths: ['/produsen', '/data'],
    ready: true,
    sections: [
      {
        title: 'Alur',
        items: [
          'Designer mencetak proofing ukuran asli, menempel di sampel botol, lalu tes scan dan mencocokkan dengan master SKU.',
          'Brand Manager menyetujui layout, proofing, dan hasil scan, lalu melengkapi checklist.',
          'Brand Manager menetapkan file FINAL dan mengirim tautannya ke Product Manager lewat DingTalk.',
          'Product Manager menjalankan trial vendor. Cetak massal hanya setelah trial lolos.',
        ],
      },
      {
        title: 'Jika ada selisih atau revisi',
        items: [
          'Beri status TAHAN dan minta vendor menahan cetak.',
          'Ulangi proofing, tes scan, persetujuan, dan checklist. Pakai kode baru dan perbarui tautan vendor.',
        ],
      },
    ],
  },
  'sop-kirim': {
    id: 'sop-kirim',
    title: 'SOP Pengiriman',
    summary: 'Belum ditemukan di Drive. Tambahkan link dokumen di Impor Data bila dokumennya sudah ada.',
    roles: ['superadmin'],
    paths: [],
    ready: false,
    sections: [],
  },
}

export const SOPS: readonly Sop[] = Object.values(CATALOG)

export const sopOf = (id: SopId): Sop => CATALOG[id]

export const sopsForRole = (role: Role): Sop[] => SOPS.filter(sop => sop.roles.includes(role))

export const sopsForPage = (role: Role, path: string): Sop[] => sopsForRole(role).filter(sop => sop.ready && sop.paths.includes(path))

export const initialSopId = (sops: readonly Sop[], requested: string | undefined): SopId | undefined => (sops.find(sop => sop.id === requested) ?? sops[0])?.id
